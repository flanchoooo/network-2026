# React Frontend Agent Instructions

## Scope and Simplicity
- Inspect the existing code, package scripts, API client, and tests before editing. Follow established patterns.
- Use the smallest clear solution. Reuse existing libraries and components; avoid unnecessary dependencies, layers, frameworks, and rewrites.
- Treat these rules as the baseline for new applications. In existing projects, implement requirements relevant to the task and report remaining gaps.
- Use React. Prefer TypeScript with strict checking for new applications; do not convert an existing application wholesale without agreement.
- Organize related screens, hooks, and API calls by feature. Extract shared components only when there is a clear reuse need.

## Backend Contract
- Treat the backend API and its OpenAPI specification as the source of truth for endpoints, fields, permissions, validation, pagination, and errors.
- Never invent endpoints or present mock data as a working integration. Clearly identify missing backend capabilities.
- Centralize API configuration and authentication handling in the existing API client. Keep environment-specific URLs configurable.
- Use consistent pagination, sorting, filters, and error handling aligned with the backend.
- Preserve date-only values. Parse timestamps with timezone information and display them consistently in the user's intended timezone.
- Keep API changes compatible where practical and coordinate breaking changes with the backend.
- Never put secrets in frontend code or environment variables shipped to the browser.

## Login and Session Management
- Fully implement login, session restoration, logout, forgot-password, reset-password, and token refresh against the backend contract.
- Represent session initialization explicitly. Do not flash protected content or redirect to login before the session check finishes.
- Prefer short-lived access tokens held in memory and refresh credentials in Secure, HttpOnly cookies when supported by the backend. Do not default to localStorage for sensitive tokens.
- Match credential transport, CORS, cookie, and CSRF behavior to the backend. Never assume cookies remove the need for CSRF protection.
- Coordinate concurrent refresh requests through one shared refresh operation. Queue eligible requests and retry them at most once after successful refresh.
- Never refresh recursively or refresh on every error. Treat 401 as an authentication problem and 403 as insufficient permission.
- Clear session state and user-specific cached data when refresh fails or the user logs out. Revoke the backend session on logout where supported.
- Prevent an in-flight refresh or delayed response from restoring a session after logout. Keep other open tabs consistent with logout where practical.
- Preserve only safe, same-application return routes after login. Never allow arbitrary redirect URLs.
- Never log passwords, access tokens, refresh credentials, or reset tokens. Use generic password-reset request confirmations.

## Roles and Permissions
- Read effective roles and permissions from the backend. Hide or disable unavailable actions and protect routes consistently.
- Frontend checks improve usability; the backend must enforce authorization and record or tenant access.
- Provide role and permission assignment screens for authorized administrators when the backend supports them.
- Refresh effective permissions after changes according to the backend's session policy. Handle revoked access gracefully.
- Do not hardcode an admin bypass or infer permission solely from a role label when explicit permissions are available.

## Audit Trail
- Provide a read-only audit view backed by authorized backend APIs.
- Display who acted, when, the action, record, and outcome. Show redacted changes and correlation IDs when available and useful.
- Support server-side pagination and available filters such as actor, date range, action, entity, and outcome.
- Restrict audit viewing and export by permission. Never fabricate audit records or offer edit/delete actions.
- Keep sensitive values redacted. Display timestamps consistently and distinguish missing information from empty values.

## Reliable Downloads and CSV
- Download through the authenticated API client with the correct binary response handling. Do not parse binary responses as JSON or stringify a Blob.
- Check the HTTP status and expected response type before saving. Handle JSON/text error responses returned as blobs; never download an error message as a successful file.
- Use the backend filename from Content-Disposition when available, including encoded filenames; sanitize it and provide a safe fallback.
- If the API is cross-origin, document the backend requirement to expose Content-Disposition through CORS when needed.
- Create and revoke object URLs safely after the browser starts the download. Remove temporary link elements.
- Show progress or a clear loading state, prevent duplicate clicks, and report failures clearly. Respect valid empty exports.
- Prefer backend-generated CSV. If CSV must be generated in the browser, correctly escape commas, quotes, and line breaks; preserve Unicode and apply the agreed spreadsheet formula-injection protection to untrusted cells.
- Follow the agreed encoding and spreadsheet compatibility requirements. Do not silently alter identifiers or numeric precision.
- For large files, follow the backend's streaming or export-job contract instead of loading unlimited data into browser memory.

## Visual Design and Themes
- Deliver a polished, clean dashboard with deliberate spacing, typography, alignment, and a restrained color palette.
- Use Creative Tim's Material Dashboard React and Soft UI Dashboard React as visual references where appropriate. Reuse the project's design system and respect asset licenses.
- Keep labels and messages short and useful. Avoid filler copy, generic AI-style descriptions, redundant headings, excessive gradients, and decorative clutter.
- Provide a theme picker with light, dark, and system modes plus selectable accent colors. Persist the preference locally and apply it consistently using shared design tokens or CSS variables.
- Preserve readable contrast in every theme, including charts, forms, tables, dialogs, and validation states. Avoid a theme flash during startup where practical.
- Make layouts responsive for desktop, tablet, and mobile. Use accessible labels, semantic controls, visible focus, keyboard navigation, and properly managed dialog focus.
- Reuse consistent form, table, dialog, loading, empty, success, and error patterns. Confirm destructive actions.

## Practical Reliability
- Keep server data in the existing query/cache layer and local UI state close to its feature. Do not add global state for everything.
- Cancel or ignore stale requests during navigation and search. Debounce frequent searches when useful.
- Use explicit request timeouts and bounded retries only for suitable transient failures. Never blindly retry writes or sensitive operations.
- Prevent duplicate submissions. Use the backend's idempotency mechanism where provided.
- Display backend validation next to the relevant fields and a useful general error when needed. Handle concurrency conflicts without silently overwriting data.
- Provide useful route-level error handling. Do not show raw stack traces or sensitive diagnostic details to users.
- Propagate or capture backend correlation IDs for troubleshooting without exposing secrets or unnecessary personal data.

## Verification and Definition of Done
- Run the project's relevant type checks, lint, tests, and production build. Report checks that could not run and why.
- Use existing test tools. Add focused regression coverage for changed critical behavior rather than tests that merely repeat the implementation.
- Verify login, session restoration, concurrent token refresh, refresh failure, logout, forbidden access, and permission changes when those areas change.
- Verify downloads for successful CSV/binary responses, Unicode filenames/content, authentication expiry, and blob-wrapped API errors when download code changes.
- Check affected screens in light and dark themes, at mobile and desktop sizes, and with keyboard navigation.
- For each changed feature, verify the API integration, validation, permission behavior, audit visibility where applicable, and loading/error/empty states together.
- Keep a small number of meaningful integration or end-to-end checks for critical journeys. Do not introduce a new framework just to satisfy this file.
- Summarize what changed, what was verified, and any backend dependencies or remaining gaps. Documentation alone does not mean a feature is implemented.
