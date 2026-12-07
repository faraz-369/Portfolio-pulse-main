# Phase 2 - Stage 4: Backend API Contracts

Status: complete and verified locally.

## Delivered contracts

### G1 - Report list filtering and context

`GET /api/v1/reports` now accepts:

- `status`
- `company_id`
- `reporting_period_id`
- `limit`
- `offset`

List items now include:

- `company_id`
- `reporting_period_id`
- `template_id`
- `total_rows`
- `valid_rows`
- `invalid_rows`
- `duplicate_rows`
- `error_summary`
- `submitted_by`
- `submitted_by_name`
- `submitted_at`

The route returns `X-Total-Count` for the filtered result set.

### G2 - Submitted metric preview

`GET /api/v1/reports/{submission_id}/metrics` returns parsed metric rows for a
submission. Access remains tenant-scoped and uses the existing submission
visibility rule.

Money values are returned as decimal strings. `null` means that the metric was
not reported.

### G3 - Portfolio trend

`GET /api/v1/analytics/portfolio/trends` groups approved metric rows by
reporting year and month. Each item contains period, company coverage,
revenue, expenses, profit, new customers and the customer snapshot sum.

Company submitters receive HTTP 403; staff and viewers receive tenant-scoped
approved-only data.

### G4 - Pagination totals

`X-Total-Count` is now returned by:

- `GET /api/v1/reports`
- `GET /api/v1/audit-logs`
- `GET /api/v1/processing-logs`

Audit and processing logs also accept `offset`.

### G5 - User and actor names

`GET /api/v1/users` is available only to organisation admins.

Submission detail now includes submitted, reviewed and decided actor IDs and
names. Report events include `actor_name`, and audit logs include `actor_name`.

### G6 - Total companies

`GET /api/v1/analytics/portfolio/overview` now includes `total_companies` and
retains the separate `active_companies` value.

### G12 - Company trend period labels

`GET /api/v1/analytics/companies/{company_id}/trends` now includes `year` and
`month` on every trend item.

## Verification

Executed in the repository `.venv`:

- Targeted lifecycle/API tests: 13 passed.
- Complete backend suite: 78 passed, 5 skipped.
- Ruff: all checks passed.
- Frontend ESLint: passed.
- Frontend TypeScript: passed.
- Next.js production build: passed, with routes correctly dynamic because they
  read the session cookie.

## Remaining work

Stage 5 can now use stable report filtering and pagination. Supabase discovery,
remote reconciliation, migration application and live remote persistence remain
blocked until read-only remote access is provided.
