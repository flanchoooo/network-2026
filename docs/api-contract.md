# Stage 1: confirmed backend contract

Source of truth: [generated OpenAPI](../../docs/openapi.json), [API conventions](../../docs/api-conventions.md), and the Spring controllers/services. The legacy Laravel page routes are not used. Business APIs below return JSON; document and export endpoints use their documented binary formats. Base URL: `/api/v1`. JSON uses snake_case, monetary values and IDs are strings, instants include UTC timezone information. Pages use zero-based `page`, bounded `size`, `items`, `total`, `page`, `size`.

## Implemented frontend calls

| Method / path | Request | Response / policy |
|---|---|---|
| POST `/auth/login` | email, password | 200: token_type, access_token, refresh_token, expires_at, user. Active/nondeleted account only; invalid/inactive credentials remain generic. Rate limited. |
| POST `/auth/register` | name, email, password, password_confirmation | 201: suspended teller user, no branch. Unknown/privileged fields rejected. No automatic login. |
| POST `/auth/refresh` | refresh_token | 200: same token envelope; rotates the refresh credential. Reuse revokes the family including access tokens. |
| POST `/auth/logout` | Bearer header, no JSON payload | 204; immediately revokes current session family. |
| GET `/auth/me` | Bearer header | Live user including effective role, permissions, status, branch_id, personal operation flags, version. `/account/me` remains an alias. |
| POST `/auth/forgot-password` | email | Generic 202 regardless of account eligibility; delivery is server-configured. |
| POST `/auth/reset-password` | token, password, password_confirmation | 204; token is single-use/short-lived; revokes all account sessions. |
| GET `/account/capabilities` | Bearer header | Own branch `{id,name,code}` or null; can_send_money/can_cash_out combine current actor access, global flags and branch presence. Available to every authenticated role; exposes no administrative settings. |
| GET `/teller/dashboard` | Bearer header | Teller/super administrator; teller requires a branch. by_currency contains code, decimals, sent/received counts and decimal totals for today's UTC day. |
| GET `/admin/dashboard` | Bearer header | Admin/super administrator/reporting roles; total_transactions, active_branches, active_tellers, branches_performance, volume_by_currency. UI excludes mixed-currency total_volume. |
| GET `/transactions?size=5` | Bearer header | Last rolling 24 hours, newest first. Teller sees own sends/payouts; admin/super administrator see network activity. Reports role cannot access it and does not request it. Each item includes time, type, reference, currency_id, amount, status, transaction_id, payout_id. |

User fields: id, name, email, role (`super_admin`, `admin`, `teller`, `reports`), status (`active`, `suspended`), branch_id, can_send_money, can_cash_out, version, permissions, created_at, updated_at. The UI does not infer extra permissions from a role label. Super-administrator behavior is resolved by the backend; global OFF still denies operations.

Password validation: 8–72 UTF-8 bytes for new passwords, exact confirmation, name/email at most 255 characters, valid email and uniqueness. Frontend checks supplement backend validation. `422` returns problem+json with detail and `fields: [{field,reason}]`; DTO field names may be camelCase and the client maps them to form snake_case names. Correlation IDs are retained for support. `400` rejects malformed/unknown inputs; `401` is missing/invalid session; `403` is insufficient access; `409` is a state/version conflict; `429` is rate limiting. No recursive refresh, network retries, or 403 refresh attempts occur.

## Implemented workflow API map

Exact schemas, validation and allowed transitions remain in OpenAPI and the existing [backend handover](../../docs/handover.md). The transaction, expense, administration, report and audit screens now use these contracts; optional legacy/share/reveal-code endpoints remain documented backend capabilities.

| Feature | Existing APIs |
|---|---|
| Send | GET `/operations/send/options`; POST `/operations/send/preview`; POST `/operations/send` with Idempotency-Key; GET `/operations/send/{id}/summary`, `/summary.pdf`, `/share`; GET `/operations/contacts` |
| Cash-out/payout | POST `/operations/cashout/preview`, `/operations/cashout`; GET `/teller/transactions/{id}`; POST `/teller/transactions/{id}/payout`; GET `/teller/transactions/{id}/receipt`, `/receipt.pdf` |
| Transactions | GET `/transactions`, `/transactions/{id}` (operations aliases also exist); POST `/admin/reversals/preview`, `/admin/reversals` |
| Expenses | GET/POST `/expenses`; GET/PUT `/expenses/{id}`; GET `/expenses/options`; POST `/expenses/{id}/{action}`; POST `/expenses/{id}/attachments`; GET `/expenses/{id}/attachments/{attachment}/download`, `/approvals`, `/audit-history`; GET `/admin/expenses/{queue}`; POST `/admin/expenses/{id}/{action}` |
| Users/access | GET/POST `/users`; GET/PUT `/users/{id}`; GET `/users/options`; PATCH `/users/{id}/activate`, `/suspend`; PUT `/users/{id}/role`, `/permissions`; GET/PUT `/feature-flags` |
| Catalogs | GET/POST `/branches`, `/currencies`, `/fees`, `/fx-rates`; GET/PUT/DELETE each `/{id}`; PATCH each `/{id}/activate`, `/deactivate` |
| Reports/audit | GET `/admin/reports`, `/admin/reports/{name}`; POST `/admin/reports/transactions/{id}/reveal-code`; GET `/audit-events` |
| Public proof | GET `/pop/{reference}.pdf` with backend-signed, expiring share parameters; never construct or guess signatures in the frontend |

Later monetary writes must use the backend's idempotency contract; do not blindly retry writes on transport failures. Downloads must inspect status/content type, preserve safe backend filenames and revoke object URLs. Versioned writes must surface 409 rather than overwrite data. The original `sql.sql` and applied migrations remain unchanged by this frontend work.


## Additive contract updates for the completed frontend

- `GET /users/{id}/permissions`: super-administrator only; returns `id`, `version` and **direct** `permissions`. The user DTO continues to return effective permissions. This distinction prevents the editor from accidentally persisting inherited role grants as direct grants. PUT uses the returned version.
- Transfer summary/detail, cash-out and reversal responses now include `source_currency_code` and `destination_currency_code` alongside existing IDs. Existing fields and authorization remain compatible. Legacy missing currency IDs produce null codes. Normal details still omit payout codes.
- CORS exposes `Content-Disposition` alongside `X-Correlation-ID`, so authorized cross-origin downloads can read filenames. Origin and credential policies are otherwise unchanged.
- Multipart attachments use FormData with the browser-provided boundary; approval and upload writes include the expense version. Financial POST requests include a stable `Idempotency-Key` for each reviewed payload.
