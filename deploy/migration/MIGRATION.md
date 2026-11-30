# Production migration: 207.180.228.232 to 54.36.182.209

Target SSH: ubuntu@54.36.182.209, port 2026. Public origin: https://54.36.182.209.

Observed on 26 November 2026: target Ubuntu 25.04 x86_64, MySQL 8.4.7, Apache already serving other websites, no host Java, no Network API directories. Source MySQL 8.0.46; network-api.service is inactive. Ubuntu 25.04 reached end of life on 15 January 2026; a supported host OS remains a production dependency. Do not upgrade/reinstall this shared server as part of this application migration without a separate plan.

## Preserve existing production state

Migrate network_prod, including Flyway history, users/password hashes, roles, permissions, branches, fees, FX, transactions, payouts, idempotency records and audit tables. Copy the signing keys, private environment and attachment storage. Do not run bootstrap, demo setup, reference seeds or destructive schema initialization. Do not import the old mysql system database into the target's existing MySQL installation.

The source backup helper requires the API to be inactive and rejects a manually started /opt/network-api/app.jar process. It does not stop/start services or alter the source database. It prompts for the source MySQL administrator password and creates a root-only backup, including /opt/network-api to retain any default relative attachment storage.

```sh
sudo bash /root/network-migration/source-backup.sh /var/backups/network-api-20261126
```

Copy production-transfer.tar.gz to the ubuntu account on the specified new server over SSH/SCP. It contains secrets and financial data; keep it private and out of the web root, Git and public release archives. Compare the archive's SHA-256 before extraction. Extract into a new private staging directory, not /, then run sha256sum -c SHA256SUMS inside it. Inspect manifest and paths before installing specific application files.

## Target staging gates

1. Preserve the existing Apache sites, MySQL databases/users and Docker workloads. Confirm API port 127.0.0.1:8081 is free. No global database bind-address/firewall/OS changes are part of the app migration.
2. Provide a private Java 17 runtime for this app, with a vendor-published download checksum, rather than changing other applications' runtimes. The service must use its actual Java path.
3. Verify network_prod does not already exist before creating/importing it. If it exists, stop for review; never restore over an existing schema. Restore only the application's logical dump. Create a dedicated target runtime SQL account without altering accounts used by other apps, and apply the existing audited-app runtime grants to that account.
4. Install the staged JAR. Restore both configured and default attachment locations, and retain signing keys. Set ownership for the new local network-api service account rather than relying on old numeric UIDs. Environment files stay root-owned mode 0600; only the service account can read its private keys and attachments.
5. Update literal DB_URL/SPRING_DATASOURCE_URL, runtime DB credentials, JWT_ISSUER, PUBLIC_BASE_URL, CORS_ORIGINS and reset-link origin for the new server. Preserve provider secrets and signing key contents. Remove unresolved placeholder aliases. Set SERVER_ADDRESS=127.0.0.1, SERVER_PORT=8081, SPRING_FLYWAY_ENABLED=false and BOOTSTRAP_ADMIN_ENABLED=false. Disable mail health only while mail delivery is intentionally disabled. Do not enable messaging just to test deployment.
6. Start the service on loopback first. Check both health and readiness, SQL row counts and migration versions against the source, login/permissions, an existing transaction and an authenticated PDF download. Never create real transfers or send provider messages as an automatic smoke test.
7. Serve the frontend statically through a separate Apache IP virtual host; use SPA fallback and proxy /api to loopback 8081. Keep named sites intact. An IP TLS virtual host must become the default certificate for clients that do not send SNI; check the actual Apache ordering before enabling it. Request a fresh certificate for 54.36.182.209 and configure an Apache renewal deploy hook. The old server certificate cannot cover the new IP.
8. Verify HTTPS from another machine without disabling certificate checks. Check frontend routes, protected API 401/403 behavior and existing account permissions. Update the mobile APK's origin only after this succeeds.

## Cutover and rollback

Keep one writable backend. The source is already inactive: retain it that way throughout final backup/import/activation. If it becomes active again, take a new final backup after a planned write freeze rather than relying on the previous snapshot.

Before new-server writes begin, rollback can leave the target disabled and return to the unchanged source service, after checking the source's own health/configuration. Once the new server accepts writes, do not restart the old database-backed API as a rollback: that would fork financial records. A later rollback needs a reverse data migration or reconciliation.

Old mobile installations and signed document URLs still refer to the old origin. Keep the old HTTPS origin available as a verified reverse proxy to the new host for the transition, or explicitly retire those clients/links. Preserve signing keys so valid unexpired PDF signatures remain verifiable; migrated authentication sessions may require sign-in when issuer/origin changes.

## Local release checks

Backend release: network-api-20261126.jar. All 133 backend tests passed with no skipped tests on a disposable MySQL instance. React frontend typecheck, lint, 40 tests and production build passed. The repository's formatting check reports existing differences across 35 files; no broad reformat is included. Dependency audit findings inspected so far belong to development tooling (jsdom/undici and ESLint/minimatch), not to the shipped static bundle. Record the final production-only audit and artifact hashes with the release.

Remote deployment is not completed by this document or these local builds. Verify each target gate before the next step.
