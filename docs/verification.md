# Frontend verification

Verified 15 October 2026 using synthetic accounts and isolated MySQL/Spring instances. No production data, customer credentials, real financial transfers, SMS or external email was used.

## Automated

- TypeScript strict checking, ESLint (zero warnings), Prettier and Vite production build pass.
- **35 frontend tests pass**: authentication/recovery, session restoration, concurrent refresh, failure/logout races, cross-tab logout, live permissions, safe redirects, binary/CSV MIME and error handling, Unicode filenames, empty exports, multipart boundaries, stable idempotency keys, role/branch route policy, send quote/confirmation, versioned expense decisions and duplicate submission prevention.
- Backend Maven `verify`: **109 tests pass**, zero failures/errors/skips, against temporary native MySQL. Additional focused transfer/OpenAPI checks pass after explicit currency-code assertions. Coverage includes direct-grant read authorization, authentication, financial idempotency/precision, expenses/attachments/approvals, reports/CSV, audit persistence, CORS and documentation policy.
- OpenAPI regenerated from the tested backend.

## Real browser and API checks

| Workflow | Evidence |
|---|---|
| Authentication/roles | Synthetic teller, administrator, reporting and super-administrator accounts; login, opt-in reload restoration, logout, route and navigation restrictions. |
| Send money | Customer/compliance fields → currency/amount → real quote (367.00 source, 100.00 destination, 3.67 fees) → confirmed transfer → authoritative summary and real PDF download. |
| Payout | Verified code/receiver; 25.00 cash-out leaves 75.00; teller payout of 75.00 leaves 0.00 and PAID_OUT. Real receipt PDF bytes verified through the authenticated endpoint. |
| Reversal | Super-administrator verifies a separate eligible transfer, sees AED/USD amounts and paid balance, confirms reversal and receives REVERSED. |
| Expense | Teller creates and submits; administrator approves; multipart synthetic PNG receipt uploaded; acquittal submitted; super-administrator final approval; APPROVED_FINAL appears in the expense report as 25.50 USD. QA service was restarted from a private JAR copy for the receipt/final-approval checks; no production service was involved. |
| Audit | Real redacted upload, final-approval and report-export events appear with actor, entity, timestamp and correlation ID. Search is read-only. |
| Administration | Real user list/editor/direct-grant reads and branch list/editor inspected. Mutation contracts covered by backend integration tests; versioned expense write also covered in component/browser tests. Not every catalog/user destructive action was exercised through the browser. |
| Reports/files | All five report JSON and CSV endpoints verified with reporting-role credentials; reporting access to transaction operations denied. Actual expense CSV downloaded in the browser and checked for USD/25.50. Summary/receipt PDF signatures and attachment PNG bytes verified. |
| Appearance/responsiveness | Existing login/workspace checked at desktop, tablet and mobile sizes; completed forms/reports reviewed in light/dark modes, with internal table scrolling and visible keyboard focus. Native confirmation dialogs and mobile drawer support Escape/focus return. |

Saved previews: [desktop send form](screenshots/send-money-desktop.png), [mobile dark send form](screenshots/send-money-mobile-dark.png). Saved previews contain only synthetic data. No synthetic accounts are seeded into application migrations or shipped browser data. Temporary databases, attachment storage and test services are cleaned up after verification.

## Release limits

Production hosting, TLS, CSP and external SMTP delivery remain unverified. Docker work was skipped as requested. The production static build is ready in `dist/`; an optional static Nginx configuration is supplied, but no production host/domain was provided and nothing was deployed remotely. Downloads are bounded to 50 MB/60 seconds; large reports need narrower dates. Backend legacy mixed-currency CSV columns are documented, while the UI shows currency-separated totals.
