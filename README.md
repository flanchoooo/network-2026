# Network Connection frontend

Stages 1–7 of [FRONTED.md](FRONTED.md): the React/TypeScript application connected to the Spring API. The forest green, warm yellow, white, and muted gray palette follows the payment-document branding. Built with Vite, React Router, TanStack Query, Tailwind CSS, and shared CSS theme tokens. No demo API or seeded browser data is shipped.

## Run locally

Requires Node **22.12 or newer** (verified with 22.17) and npm.

```sh
cd /Users/flavian/Desktop/Apps/network-2026/frontend
npm ci
npm run dev
```

Open **http://127.0.0.1:5173**. Start the backend separately from the project root using Java 17, configured MySQL credentials, and the existing Maven wrapper:

```sh
./mvnw spring-boot:run -Dspring-boot.run.profiles=local
```

Follow the root README/database setup instructions first. No real account is created by the frontend. Use an existing active account; administrators create users and assign their branch from the Users screen after signing in. The disposable accounts used during verification are removed with their temporary database.

The development proxy forwards `/api` to `http://127.0.0.1:8080`. The backend's **local profile** explicitly permits localhost:3000, localhost:5173 and 127.0.0.1:5173; `CORS_ORIGINS` overrides this list. Other profiles retain their existing origin policy. If you change ports/origins, update the proxy and the backend's explicit CORS allowlist together.

`VITE_API_BASE_URL` defaults to `/api/v1`; see [.env.example](.env.example). Vite variables are public build-time values, never secrets. For a separate API origin, supply its complete `/api/v1` URL and configure backend CORS for the frontend's exact origin. No cookies are sent by this client.

For reset emails, configure the backend's `RESET_LINK_BASE=http://127.0.0.1:5173/reset-password`, mail settings, and `RESET_DELIVERY_ENABLED=true`. The UI is wired to the real reset APIs; external SMTP delivery has not been verified. Default disabled delivery intentionally returns the same generic confirmation.

## Included

- Login, administrator-managed accounts, password recovery/reset, confirmed logout.
- Protected routes and explicit session initialization; safe return routes.
- One shared refresh operation, one retry after a 401, no refresh on 403, late-response guards, cross-tab logout notifications and user-cache clearing.
- Send-money customer entry → backend quote → confirmation → summary/PDF; receiver/code verification for cash-out; teller partial/full payouts, receipts, and super-administrator reversals. Financial writes retain one idempotency key when retried from the same review screen.
- Expense creation/editing/submission/cancellation; administrator approval/rejection/return; quotation and receipt upload/download; acquittal submission and final approval/rejection/return, with version checks and visible history.
- User/branch/role/status and personal operation management; separate direct permission grants for super administrators; global feature flags; branch/currency/fee/FX catalog CRUD and status changes.
- Transactions, RBZ, teller, revenue and expense reports with server filters/pagination and authenticated CSV exports; read-only redacted audit search.
- Live teller/admin/reporting dashboard data, scoped recent activity, branch and effective operation access. Financial amounts stay decimal strings and are separated by currency. Mixed-currency aggregate monetary fields are deliberately not displayed.
- Responsive sidebar/drawer, account details, light/dark/system appearance and green/teal/blue accents. Native dialogs support Escape and focus management; controls have keyboard focus states and visible labels.

Access tokens and refresh tokens stay in memory by default. **Keep me signed in for this tab** explicitly opts into sessionStorage for the rotating refresh token only, allowing reload restoration. The current backend does not support HttpOnly refresh cookies. No credentials use localStorage; only appearance preferences are saved there. SessionStorage remains accessible to scripts and can be copied by a browser when duplicating a tab; the backend's refresh reuse detection can revoke that family. A cookie-based session design would require coordinated backend and CSRF changes. Prefer the default memory-only mode on shared devices.

The UI rechecks the current user and capabilities every 30 seconds while active and on focus. The backend enforces current access on every request. Scope changes use new cache keys; logout cancels and clears cached user data. Unconfirmed server logout is reported without restoring the local session.

Teller “today” totals use the backend's **UTC day**. Activity timestamps and the greeting use **Africa/Harare**. Recent history covers the backend's default rolling 24 hours. The current history response has a currency ID, not a code; the UI labels it honestly as `Currency #…`. Legacy records without currency metadata are not included by the backend's per-currency daily totals.

## Operation and download behavior

Backend calculations, status transitions and access checks remain authoritative. Record edits and approval decisions send the current version and surface conflicts; use **Reload current record** to retrieve the latest state. Confirmation dialogs precede financial commitments, access changes, expense decisions and deletion. No monetary calculation uses JavaScript floating-point arithmetic. If a financial request loses its response, check transaction history before starting another operation; retrying from the same review screen retains the original key. Leaving/reloading the screen starts a new operation.

Downloads use bearer authentication, validate status and MIME type, preserve sanitized backend filenames (including UTF-8), and release object URLs. File errors are shown instead of being saved as documents. Downloads have a 60-second timeout and 50 MB browser limit; narrow the report dates if necessary. Backend CORS exposes Content-Disposition. Report CSV is generated by the backend with formula-safe escaping. Per-currency totals are shown separately; teller CSV retains documented legacy mixed-currency aggregate columns.

Attachments accept the backend's PDF/PNG/JPEG/DOC/DOCX formats, up to 20 files at 10 MB each and the backend's 50 MB request limit. File content is validated by the server. Date-only expense values remain dates.

## Release status

Stages 1–7 are implemented. Stage 8 has automated and local real-backend verification; production deployment and external SMTP delivery remain unverified. [The production pipeline](deploy/pipeline/README.md) targets https://54.36.182.209 with verified builds, SSH deployment, HTTPS checks and application-only rollback. Activation still requires protected GitHub secrets and the one-time production-data migration. The implementation follows the available API; additional conveniences such as saved beneficiary lists, a payout-code reveal interface and super-administrator instant expense overrides are not included in these requested workflows. See [the verified API contract](docs/api-contract.md).

## Checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run format:check
```

Tests cover session storage/restoration, concurrent refresh, failure/reuse responses, 403 behavior, logout races, permission refresh, safe return paths, validation, recovery confirmation and duplicate submission prevention. Browser checks against a disposable MySQL/Spring backend cover real role-specific login, reload restoration, logout, dashboard states, mobile navigation and themes. See [verification notes](docs/verification.md).

`npm run build` writes `dist/`. Host it behind HTTPS with SPA fallback to `index.html`, and proxy `/api/v1` to the backend (or provide the API URL at build time). `vite preview` is only a local build preview. Configure production CORS explicitly; keep Swagger and Actuator behind the backend's existing policies. Inline theme initialization requires a CSP hash/nonce if a strict CSP is enabled by your host.

For static hosting without containers, [deploy/nginx.conf.example](deploy/nginx.conf.example) shows SPA fallback, `/api` proxying, upload limits and timeouts. Set its `root`, `server_name`, port and API address for your host; configure the backend CORS allowlist for that exact frontend origin. Validate with `nginx -t` on the target host before enabling it. The example is not installed or running on this Mac.
