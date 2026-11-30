#!/usr/bin/env python3
"""One-time host wiring AFTER the production database/config/keys have been restored.
No database creation, SQL import, schema migration, seed, or admin bootstrap is performed.
"""
import argparse
try:
    import grp
    import pwd
except ImportError:  # Environment parsing is tested on Windows as well as Linux.
    grp = pwd = None
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import subprocess
import tarfile
import tempfile
import urllib.request

ROOT = Path("/opt/network-api")
CONFIG = Path("/etc/network-api")
ORIGIN = "https://54.36.182.209"
MANAGED = "# Managed by Network Connection CI\n"

def run(args, capture=False):
    result = subprocess.run(args, capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError("Host setup command failed: " + args[0] + "; inspect it on the server")
    return result.stdout if capture else None

def read_env(path):
    values = {}
    for line in path.read_text().splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        key, separator, value = line.partition("=")
        if not separator or not re.fullmatch(r"[A-Z][A-Z0-9_]*", key):
            raise ValueError("Environment must contain literal KEY=value entries")
        if key in values:
            raise ValueError("Duplicate environment key; resolve it before host setup: " + key)
        # Existing deployment uses single-line systemd literals; never source/eval the file.
        lexer = shlex.shlex(value.strip(), posix=True)
        lexer.whitespace = ""
        lexer.whitespace_split = True
        lexer.commenters = ""
        values[key] = "".join(lexer)
    return values

def write_env(path, values):
    def quote(value):
        if "\n" in value or "\r" in value:
            raise ValueError("Multiline environment values are refused")
        return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", newline="\n", dir=path.parent,
                                     prefix=".network-env-", delete=False) as output:
        temporary = Path(output.name)
        output.write("".join(k + "=" + quote(v) + "\n" for k, v in values.items()))
    os.replace(temporary, path)

def database_versions(values):
    username = values.get("DB_USERNAME") or values.get("SPRING_DATASOURCE_USERNAME")
    password = values.get("DB_PASSWORD") or values.get("SPRING_DATASOURCE_PASSWORD")
    if not username or username == "root" or not password or "${" in username + password:
        raise ValueError("Restore literal dedicated runtime database credentials first")
    url = values.get("DB_URL") or values.get("SPRING_DATASOURCE_URL", "")
    if not re.fullmatch(r"jdbc:mysql://127[.]0[.]0[.]1:3306/network_prod(?:[?].*)?", url):
        raise ValueError("The migrated database must be network_prod on local MySQL port 3306")
    with tempfile.TemporaryDirectory(prefix="network-db-check-") as directory:
        path = Path(directory) / "client.cnf"
        def escaped(value):
            return value.replace("\\", "\\\\").replace('"', '\\"')
        path.write_text('[client]\nprotocol=TCP\nhost=127.0.0.1\nport=3306\nuser="' +
                        escaped(username) + '"\npassword="' + escaped(password) + '"\n')
        path.chmod(0o600)
        result = run(["mysql", "--defaults-extra-file=" + str(path), "--batch", "--skip-column-names",
                      "network_prod", "-e",
                      "SELECT GROUP_CONCAT(version ORDER BY installed_rank) FROM flyway_schema_history WHERE success=1 AND type='SQL'; SELECT COUNT(*) FROM users WHERE role='super_admin' AND status='active';"], capture=True)
    lines = result.strip().splitlines()
    if len(lines) != 2 or not lines[1].isdigit() or int(lines[1]) < 1:
        raise ValueError("Restored migrations/administrator not verified; do not run a fresh bootstrap")
    return lines[0].split(","), username, password, url

def java17():
    executable = ROOT / "runtime/bin/java"
    if executable.exists():
        version = run([str(executable), "-version"], capture=True)  # Java prints version on stderr; exit success is checked.
        return
    api = "https://api.adoptium.net/v3/assets/latest/17/hotspot?architecture=x64&heap_size=normal&image_type=jre&jvm_impl=hotspot&os=linux&vendor=eclipse"
    with urllib.request.urlopen(api, timeout=30) as response:
        asset = json.load(response)[0]
    package = asset["binary"]["package"]
    if asset["version"]["major"] != 17 or not package["link"].startswith("https://github.com/adoptium/temurin17-binaries/releases/download/"):
        raise ValueError("Unexpected Java runtime source")
    with tempfile.TemporaryDirectory(prefix=".java-", dir=ROOT) as directory:
        archive = Path(directory) / "java.tar.gz"
        with urllib.request.urlopen(package["link"], timeout=120) as response, archive.open("wb") as output:
            shutil.copyfileobj(response, output)
        with archive.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != package["checksum"]:
                raise ValueError("Java runtime checksum mismatch")
        destination = Path(directory) / "unpacked"
        with tarfile.open(archive) as source:
            source.extractall(destination, filter="data")
        roots = list(destination.iterdir())
        if len(roots) != 1 or not (roots[0] / "bin/java").is_file():
            raise ValueError("Unexpected Java runtime archive")
        shutil.move(str(roots[0]), ROOT / "runtime")
    run([str(executable), "-version"])

def managed_file(path, text, mode=0o644):
    if path.exists() and not path.read_text().startswith(MANAGED):
        raise ValueError("Existing unmanaged configuration requires review: " + str(path))
    path.write_text(MANAGED + text)
    path.chmod(mode)

def configure(origin, email, schema_file):
    if origin != ORIGIN or not re.fullmatch(r"[^@\s]+@[^@\s]+[.][^@\s]+", email):
        raise ValueError("Use the agreed production origin and an ACME contact email")
    if (CONFIG / "deployment.ready").exists():
        raise ValueError("Host is already initialized; run a normal deployment")
    for fixed in (ROOT, CONFIG, Path("/var/lib/network-api"), Path("/var/www/network-frontend")):
        if fixed.resolve() != fixed:
            raise ValueError("Managed application directories cannot be symbolic-link aliases")
    for command in ("mysql", "apache2ctl", "a2enmod", "a2ensite", "systemctl"):
        if not shutil.which(command):
            raise ValueError("Missing host prerequisite: " + command)
    env_file = CONFIG / "network.env"
    if not env_file.is_file():
        raise ValueError("Restore the old production network.env, signing keys, attachments and database first")
    values = read_env(env_file)
    versions, username, password, url = database_versions(values)
    expected_versions = []
    for line in schema_file.read_text().splitlines():
        match = re.fullmatch(r"[a-f0-9]{64}  V([0-9]+)__[A-Za-z0-9_]+[.]sql", line)
        if not match:
            raise ValueError("Invalid schema manifest")
        expected_versions.append(match[1])
    if sorted(versions, key=int) != sorted(expected_versions, key=int):
        raise ValueError("Restored database migrations do not match the release")
    private = Path(values.get("JWT_PRIVATE_KEY_PATH", ""))
    public = Path(values.get("JWT_PUBLIC_KEY_PATH", ""))
    for key in (private, public):
        if not key.is_file() or not key.resolve().is_relative_to(CONFIG.resolve()):
            raise ValueError("Restore signing keys inside /etc/network-api before setup")
    if not Path("/var/lib/network-api").is_dir():
        raise ValueError("Restore the production attachment directory first")
    ROOT.mkdir(parents=True, exist_ok=True)
    ROOT.chmod(0o755)
    java17()
    try:
        account = pwd.getpwnam("network-api")
    except KeyError:
        run(["useradd", "--system", "--user-group", "--home-dir", "/var/lib/network-api",
             "--no-create-home", "--shell", "/usr/sbin/nologin", "network-api"])
        account = pwd.getpwnam("network-api")
    group = account.pw_gid
    if grp.getgrgid(group).gr_name != "network-api":
        raise ValueError("The service account must use a dedicated network-api group")
    os.chown(CONFIG, 0, group)
    CONFIG.chmod(0o750)
    for key in (private, public):
        os.chown(key, 0, group)
        key.chmod(0o640)
        os.chown(key.parent, 0, group)
        key.parent.chmod(0o750)
    run(["chown", "-R", "--no-dereference", "network-api:" + grp.getgrgid(group).gr_name,
         "/var/lib/network-api"])
    source_properties = CONFIG / "application.properties"
    imports = ""
    if source_properties.exists():
        os.chown(source_properties, 0, group)
        source_properties.chmod(0o640)
        imports = "spring.config.import=optional:file:/etc/network-api/application.properties\n"
    properties = CONFIG / "ci.properties"
    properties.write_text(imports + "server.forward-headers-strategy=native\n"
        "server.tomcat.remoteip.internal-proxies=127[.]0[.]0[.]1|::1|0:0:0:0:0:0:0:1\n"
        "server.tomcat.remoteip.protocol-header=x-forwarded-proto\n")
    os.chown(properties, 0, group)
    properties.chmod(0o640)
    storage = values.get("EXPENSE_STORAGE_PATH") or "/var/lib/network-api/attachments"
    if not Path(storage).is_absolute() or not Path(storage).resolve().is_relative_to(Path("/var/lib/network-api").resolve()):
        raise ValueError("Move legacy relative attachment storage into /var/lib/network-api and configure its restored path first")
    legacy_storage = ROOT / "data/expense-attachments"
    if not values.get("EXPENSE_STORAGE_PATH") and legacy_storage.is_dir() and any(legacy_storage.iterdir()):
        raise ValueError("Restore legacy attachment files into the configured /var/lib storage before setup")
    Path(storage).mkdir(parents=True, exist_ok=True)
    Path(storage).chmod(0o700)
    os.chown(storage, account.pw_uid, group)
    values.update({"SPRING_PROFILES_ACTIVE": "prod",
        "SPRING_CONFIG_ADDITIONAL_LOCATION": "file:/etc/network-api/ci.properties",
        "DB_URL": url, "SPRING_DATASOURCE_URL": url,
        "DB_USERNAME": username, "SPRING_DATASOURCE_USERNAME": username,
        "DB_PASSWORD": password, "SPRING_DATASOURCE_PASSWORD": password,
        "SPRING_FLYWAY_ENABLED": "false", "BOOTSTRAP_ADMIN_ENABLED": "false",
        "SERVER_ADDRESS": "127.0.0.1", "SERVER_PORT": "8081", "EXPENSE_STORAGE_PATH": storage,
        "JWT_ISSUER": origin, "PUBLIC_BASE_URL": origin,
        "CORS_ORIGINS": origin, "RESET_LINK_BASE": origin + "/reset-password"})
    if values.get("RESET_DELIVERY_ENABLED", "false").lower() == "false" and not values.get("SMTP_HOST"):
        values["MANAGEMENT_HEALTH_MAIL_ENABLED"] = "false"
    write_env(env_file, values)
    run(["a2enmod", "ssl", "proxy", "proxy_http", "headers", "rewrite", "alias"])
    web = Path("/var/www/network-frontend")
    (web / "releases").mkdir(parents=True, exist_ok=True)
    (web / "assets").mkdir(exist_ok=True)
    # Before the frontend is deployed, serve a small static placeholder on this IP only.
    empty = web / "releases/pre-frontend"
    empty.mkdir(exist_ok=True)
    (empty / "index.html").write_text("<!doctype html><title>Network Connection</title><p>Deployment in progress.</p>")
    if not (web / "current").exists():
        (web / "current").symlink_to(empty)
    challenge = Path("/var/www/network-acme")
    challenge.mkdir(exist_ok=True)
    http = Path("/etc/apache2/sites-available/000-network-api-ip.conf")
    managed_file(http, f"""<VirtualHost *:80>
ServerName 54.36.182.209
DocumentRoot {challenge}
<Directory {challenge}>
Options None
AllowOverride None
Require all granted
</Directory>
RewriteEngine On
RewriteCond %{{REQUEST_URI}} !^/\\.well-known/acme-challenge/
RewriteRule ^ {origin}%{{REQUEST_URI}} [R=308,L,NE]
</VirtualHost>
""")
    run(["a2ensite", http.name])
    run(["apache2ctl", "configtest"])
    run(["systemctl", "reload", "apache2"])
    certbot = "/snap/bin/certbot" if Path("/snap/bin/certbot").is_file() else shutil.which("certbot")
    output = run([certbot, "--version"], capture=True) if certbot else ""
    match = re.search(r"(\d+)[.](\d+)", output)
    if not match or tuple(map(int, match.groups())) < (5, 4):
        if not shutil.which("snap"):
            raise ValueError("Install Certbot 5.4+ or snapd once before first setup; other sites' certbot is not replaced")
        run(["snap", "refresh" if Path("/snap/bin/certbot").exists() else "install", "--classic", "certbot"])
        certbot = "/snap/bin/certbot"
    acme = CONFIG / "acme"
    work = "/var/lib/network-api/acme-work"
    logs = "/var/log/network-api-acme"
    cert_options = ["--config-dir", str(acme), "--work-dir", work, "--logs-dir", logs]
    run([certbot, "certonly", "--non-interactive", "--agree-tos", "--email", email,
         "--webroot", "--webroot-path", str(challenge), "--preferred-profile", "shortlived",
         "--ip-address", "54.36.182.209", "--cert-name", "network-api-ip", *cert_options])
    tls = Path("/etc/apache2/sites-available/000-network-api-ip-ssl.conf")
    managed_file(tls, f"""<VirtualHost *:443>
ServerName 54.36.182.209
SSLEngine on
SSLCertificateFile {acme}/live/network-api-ip/fullchain.pem
SSLCertificateKeyFile {acme}/live/network-api-ip/privkey.pem
SSLProtocol -all +TLSv1.2 +TLSv1.3
ProxyRequests Off
ProxyPreserveHost On
RequestHeader set X-Forwarded-Proto "https"
ProxyPass "/api/" "http://127.0.0.1:8081/api/"
ProxyPassReverse "/api/" "http://127.0.0.1:8081/api/"
ProxyPass "/actuator/health" "http://127.0.0.1:8081/actuator/health"
ProxyPassReverse "/actuator/health" "http://127.0.0.1:8081/actuator/health"
<LocationMatch "^/actuator/(?!health(?:/|$))">
Require all denied
</LocationMatch>
Alias "/assets/" "{web}/assets/"
<Directory "{web}">
Options -Indexes +FollowSymLinks
AllowOverride None
Require all granted
</Directory>
DocumentRoot {web}/current
<Directory "{web}/current">
FallbackResource /index.html
</Directory>
<LocationMatch "^/assets/">
Header set Cache-Control "public, max-age=31536000, immutable"
</LocationMatch>
<LocationMatch "^/(?!assets/)">
Header set Cache-Control "no-store"
</LocationMatch>
</VirtualHost>
""")
    run(["a2ensite", tls.name])
    run(["apache2ctl", "configtest"])
    run(["systemctl", "reload", "apache2"])
    managed_file(Path("/etc/systemd/system/network-api.service"), """[Unit]
Description=Network Connection API
After=network-online.target mysql.service
Wants=network-online.target
[Service]
User=network-api
Group=""" + grp.getgrgid(group).gr_name + """
WorkingDirectory=/var/lib/network-api
EnvironmentFile=/etc/network-api/network.env
ExecStart=/opt/network-api/runtime/bin/java -Xms256m -Xmx1024m -jar /opt/network-api/current/app.jar
Restart=on-failure
RestartSec=5
SuccessExitStatus=143
TimeoutStopSec=60
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=full
ReadWritePaths=/var/lib/network-api
[Install]
WantedBy=multi-user.target
""")
    # Adopt a prior application JAR for application-only rollback if one was restored.
    legacy = ROOT / "app.jar"
    if legacy.is_file() and not (ROOT / "current").exists():
        prior = ROOT / "releases/pre-pipeline"
        prior.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(legacy, prior / "app.jar")
        (ROOT / "current").symlink_to(prior)
    hook = CONFIG / "reload-apache.sh"
    hook_text = "#!/bin/sh\n" + MANAGED + "set -eu\n/usr/sbin/apache2ctl configtest\n/usr/bin/systemctl reload apache2\n"
    if hook.exists() and hook.read_text() != hook_text:
        raise ValueError("Existing certificate hook requires review")
    hook.write_text(hook_text)
    hook.chmod(0o700)
    managed_file(Path("/etc/systemd/system/network-api-certbot.service"), f"""[Unit]
Description=Renew Network API IP certificate
[Service]
Type=oneshot
ExecStart={certbot} renew --quiet --config-dir {acme} --work-dir {work} --logs-dir {logs} --deploy-hook {hook}
""")
    managed_file(Path("/etc/systemd/system/network-api-certbot.timer"), """[Unit]
Description=Check Network API certificate renewal twice daily
[Timer]
OnCalendar=*-*-* 00,12:00:00
RandomizedDelaySec=3600
Persistent=true
[Install]
WantedBy=timers.target
""")
    run(["systemctl", "daemon-reload"])
    run(["systemctl", "enable", "network-api.service"])
    run(["systemctl", "enable", "--now", "network-api-certbot.timer"])
    shutil.copyfile(schema_file, CONFIG / "schema.sha256")
    (CONFIG / "schema.sha256").chmod(0o600)
    (CONFIG / "deployment.ready").write_text(json.dumps({"origin": origin, "migrations": versions}))
    (CONFIG / "deployment.ready").chmod(0o600)
    print("Host wired. The next activation starts the application. No database was modified.")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("config", type=Path)
    parser.add_argument("schema", type=Path)
    arguments = parser.parse_args()
    if os.geteuid() != 0:
        parser.error("Host setup requires sudo")
    settings = json.loads(arguments.config.read_text())
    configure(settings["origin"], settings["email"], arguments.schema)
