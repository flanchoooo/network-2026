# Production pipeline

GitHub Actions is configured independently in flanchoooo/network-2026 (frontend) and flanchoooo/network-2026-app (API). Pull requests run checks without production secrets. A successful push to main deploys that component to ubuntu@54.36.182.209 over SSH port 2026. A workflow_dispatch on main can also deploy. Production jobs use the production GitHub environment, and server-side locking serializes both repos. Deployment is not cancelled by a newer commit.

## One-time GitHub setup

In EACH repository, create Settings > Environments > production and restrict deployment branches to main.

Environment secrets:

- PRODUCTION_SSH_PASSWORD: the ubuntu SSH password.
- PRODUCTION_SUDO_PASSWORD: only if sudo uses a different password; otherwise the SSH password is reused for sudo.

Backend environment variable:

- PRODUCTION_ACME_EMAIL: an actual certificate contact email, used for first host setup only.

Enter credentials directly in GitHub's encrypted environment secrets, not source, workflow YAML, frontend variables, artifacts or chat. No SSH login key is required. Passwords are passed through the runner environment/SSH stdin, never command arguments. deploy/pipeline/known_hosts pins the target's existing public host key; verify its fingerprint through your server/provider before activation. A changed key fails closed rather than being automatically trusted.

Actions are pinned to verified official release commit hashes. Workflow permissions are contents:read; deployment secrets are only exposed to the separate production job on main. Environment approval is optional; enable it only if your release policy needs it.

## First production migration and host setup

The old production database, network.env, signing keys and attachments must be restored on the new server ONCE using deploy/migration/MIGRATION.md. Keep the old database-backed API inactive. Restore only network_prod, not mysql system tables. Apply runtime grants to a dedicated target runtime account and align its literal username/password in network.env. No pipeline step imports/overwrites production data, changes customer passwords, runs bootstrap seeds or runs Flyway.

Restore /etc/network-api/network.env and its referenced signing keys. Restore attachment files under /var/lib/network-api and set EXPENSE_STORAGE_PATH to their exact path. If the old app used /opt/network-api/data/expense-attachments, move/copy those files into the configured /var/lib path before setup. Existing server environment must have no duplicate keys or shell-variable aliases for database credentials.

Commit/merge the CURRENT API implementation before activating the backend workflow: its presently uncommitted phone/WhatsApp/V7-V8 changes are required by the mobile app and migrated schema. The workflow refuses to package the old six-migration scaffold.

Then run Production API from GitHub Actions on main with:

- bootstrap_host = true
- confirm_restored = RESTORED

This one explicit action checks restored migration versions and the administrator, installs a checksum-verified Temurin Java 17 runtime under /opt/network-api/runtime, creates the non-login service account, configures literal production settings, and wires systemd, Apache IP routing and TLS. It preserves existing named Apache websites and Docker services. It changes only this app's Apache/systemd files and enables the modules needed by it. Existing unmanaged files with those app-specific names fail for review rather than being overwritten. Existing database data and signing-key contents are not modified.

Certbot 5.4+ is needed for IP certificates. If the host's certbot is older, setup uses/installs the separate snap Certbot when snapd is available; it does not replace /usr/bin/certbot. If neither a current Certbot nor snapd is available, install one once and rerun. ACME state is isolated under /etc/network-api/acme so old certificate-renewal jobs for other websites remain separate. The API certificate has its own twice-daily renewal timer and Apache deploy hook.

The host remains Ubuntu 25.04, which is out of support; this pipeline does not upgrade a shared OS. Move to a supported host OS with a separate plan.

After the API is healthy, run/push the frontend workflow on main. Routine deployments then require no terminal commands or repeated password prompts.

## Routine behavior

Frontend: locked npm install, typecheck, lint, 40 application tests, deployment regression checks, production-only dependency audit, build with VITE_API_BASE_URL=/api/v1, checksum packaging, atomic static release activation and public HTTPS verification. The existing 35-file formatting baseline is reported non-blockingly rather than silently skipped or broadly reformatted in this change.

API: Java 17, disposable MySQL 8.4 service, the full Maven verify suite, deployment regression checks, JAR/migration-manifest packaging, atomic activation, local readiness/health and public HTTPS checks.

Both use a pinned SSH host key, SHA-256 artifact verification and immutable release directories. Backend rollouts require Flyway and administrator bootstrap to remain disabled. Migration-file changes stop the rollout for an explicit migration review. A failed health check restores the prior APPLICATION symlink; it never restores an old database or loses committed transactions. The first API release is stopped if there is no prior binary to restore. Hashed frontend assets are retained for already-open browser tabs.

Application release paths:

- /opt/network-api/releases/<commit>-<run>-<attempt>/app.jar
- /opt/network-api/current
- /var/www/network-frontend/releases/<commit>-<run>-<attempt>
- /var/www/network-frontend/current
- /var/www/network-frontend/assets (retained immutable hashed assets)

Secrets stay in root-owned /etc/network-api/network.env and private key files. Routine CI does not receive them. No real transaction, cash payout, email or WhatsApp message is sent by pipeline verification.

Old mobile APKs/signed PDF links still reference the old origin. The migration plan includes an old-origin relay or client transition; update the mobile APK to the new verified HTTPS origin separately. Do not restart the old database-backed app after the new server accepts writes.

## Verification and maintenance

Run python -m unittest discover -s deploy/pipeline/tests -v locally. Tests exercise archive traversal/link/size rejection, checksum mismatch, disabled-bootstrap enforcement, schema-change blocking, healthy activation and application rollback.

ship.py, activate.py, bootstrap_host.py, package.py, known_hosts and these tests are deliberately mirrored in both repos to avoid a cross-repo read/deploy token. Update both copies together. No new Python dependencies are required on the runner/server. sshpass is installed only on the ephemeral GitHub runner; it is not installed as a production daemon.

This source change alone does not enable a remote workflow. It must be pushed/merged, the production environment credentials configured, and the one-time migration restored. Those external steps must be confirmed before claiming production deployment is live.
