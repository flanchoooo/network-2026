#!/usr/bin/env python3
"""Atomic application-only releases. Never imports, migrates or rolls back a database."""
import argparse
try:
    import fcntl
except ImportError:  # Pure archive/rollback helpers are also tested on Windows.
    fcntl = None
import hashlib
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import tarfile
import tempfile
import time
import urllib.error
import urllib.request
from bootstrap_host import read_env

ORIGIN = "https://54.36.182.209"
ROOT = Path("/opt/network-api")
CONFIG = Path("/etc/network-api")
WEB = Path("/var/www/network-frontend")
INCOMING = Path("/home/ubuntu/network-ci/incoming")

class AssetReferences(HTMLParser):
    def __init__(self):
        super().__init__()
        self.scripts = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == "script" and attributes.get("type") == "module" and attributes.get("src"):
            self.scripts.append(attributes["src"])

def frontend_script(root):
    parser = AssetReferences()
    parser.feed((root / "index.html").read_text(encoding="utf-8"))
    if not parser.scripts:
        raise ValueError("Frontend module script is missing")
    for reference in parser.scripts:
        if not re.fullmatch(r"/assets/[A-Za-z0-9_.-]+[.]js", reference):
            raise ValueError("Unexpected frontend module path")
        path = root / reference.lstrip("/")
        if not path.is_file() or path.is_symlink():
            raise ValueError("Frontend module asset is missing")
    return parser.scripts[0]

def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()

def safe_extract(archive, destination, max_bytes=512 * 1024 * 1024):
    """Frontend archives may contain only ordinary files/directories within this root."""
    with tarfile.open(archive, "r:gz") as source:
        members = source.getmembers()
        if sum(m.size for m in members) > max_bytes:
            raise ValueError("Frontend archive exceeds its size limit")
        for member in members:
            name = member.name.removeprefix("./")
            parts = Path(name).parts
            if member.name.startswith("/") or ".." in parts or not (member.isfile() or member.isdir()):
                raise ValueError("Unsafe frontend archive member")
        source.extractall(destination, members=members, filter="data")

def health(url, attempts=45, opener=None):
    opener = opener or urllib.request.build_opener()
    for attempt in range(attempts):
        try:
            with opener.open(url, timeout=5) as response:
                if response.status == 200 and json.load(response).get("status") == "UP":
                    return
        except (OSError, ValueError, urllib.error.URLError):
            pass
        if attempt + 1 < attempts:
            time.sleep(2)
    raise RuntimeError("Health verification failed")

def switch(link, target):
    temporary = link.with_name(link.name + ".next")
    if temporary.exists() or temporary.is_symlink():
        temporary.unlink()
    temporary.symlink_to(target)
    os.replace(temporary, link)

def previous_release(link, allowed_root):
    if not link.is_symlink():
        if link.exists():
            raise ValueError("Current release must be a managed symbolic link")
        return None
    previous = link.resolve(strict=True)
    if not previous.is_relative_to(allowed_root.resolve()):
        raise ValueError("Current release points outside managed releases")
    return previous

def rollback(link, previous):
    if previous is None:
        link.unlink(missing_ok=True)
    else:
        switch(link, previous)

def run(command):
    # Never echo server settings, credentials or raw application logs into CI.
    result = subprocess.run(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if result.returncode:
        raise RuntimeError("Server command failed: " + command[0])

def deploy(component, release, incoming):
    if any(path.resolve() != path for path in (ROOT, WEB, CONFIG)):
        raise ValueError("Managed application paths cannot redirect outside their fixed locations")
    if not re.fullmatch(r"[0-9a-f]{40}-[0-9]+-[0-9]+", release):
        raise ValueError("Invalid release identifier")
    if (INCOMING.resolve() != INCOMING or incoming.is_symlink() or
        incoming.resolve().parent != INCOMING or incoming.name != component + "-" + release):
        raise ValueError("Unexpected incoming directory")
    if not (CONFIG / "deployment.ready").is_file():
        raise RuntimeError("Initial migration/host setup is incomplete; run the one-time host bootstrap")
    environment = read_env(CONFIG / "network.env")
    for key in ("SPRING_FLYWAY_ENABLED", "BOOTSTRAP_ADMIN_ENABLED"):
        if environment.get(key) != "false":
            raise ValueError("Routine deployments require " + key + "=false")
    if environment.get("PUBLIC_BASE_URL") != ORIGIN or environment.get("SERVER_ADDRESS") != "127.0.0.1":
        raise ValueError("Unexpected production origin or bind address")
    artifact = "app.jar" if component == "backend" else "frontend.tar.gz"
    expected_files = {artifact, "SHA256SUMS"}
    if component == "backend":
        expected_files.add("schema.sha256")
    checksums = {}
    for line in (incoming / "SHA256SUMS").read_text().splitlines():
        value, name = line.split("  ", 1)
        if not re.fullmatch(r"[a-f0-9]{64}", value) or name not in expected_files - {"SHA256SUMS"}:
            raise ValueError("Invalid artifact checksum manifest")
        if name in checksums:
            raise ValueError("Duplicate artifact checksum")
        checksums[name] = value
    if set(checksums) != expected_files - {"SHA256SUMS"}:
        raise ValueError("Incomplete artifact checksum manifest")

    parent = ROOT if component == "backend" else WEB
    releases = parent / "releases"
    releases.mkdir(parents=True, exist_ok=True)
    destination = releases / release
    if destination.exists():
        raise ValueError("Release already exists; use a fresh workflow attempt")
    link = parent / "current"
    previous = previous_release(link, releases)
    script_reference = None
    with tempfile.TemporaryDirectory(prefix=".staging-", dir=releases) as private:
        staging = Path(private)
        for name, expected in checksums.items():
            source = incoming / name
            if source.is_symlink() or not source.is_file():
                raise ValueError("Artifact is missing or is a symbolic link")
            shutil.copyfile(source, staging / name, follow_symlinks=False)
            if digest(staging / name) != expected:
                raise ValueError("Artifact checksum mismatch")
        if component == "backend":
            baseline = CONFIG / "schema.sha256"
            schema = (staging / "schema.sha256").read_bytes()
            if not baseline.is_file() or baseline.read_bytes() != schema:
                raise RuntimeError("Database migration review required: migration files differ from the provisioned schema")
            destination.mkdir(mode=0o755)
            shutil.copyfile(staging / "app.jar", destination / "app.jar")
            os.chmod(destination / "app.jar", 0o644)
        else:
            health("http://127.0.0.1:8081/actuator/health/readiness")
            safe_extract(staging / artifact, staging / "www")
            if not (staging / "www/index.html").is_file():
                raise ValueError("Frontend index.html is missing")
            script_reference = frontend_script(staging / "www")
            shutil.copytree(staging / "www", destination)
            # Retain immutable hashed assets so open browser tabs survive a release switch.
            shared = WEB / "assets"
            shared.mkdir(exist_ok=True)
            for source in (destination / "assets").glob("*"):
                if not source.is_file() or source.is_symlink():
                    raise ValueError("Unexpected frontend asset")
                target = shared / source.name
                if target.exists() and digest(target) != digest(source):
                    raise ValueError("Hashed asset collision")
                if not target.exists():
                    shutil.copyfile(source, target)
                    target.chmod(0o644)
    activated = False
    try:
        switch(link, destination)
        activated = True
        if component == "backend":
            run(["systemctl", "restart", "network-api.service"])
            health("http://127.0.0.1:8081/actuator/health/readiness")
            health("http://127.0.0.1:8081/actuator/health")
        health(ORIGIN + "/actuator/health", attempts=5)
        if component == "frontend":
            # Fetch actual index through Apache; no SPA fallback may substitute a failing API.
            with urllib.request.urlopen(ORIGIN + "/", timeout=10) as response:
                if response.status != 200 or "text/html" not in response.headers.get("Content-Type", ""):
                    raise RuntimeError("Frontend HTTP verification failed")
                if b"Network Connection" not in response.read(2 * 1024 * 1024):
                    raise RuntimeError("Unexpected frontend response")
            with urllib.request.urlopen(ORIGIN + script_reference, timeout=15) as response:
                expected_script = destination / script_reference.lstrip("/")
                expected_size = expected_script.stat().st_size
                if response.status != 200 or hashlib.sha256(response.read(expected_size + 1)).hexdigest() != digest(expected_script):
                    raise RuntimeError("Public frontend script verification failed")
    except BaseException:
        if activated:
            rollback(link, previous)
            if component == "backend":
                run(["systemctl", "restart" if previous else "stop", "network-api.service"])
                if previous:
                    health("http://127.0.0.1:8081/actuator/health/readiness")
        raise
    print(json.dumps({"component": component, "release": release, "status": "healthy"}))

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("component", choices=["frontend", "backend"])
    parser.add_argument("release")
    parser.add_argument("incoming", type=Path)
    args = parser.parse_args()
    if not hasattr(os, "geteuid") or os.geteuid() != 0:
        parser.error("Activation requires sudo")
    def interrupted(_signum, _frame):
        raise InterruptedError("Deployment interrupted")
    signal.signal(signal.SIGTERM, interrupted)
    signal.signal(signal.SIGHUP, interrupted)
    with Path("/run/lock/network-deploy.lock").open("a") as lock:
        # The same lock serializes both repositories on the server.
        fcntl.flock(lock, fcntl.LOCK_EX)
        deploy(args.component, args.release, args.incoming)
if __name__ == "__main__":
    main()
