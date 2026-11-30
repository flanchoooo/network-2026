#!/usr/bin/env python3
"""GitHub runner transport; real SSH/sudo passwords are read only from protected secrets."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

HOST = "54.36.182.209"
USER = "ubuntu"
PORT = "2026"

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("component", choices=["frontend", "backend"])
    parser.add_argument("--artifact", type=Path, required=True)
    parser.add_argument("--release", required=True)
    parser.add_argument("--bootstrap-host", action="store_true")
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9a-f]{40}-[0-9]+-[0-9]+", args.release):
        parser.error("Invalid release identifier")
    password = os.environ.get("PRODUCTION_SSH_PASSWORD")
    sudo_password = os.environ.get("PRODUCTION_SUDO_PASSWORD") or password
    if not password or "\n" in password or "\n" in sudo_password:
        parser.error("Set the production SSH password; optionally supply a separate sudo password")
    root = Path(__file__).resolve().parent
    known_hosts = root / "known_hosts"
    remote = f"/home/{USER}/network-ci/incoming/{args.component}-{args.release}"
    environment = dict(os.environ, SSHPASS=password)
    common = ["-o", "BatchMode=no", "-o", "StrictHostKeyChecking=yes",
              "-o", f"UserKnownHostsFile={known_hosts}",
              "-o", "ConnectTimeout=15", "-o", "ServerAliveInterval=20",
              "-o", "ServerAliveCountMax=3", "-o", "NumberOfPasswordPrompts=1"]
    ssh = ["sshpass", "-e", "ssh", "-T", "-p", PORT, *common, f"{USER}@{HOST}"]
    scp = ["sshpass", "-e", "scp", "-P", PORT, *common]
    def execute(command, input_text=None):
        subprocess.run(command, input=input_text, text=True, env=environment, check=True)
    execute(ssh + [f"umask 077; install -d -m 0700 {remote}"])
    files = list(args.artifact.iterdir()) + [root / "activate.py", root / "bootstrap_host.py"]
    if args.bootstrap_host:
        if args.component != "backend":
            parser.error("First host setup belongs to the backend workflow")
        if not os.environ.get("PRODUCTION_ACME_EMAIL"):
            parser.error("First host setup requires PRODUCTION_ACME_EMAIL")
    with tempfile.TemporaryDirectory() as temporary:
        config = Path(temporary) / "bootstrap.json"
        if args.bootstrap_host:
            config.write_text(json.dumps({"origin": f"https://{HOST}",
                "email": os.environ["PRODUCTION_ACME_EMAIL"]}))
            config.chmod(0o600)
            files.append(config)
        for path in files:
            if not path.is_file() or path.is_symlink():
                parser.error("Only regular artifact files may be uploaded")
        execute(scp + [str(p) for p in files] + [f"{USER}@{HOST}:{remote}/"])
    activate = f"python3 {remote}/activate.py {args.component} {args.release} {remote}"
    command = (f"python3 {remote}/bootstrap_host.py {remote}/bootstrap.json {remote}/schema.sha256 && "
               if args.bootstrap_host else "") + activate
    # No passwords in command arguments, remote files or workflow artifacts.
    execute(ssh + ["sudo -k -S -p '' sh -c " + "'" + command + "'"], sudo_password + "\n")
    execute(ssh + [f"rm -f -- {remote}/bootstrap.json"])
if __name__ == "__main__":
    main()
