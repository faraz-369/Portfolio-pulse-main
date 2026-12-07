# PortfolioPulse Phase 3 - Functional Audit

## Executive summary

The backend implements the core reporting lifecycle, and existing API tests
exercise a synthetic workflow from authentication and company/report setup
through CSV validation, review, approval, and analytics. The documented and
Docker Compose frontend is Streamlit; its source contains controls for that
workflow. However, no browser-driven test was available, so the interactive
login-to-analytics journey is **not verified end to end**.

There is a second, substantial Next.js frontend. CI builds it, but Docker
Compose does not run it. It is not functionally equivalent to Streamlit: its
review and report-detail pages do not provide review/decision actions, it has
no reporting-template/period management page, and report correction is not
linked from the failed-report experience. If Next.js is the intended release
UI, a user cannot complete the approval workflow there.

**Staging recommendation: not ready for an unambiguous user-facing release.**
First select the canonical frontend, close the workflow and pagination gaps in
that frontend, and verify it with an isolated browser-level test. No application
code or database was changed during this audit.

## Scope and safety

- Inspected the API, processing and lifecycle services, analytics, both
  frontends, API client/types, route pages, tests, Docker Compose, README, and
  CI configuration.
- Did not open or print `.env`, connect to Supabase, start Docker Compose, run
  Alembic, seed data, or perform database writes.
- Compose was not started because its backend startup command runs
  `alembic upgrade head` and its database service uses a persistent named
  volume ([docker-compose.yml](../docker-compose.yml)).
- No application fixes were made. The repository already contained unrelated
  uncommitted work; that work was preserved. This report is the only file added
  for this audit.

## Application map

| Layer | Observed implementation | Evidence |
|---|---|---|
| API | FastAPI routes under `/api/v1` for authentication, organization context, companies, reporting templates/versions, periods, CSV reports, lifecycle actions, analytics, and logs. | [backend/app/main.py](../backend/app/main.py) |
| CSV processing | Bounded upload, CSV parsing/validation, persisted validation errors, checksum replay handling, metric persistence, and submission events/logs. | [backend/app/processing.py](../backend/app/processing.py) |
| Lifecycle | `submitted -> processing -> validation_failed` or `pending_review`; only reviewed reports can be approved/rejected. Approval supersedes an earlier approved report for the same company-period. | [backend/app/lifecycle.py](../backend/app/lifecycle.py) |
| Analytics | Only approved submissions contribute. Portfolio summary uses each company's latest approved report; missing values stay null. Flow and snapshot metrics are treated differently. | [backend/app/analytics.py](../backend/app/analytics.py) |
| Primary documented UI | Streamlit, built by Compose and described in the README. It includes company/reporting configuration, upload/correction, review/decision, analytics, logs, and account settings. | [frontend/app.py](../frontend/app.py), [README.md](../README.md), [docker-compose.yml](../docker-compose.yml) |
| Alternate UI | Next.js app with login, dashboard, companies, upload, reports, review queue, analytics, activity, and account settings. It is not included in Compose. | [frontend-next/src/app](../frontend-next/src/app), [frontend-next/package.json](../frontend-next/package.json) |

## Workflow feature matrix

Status distinguishes code/test evidence from actual browser verification.

| User workflow | Backend/API evidence | Streamlit UI | Next.js UI | Audit result |
|---|---|---|---|---|
| Sign in and resolve current user | Login, `/auth/me`, role checks, and invalid-login cases are tested. | Login form stores the token in Streamlit session state and reloads current-user context. | Server action stores an HttpOnly session cookie; authenticated pages resolve the user through the API. | Implemented; browser interaction not tested. |
| Create companies and reporting setup | Company, template/version, and reporting-period APIs exist; period/template history has a test. | Admin controls create/edit/deactivate companies, create submitter accounts, create templates/versions, and open periods. | Company creation exists. No reporting setup route is present; no company edit/deactivation or submitter-creation UI was found. | Complete in Streamlit; incomplete in Next.js. |
| Upload and validate CSV | Tests cover valid, invalid-only, mixed-validity, malformed, oversized, and repeated identical uploads. | Uploads a CSV using the selected period/template and displays validation errors. | Upload form supports a template, progress, structured validation errors, and idempotent-replay feedback. | API-tested; both UIs contain upload flows. |
| Correct failed submission | API test covers corrected resubmission; backend links the new submission to its parent. | Failed submissions can be selected as the correction source. | Upload accepts a `resubmission_of` query parameter, but the report detail/validation experience does not link to that correction flow. | Complete in Streamlit; difficult to discover/use in Next.js. |
| Review and decide | Tests exercise a separate analyst review followed by admin approval/rejection; server rejects invalid lifecycle transitions and self-review. | Pending reports expose review and admin decision controls. | Review page lists pending reports only; report detail has no review or decision controls and explicitly says decisions are made through the API. | API- and Streamlit-supported; blocked in Next.js UI. |
| View analytics | Tests verify approved-only output, latest-report portfolio totals, company summaries, and that rejected submissions are excluded. | Portfolio and company analytics are presented, including approved trends. | Portfolio overview and company comparison are presented; trend charts are identified as future work. | Business rules tested; browser display not tested. |
| Tenant and role boundaries | Tests cover foreign-tenant resource hiding, company-bound submitters, restricted upload, role-limited analytics, and logs. API dependencies enforce roles independently of UI navigation. | Navigation and controls are role-sensitive; APIs remain authoritative. | Navigation and page guards are role-sensitive; APIs remain authoritative. | Strong backend evidence; UI not browser-tested. |
| Account and activity | Password change and audit/processing APIs exist. | Password change, processing history, and admin audit history are exposed. | Password change and activity pages exist; audit data is admin-only. | Implemented; browser interaction not tested. |

### End-to-end conclusion

The **synthetic API workflow** is tested through approval and analytics. The
Streamlit source provides the corresponding user controls. This does not prove
that a human can complete the entire flow in a running browser: there is no
frontend/browser test suite or test script in the Next.js package, and the
audit did not start shared services or use a real database.

The Next.js UI alone cannot complete the same workflow today. A pending report
can be uploaded and viewed, but the UI does not expose review/decision actions;
without approval, it cannot enter analytics. It also lacks the Streamlit
reporting-configuration pages.

## Findings

### F-01 - Release frontend is ambiguous (P1, staging blocker)

**Evidence:** The README documents Streamlit and Compose builds/runs the
`frontend` service. Compose does not include `frontend-next`. CI separately
lint-checks, typechecks, and builds `frontend-next`, so both frontends appear
active in the repository.

**Impact:** A deployment or reviewer choosing Next.js will not get the
documented Streamlit workflow. The two clients have materially different
capabilities. Operators also need to know that bringing up Compose applies
migrations at backend startup.

**Recommendation:** Decide which frontend is the release surface and make the
deployment documentation, CI, and feature acceptance criteria agree. Keep
migration execution as an explicit deployment step rather than an implicit
side effect of starting the application.

### F-02 - Next.js cannot complete review, approval, or correction (P1 if Next.js
is the release UI)

**Evidence:** The Next.js review queue is a read-only list and its own copy
directs decisions to the API. The report detail page has no review/decision
form. The upload page can accept a resubmission parent, but the failed-report
detail does not provide a correction link. Relevant API functions exist in
[frontend-next/src/lib/api/endpoints.ts](../frontend-next/src/lib/api/endpoints.ts)
and the backend exposes the corresponding routes.

**Impact:** Reports remain pending and therefore absent from approved-only
analytics when the Next.js client is used as the sole UI. A user also has no
obvious path from a failed report to its correction.

**Recommendation:** If Next.js is canonical, add the reviewer/admin actions and
a failed-report correction action, preserving the backend's separation-of-duties
and lifecycle checks. If Streamlit remains canonical, explicitly label Next.js
as incomplete/non-release UI until parity is delivered.

### F-03 - Report and company lists are truncated without usable pagination
(P1 for organisations exceeding the limits)

**Evidence:** The API supports report filters, `limit`, `offset`, and
`X-Total-Count`. Streamlit requests `/reports` without pagination (API default
100) and `/companies` without pagination (API default 50). Its overview derives
company and report counts, including pending-review count, from those returned
pages. Next.js reports loads 50 items and renders no pagination controls; its
review queue filters only the newest 200. The companies page has basic
pagination, but does not receive a total count from its API.

**Impact:** Once an organisation exceeds these limits, older submissions are
not reachable from the report register/review queue, and Streamlit dashboard
counts can understate actual totals.

**Recommendation:** Use API pagination and counts consistently in both clients;
prefer server-side status/company/period filters for review and report lists.
Do not silently treat one page as the full organisation inventory.

### F-04 - Hand-written Next.js API types drift from backend response fields
(P2, latent contract defect)

**Evidence:** Backend report detail emits `submitted_by_name` and does not
include `submitted_at`; the TypeScript `SubmissionDetail` instead declares
`uploaded_by_name` and inherits required `submitted_at` from
`SubmissionListItem`. Backend audit/event payloads emit `actor_name`, while
the client type names the audit field `user_name`. The backend portfolio-trends
response includes `customers`, which the declared `PortfolioTrendPoint` omits.
The relevant declarations are in
[frontend-next/src/lib/api/types.ts](../frontend-next/src/lib/api/types.ts);
the response builders are in [backend/app/main.py](../backend/app/main.py) and
[backend/app/analytics.py](../backend/app/analytics.py).

**Impact:** TypeScript compilation passes because these are handwritten
interfaces and no generated/runtime schema validation checks actual JSON.
Current pages do not rely on every mismatched field, so this is not evidence of
a current crash; it is a risk of missing names/metadata or runtime assumptions
as those fields are used.

**Recommendation:** Align the interfaces with the actual response payloads or
generate a client from OpenAPI. Add a focused contract test for report detail,
event/audit actors, and analytics trends.

### F-05 - Next.js analytics can hide per-company API failures (P2)

**Evidence:** The analytics page catches every company-overview error and
returns `null`, then omits that company from the comparison. Report detail also
catches every error fetching a company and substitutes a generic label.

**Impact:** A network/server failure can look like missing or incomplete
financial data instead of an explicit error. The aggregate overview may still
render, giving a misleading impression that all comparison rows loaded.

**Recommendation:** Preserve explicit error state for non-404 failures and
visibly identify partial results. Treat expected not-found separately from
service/unavailability errors.

### F-06 - No browser-level workflow regression test (readiness gap)

**Evidence:** Backend tests use FastAPI's TestClient and synthetic SQLite
fixtures. The Next.js package has lint/build/typecheck scripts but no test
script; no Playwright/Cypress/Vitest/Jest configuration was found. The
PostgreSQL integration fixture is destructive to its configured database
(`drop_all`/`create_all`) and was deliberately not pointed at any database.

**Impact:** API behavior is well covered, but UI routing, forms, session
handling, upload presentation, role navigation, and the browser-to-API
integration remain unverified.

**Recommendation:** After selecting the canonical UI, add a small isolated
browser journey using synthetic data and a dedicated disposable database.
Explicitly guard against production URLs and never run the PostgreSQL fixture
without a disposable database name ending in `_test`.

## API and analytics contract review

- `GET /reports` returns a bare array plus a total-count header; the API accepts
  status, company, period, limit, and offset filters. The Next API helper can
  read `X-Total-Count`, but the reports and review pages do not provide complete
  pagination.
- Upload's `422` response is intentionally submission-shaped: validation can
  fail while the submission and row errors are persisted. Both clients have
  code to present validation details.
- Backend role and tenant checks remain authoritative. UI navigation is not
  treated as an access-control boundary.
- Metric mapping reviewed: the Streamlit company trend table maps
  `period_id`, `revenue`, `expenses`, and `profit` by field name; Next company
  detail maps the same fields and uses year/month for period labels when
  present. No positional metric-order defect was found in those mappings.
- The Next portfolio analytics page currently shows a portfolio summary and a
  company comparison, not a portfolio trend series. This is stated as future
  work in the page, rather than a verified broken calculation.
- The main UX/data risks are missing Next workflow actions, truncated list
  views, response-type drift, and swallowed per-company errors; no incorrect
  arithmetic was demonstrated by the inspected code or tests.

## Verification performed

| Check | Result | Notes |
|---|---|---|
| Backend test suite | PASS - 88 passed, 5 skipped | `PORTFOLIOPULSE_TEST_DATABASE_URL` was explicitly unset. Five PostgreSQL integration tests skipped because the variable was absent. |
| PostgreSQL integration tests | SKIPPED - 5 | The fixture drops and recreates tables and was not configured to use any database. |
| Ruff | PASS | `python -m ruff check backend` |
| Streamlit Python syntax | PASS | `python -m compileall -q frontend` |
| Next.js typecheck | PASS | `npx tsc --noEmit` |
| Next.js lint | PASS | `npm run lint` under `cmd.exe`; direct `npx eslint .` also passed. |
| Next.js production build | PASS | `npm run build` under `cmd.exe`; generated 16 routes. |
| Browser journey | NOT RUN | No existing browser/E2E test harness was found; no services or database were started for this audit. |
| Supabase / Alembic / seeder | NOT RUN | Out of scope and prohibited for this audit. |

The backend test run emitted four non-fatal dependency/dialect warnings,
including SQLite's inability to reflect the PostgreSQL expression index in
Alembic comparison. No test failures occurred.

## Verified facts versus assumptions

**Verified in source or this run**

- Compose and README use Streamlit; Compose does not start Next.js.
- Compose starts the backend with `alembic upgrade head`.
- The synthetic API tests pass and include upload, correction, review/decision,
  approved-only analytics, and tenant-scope assertions.
- The Next.js typecheck, lint, and production build pass.
- The optional PostgreSQL integration tests were skipped without a test URL.
- No migration, seeder, remote connection, or database write was executed here.

**Not verified**

- That either frontend is currently deployed or which one a staging environment
  will serve.
- A real browser completing login, upload, review, correction, and analytics.
- PostgreSQL-specific integration behavior in this audit run.
- Any current Supabase state, credentials, or remote schema.
- Production readiness, real-user behavior, or performance at large tenant
  sizes.

## Recommended remediation order

1. Choose and document the canonical frontend and deployment entry point.
2. Ensure the chosen UI exposes the full report lifecycle, including correction
   and reviewer/admin actions.
3. Implement pagination/filtering and trustworthy counts for companies,
   reports, and review queues.
4. Align API response types and make partial analytics failures visible.
5. Add an isolated browser-level synthetic workflow test, then run PostgreSQL
   integration tests only against a newly provisioned disposable `_test`
   database.
6. Conduct a separate controlled staging/migration readiness review. This audit
   does not authorize or perform any database migration.

## Three interview-ready engineering concepts

1. **Tenant isolation at multiple layers:** organization filters, company-bound
   submitter visibility, role checks, and database tenant-consistency
   constraints complement one another.
2. **Approval-gated financial reporting:** analytics excludes pending/rejected
   data, distinguishes flow metrics from point-in-time snapshots, and reports
   when portfolio companies use different latest periods.
3. **Traceable ingestion:** checksum-based idempotency, row-level validation,
   persisted errors, correction links, lifecycle events, and audit logs preserve
   a defensible history instead of overwriting reports.
