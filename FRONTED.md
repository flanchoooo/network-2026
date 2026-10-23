# React Frontend Implementation Steps

Goal: Build a simple React UI that follows the existing application's workflows and connects to the completed backend.

Backend location: `/Users/flavian/Desktop/Apps/network-2026`.

Note: That folder could not be read because of macOS permissions. The features below come from this project's Laravel routes. Confirm them against the completed backend before implementation.

## Stage 1: Confirm the backend endpoints

- List the endpoints, required fields, responses, and validation errors for each feature.
- Confirm how login, logout, sessions, and user permissions work.
- Check which endpoints return JSON. Existing routes in this project mostly serve Laravel pages, so confirm equivalent API endpoints are available.

## Stage 2: Set up React

- Set up React with Vite and add page routing.
- Use Tailwind CSS for simple, consistent styling.
- Configure the backend URL through an environment variable.
- Create folders for `pages`, `components`, `services`, and `layouts`.

## Stage 3: Build login and the main layout

- Create login, registration, and logout flows.
- Show an awaiting-activation message for newly registered users.
- Build a sidebar, header, and dashboard layout that works on mobile and desktop.
- Show pages and actions according to the user's role, branch, and enabled features. Keep backend permission checks in place.

## Stage 4: Build the main transaction screens

- **Send money:** sender and receiver details → amount and currency → backend fee/rate preview → confirmation → summary and PDF.
- **Cash-out:** enter required details → preview → confirm → transaction details.
- **Teller:** dashboard → transaction details → payout → receipt and PDF.
- Use backend calculations and validation for fees, exchange rates, totals, and payout eligibility.

## Stage 5: Build expense screens

- Allow tellers to create, edit, submit, and cancel expense requests.
- Allow authorized users to approve, reject, or return requests.
- Support receipt uploads, acquittals, and final approval according to the backend workflow.
- Clearly show each request's current status.

## Stage 6: Build administration and reports

- Add user management, activation, suspension, and feature permissions.
- Add branch, currency, exchange-rate, and fee management.
- Add transaction reversal preview and confirmation for authorized users.
- Add transaction, RBZ, teller summary, revenue, and expense reports.
- Match filters, pagination, and downloads to what the backend supports.

## Stage 7: Connect and polish each screen

- Keep backend requests in shared service files.
- Add loading indicators, empty states, validation messages, and success/error feedback.
- Prevent repeated submissions while a request is processing.
- Handle expired sessions and denied access clearly.

## Stage 8: Test and release

- Check each workflow using the real backend and each supported user role.
- Verify transaction totals, payout results, expense approvals, and PDF downloads.
- Check mobile layouts and failed-request handling.
- Build the frontend and deploy it with the correct backend URL and authentication configuration.

Suggested order: Login → Layout → Send money → Cash-out and payouts → Expenses → Administration → Reports → Final testing.
