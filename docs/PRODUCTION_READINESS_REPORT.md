# Production Readiness Report

**Last updated:** 2026-12-07
**Overall status:** Phase 1 remains partially diagnosed. Phase 2 registration is implemented and locally verified. The full reporting journey remains unverified; nothing has been deployed.

## Safety boundaries

- Two non-mutating production sign-in attempts used synthetic invalid credentials.
  No successful production sign-in or account creation was performed.
- No production database write, migration, seed, or role/policy change was performed.
- Supabase project metadata, table inventory, migration inventory, and aggregate log counts were read only.
- No credentials, connection strings, or secret values were accessed or recorded.

## Phase 1 — Diagnose the live application

### Repository and deployment configuration

- GitHub `main` was verified at commit `7434d5445caafedce5613a31a3594cbe67ec62bd` (`Configure Vercel multi-service deployment`).
- The committed [`vercel.json`](../vercel.json) routes public traffic to `frontend-next` and configures `backend` as an internal FastAPI service, with a `BACKEND_URL` binding from Next.js to FastAPI.
- The production frontend is reachable at `https://portfolio-pulse-main.vercel.app/login`. The sign-in page loads.
- The production deployment's deployed commit, Vercel project settings, service build status, runtime logs, and configured environment-variable presence are **not verified**. The Vercel dashboard requires authentication unavailable in this session.
- The frontend API helper resolves `BACKEND_URL` at request time and appends `/api/v1`. If the Vercel binding is missing, it raises a user-safe `ApiError`; Vercel logs are needed to establish whether this path occurred.

### Authentication implementation

- At initial inspection, the login page provided sign-in only and FastAPI had no public registration endpoint.
- The selected registration policy is self-service: each registration creates a new organization and its first administrator.
- Local changes now add `POST /api/v1/auth/register`, which validates and normalizes names, normalizes email, hashes the password with the existing Argon2 helper, and creates the organization and admin user in one database transaction. It rejects duplicate email addresses and returns a JWT for immediate sign-in.
- The Next.js app now has a registration page and form, a sign-up link from login, a sign-in link from registration, and a server action that stores the returned JWT in the existing `HttpOnly` session cookie. Passwords require 12–256 characters and confirmation must match.
- Focused backend registration tests pass (3 passed). The full backend suite passes (94 passed, 5 skipped); the skipped tests require `PORTFOLIOPULSE_TEST_DATABASE_URL` and PostgreSQL. Ruff passes on changed backend files.
- Frontend ESLint, `npx tsc --noEmit`, and the Next.js production build pass. ESLint reports two pre-existing unused-parameter warnings in `src/app/(app)/companies/[id]/actions.ts`.
- A Playwright test against the locally built frontend and an isolated temporary SQLite database passes for sign-up, session persistence after refresh, logout, and sign-in.
- An administrator can create a company-bound submitter, but that is not self-service registration or organization onboarding.
- Login uses a case-insensitive email lookup, Argon2 password verification, a signed short-lived JWT, and an `HttpOnly`, `SameSite=Lax` cookie with `Secure` enabled in production. The cookie/token lifetime is one hour. These are source-code findings, not verification of deployed settings or browser behavior.
- Two production UI sign-in attempts used synthetic, invalid addresses at `example.invalid` and a non-real password; no account was created. Both returned “The server couldn't complete that request.” Browser tooling did not capture the upstream HTTP status or FastAPI request, so the specific failing service remains unproven.
- The login client maps a 5xx response without a more specific detail to that message. This is evidence of a server-error path, but it does not distinguish a Next.js function, binding, FastAPI, or database failure.

### Supabase production database evidence

- The Supabase project named `PortfolioPulse` is `ACTIVE_HEALTHY`.
- Read-only inventory of its `public` schema returned **no tables**; its migration inventory returned **no migrations**.
- In the queried 2026-12-07 00:00–16:20 UTC window, Supabase logs contained 47 Auth, 80 PostgreSQL, and 9 PostgREST events. Eighteen PostgreSQL event messages matched “does not exist”; aggregate checks did not match those events to `users`, `organizations`, or `report_submissions`. These events cannot currently be attributed to the PortfolioPulse Vercel backend.
- The backend models use the default `public` schema and login queries the `users` table. **If** Vercel's `DATABASE_URL` points to this Supabase project, the absent schema is sufficient to prevent normal authentication and business operations. Whether Vercel points to this project is not verified.
- No database credentials were inspected. No production data was changed.

### Root-cause assessment

**Confirmed:** self-service registration was absent at the last committed version (`7434d54`) and is now implemented and locally tested in the uncommitted changes. The selected Supabase project has no public application tables and no recorded migrations.

**Not yet proven:** whether the deployed frontend is the latest commit; whether its service binding resolves; whether the FastAPI service is receiving requests; whether its production environment variables are present and valid; whether its `DATABASE_URL` points to the inspected Supabase project; and which specific backend/database error caused the observed sign-in failure.

The Supabase schema state is a strong candidate cause only if the Vercel backend uses this project. A Vercel production URL and correlated Vercel runtime logs are required to establish causality and inspect browser/network behavior.

## Verification run so far

- Vercel configuration JSON and service-routing shape: passed locally.
- Next.js lint and production build: passed locally; lint reported two pre-existing unused-parameter warnings in the existing company actions file.
- API URL helper checks for local configuration, binding URL normalization, and missing Vercel binding: passed locally.
- Backend tests: 94 passed, 5 skipped; the skipped PostgreSQL integration tests were not run because no isolated PostgreSQL test URL was configured. Ruff passed on changed backend files.
- Registration browser journey against the locally built frontend and isolated temporary SQLite: passed (1 test).
- Reporting workflow browser journey: **not passed**. Attempts exposed several stale selectors, which were corrected. In the latest serial run, template creation succeeded, but period creation did not finish: the browser received an HTTP 200 server-action response while the form remained in its “Creating…” state, and no period appeared in the page. An earlier attempt progressed through report correction and reviewer recording but did not expose the administrator approval control. Approval, analytics, activity, and final logout therefore remain unverified.
- Production page load and two non-mutating invalid-credential sign-in attempts: page loaded; both sign-ins returned a server-error message; upstream status not captured.
- Vercel runtime/build logs and deployment settings: unavailable because dashboard authentication is not present.

## Phase 2 — Authentication implementation

- Registration UI, API endpoint, and API reference documentation are implemented locally.
- Backend registration tests and the local browser registration/session/logout journey passed.
- Production behavior remains unverified; the Vercel deployment commit, runtime logs, environment variables, and database target are unavailable for inspection.
- A new account requires the production database schema to exist. The production database inventory remains read-only and unconfirmed as the backend's configured database. No migration has been run.

## Phases 3–6

Not yet completed. The browser test has not verified the full reporting workflow; period creation remains stuck in its pending UI state. Approval, analytics, activity history, and final logout are unverified. PostgreSQL integration tests, production reliability/security audit, production smoke testing, and product polish remain outstanding. Diagnose the period action before publication.

## Blockers and requested inputs

1. Share the Vercel deployment/project page or provide redacted build/runtime log excerpts around the sign-in attempt, including timestamps and request IDs if available. Do not include secret values or personal data.
2. Provide redacted Vercel runtime/build logs and confirm required environment-variable names/presence, especially the internal backend binding and database URL configuration. Never include secret values.
3. Review the proposed production migration and first-admin procedure. Explicit approval is required before any production schema/data write.
