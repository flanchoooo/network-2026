#!/usr/bin/env python3
"""Package only release files, never .env, signing keys or production data."""
import argparse
import hashlib
from pathlib import Path
import shutil
import tarfile

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("component", choices=["frontend", "backend"])
    parser.add_argument("--output", type=Path, default=Path("out"))
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=False)
    if args.component == "frontend":
        source = Path("dist")
        if not (source / "index.html").is_file():
            parser.error("Build frontend first")
        with tarfile.open(args.output / "frontend.tar.gz", "w:gz") as target:
            for path in sorted(source.rglob("*")):
                if path.is_symlink():
                    parser.error("Frontend build contains a symlink")
                if path.is_file():
                    target.add(path, arcname=str(path.relative_to(source)), recursive=False)
    else:
        source = Path("target/app.jar")
        migrations = sorted(Path("src/main/resources/db/mysql").glob("V*.sql"))
        if not source.is_file() or not any(p.name.startswith("V8__") for p in migrations):
            parser.error("Build the current application with V1-V8 migrations first")
        shutil.copyfile(source, args.output / "app.jar")
        schema = "".join(hashlib.sha256(p.read_bytes()).hexdigest() + "  " + p.name + "\n"
                         for p in migrations)
        (args.output / "schema.sha256").write_text(schema, encoding="utf-8")
    checksums = []
    for path in sorted(args.output.iterdir()):
        with path.open("rb") as stream:
            checksums.append(hashlib.file_digest(stream, "sha256").hexdigest() + "  " + path.name + "\n")
    (args.output / "SHA256SUMS").write_text("".join(checksums), encoding="utf-8")
if __name__ == "__main__":
    main()
