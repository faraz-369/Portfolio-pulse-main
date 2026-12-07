# API reference

Base path: `/api/v1`. Interactive schema at `/docs` when the service is running.
All authenticated routes expect `Authorization: Bearer <jwt>`.

Money is serialised as a decimal string (`"100.00"`), counts as integers, and a
missing value as `null`.

## Roles

| Role | Can |
|---|---|
| `admin` | Everything below, plus decide submissions |
| `analyst` | Upload, review, read analytics and processing logs |
| `company_submitter` | Upload for their own company, read their own submissions and company analytics |
| `viewer` | Read-only |

## Health

| Method | Path | Auth | Returns |
|---|---|---|---|
| GET | `/health` | none | `{"status": "alive"}` — process only, no database |
| GET | `/ready` | none | `{"status": "ready", "database": "connected"}` or 503 |

## Authentication

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/v1/auth/register` | none | Body `{organization_name, full_name, email, password}`. 201 creates a new organization and its first `admin` atomically and returns an access token; password must be 12–256 characters; duplicate email → 409 |
| POST | `/api/v1/auth/login` | none | Body `{email, password}`. 200 with `access_token`; 401 on bad credentials (same message for unknown user, wrong password, disabled user) |
| GET | `/api/v1/auth/me` | any | Current user |
| POST | `/api/v1/auth/change-password` | any | Requires `current_password`; 400 if wrong |
| GET | `/api/v1/organizations/me` | any | `{id, name, slug}` |

Login is case-insensitive on email. Email is unique across the whole
installation, not per tenant.

Public registration creates a separate organization for each new account.
The registering user is the administrator of that organization and is signed
in immediately by the web application. Registration does not create companies,
reporting templates, periods, or submissions.

## Companies

| Method | Path | Role | Notes |
|---|---|---|---|
| GET | `/api/v1/companies` | any | Filters: `search`, `industry`, `status` (default `active`), `limit`, `offset`. Company submitters see only their company. `X-Total-Count` reports the scoped match count |
| POST | `/api/v1/companies` | admin | 201. Identifier is normalised to upper case; duplicate → 409 |
| GET | `/api/v1/companies/{id}` | any | 404 for another tenant, and for a submitter's other companies |
| PATCH | `/api/v1/companies/{id}` | admin | Duplicate identifier → 409 |
| POST | `/api/v1/companies/{id}/submitters` | admin | 201. Creates a `company_submitter`. Duplicate email → 409 |
| DELETE | `/api/v1/companies/{id}` | admin | Soft-deletes (`status = inactive`) |

## Reporting configuration

| Method | Path | Role | Notes |
|---|---|---|---|
| POST | `/api/v1/reporting-templates` | admin | 201. `metrics[]` with `metric_key`, `sort_order`, `is_required`, `minimum_value`, `maximum_value` |
| GET | `/api/v1/reporting-templates` | any | All versions, active and inactive |
| POST | `/api/v1/reporting-templates/{id}/versions` | admin | 201. Deactivates previous versions; existing periods keep their `template_id` |
| POST | `/api/v1/reporting-periods` | admin | 200. `{year, month, template_id?}`. If `template_id` is omitted exactly one template must be active |
| GET | `/api/v1/reporting-periods` | any | Newest first |

## Submissions

| Method | Path | Role | Notes |
|---|---|---|---|
| POST | `/api/v1/reports/upload` | admin, analyst, company_submitter | multipart `file` (.csv, ≤ `MAX_UPLOAD_BYTES`), `company_id`, `reporting_period_id`, `template_id`, and optional `resubmission_of_id`. The server verifies that selected IDs belong to the caller's organisation, that the period uses the selected template, and that CSV rows match the chosen company and period. 200 accepted; **422** `validation_failed` with `errors[]`; 400 for bad extension/size/template/context. Byte-identical re-upload returns the original with `idempotent_replay: true` |
| GET | `/api/v1/reports` | any | Scoped filters: `status`, `company_id`, `reporting_period_id`, `limit` (1–200), `offset`. Newest first; `X-Total-Count` reports the scoped match count |
| GET | `/api/v1/reports/{id}/errors` | any | Stored validation errors |
| GET | `/api/v1/reports/{id}/metrics` | any | Accepted metric rows stored for the submission |
| GET | `/api/v1/reports/{id}/logs` | any | Processing log for the submission |
| GET | `/api/v1/reports/{id}/events` | any | State-transition history |
| GET | `/api/v1/reports/{id}` | any | Scoped detail, including submitter/reviewer/decider names and submission time; 404 if not visible |
| POST | `/api/v1/reports/{id}/review` | admin, analyst | 409 if not `pending_review`, already reviewed, or the caller uploaded it |
| POST | `/api/v1/reports/{id}/decision` | admin | `{decision: "approved" \| "rejected", reason?}`. 409 unless `pending_review` **and** reviewed. Rejection requires a reason (422). Approval supersedes any prior approved submission for that company/period |

### Upload response (200)

```json
{
  "submission_id": "uuid",
  "status": "pending_review",
  "idempotent_replay": false,
  "total_rows": 1,
  "valid_rows": 1,
  "invalid_rows": 0,
  "duplicate_rows": 0,
  "errors": []
}
```

### Validation error shape (422)

```json
{
  "submission_id": "uuid",
  "status": "validation_failed",
  "errors": [
    {"row": 2, "column": "revenue", "value": "-5", "rule": "below_minimum",
     "message": "Must be at least 0"}
  ]
}
```

Rules: `columns`, `column_order`, `duplicate_column`, `unknown_column`,
`required_columns`, `blank_column`, `empty`, `empty_rows`, `encoding`,
`structure`, `duplicate_row`, `company_exists`, `valid_period`,
`period_registered`, `template_period_mismatch`, `required_metric`,
`invalid_type`, `out_of_range`, `below_minimum`, `above_maximum`,
`new_le_total`, `company_access`, `single_company_period`,
`resubmission_context`, `selected_company_mismatch`,
`selected_period_mismatch`.

The `company_id`, `reporting_period_id`, and `template_id` form fields are
server-validated. The selected company and period are not trusted as client
metadata: each parsed CSV row is checked against them before metrics can be
stored as valid.

## Analytics

| Method | Path | Role | Notes |
|---|---|---|---|
| GET | `/api/v1/analytics/portfolio/overview` | admin, analyst, viewer | 403 for `company_submitter`. Latest approved report per company; includes `reporting_basis`, `periods_may_differ`, `latest_reporting_periods`, `metric_coverage` |
| GET | `/api/v1/analytics/companies/{id}/overview` | any | Flows totalled across approved periods, snapshots taken from the latest; `latest_reporting_period` |
| GET | `/api/v1/analytics/companies/{id}/trends` | any | Chronological by year then month |
| GET | `/api/v1/analytics/portfolio/trends` | admin, analyst, viewer | Approved flow and snapshot metrics aggregated by exact reporting period; 403 for `company_submitter` |

Only `submission_status == 'approved'` rows contribute. Rejected, superseded,
pending and validation-failed submissions are invisible to these endpoints.

## Operational history

| Method | Path | Role | Notes |
|---|---|---|---|
| GET | `/api/v1/audit-logs` | admin | `limit` 1–200 and `offset`; newest first, `X-Total-Count` reports scoped total |
| GET | `/api/v1/processing-logs` | admin, analyst | `limit` 1–200 and `offset`; includes `submission_id` and `X-Total-Count` |

## Status codes used

| Code | Meaning here |
|---|---|
| 200 | Success |
| 201 | Resource created |
| 400 | Bad upload (extension, size, missing template or unavailable context) |
| 401 | Missing, invalid, or expired token; bad credentials |
| 403 | Authenticated but the role is not allowed |
| 404 | Not found **or** not visible to this tenant |
| 409 | State conflict, duplicate identifier, duplicate account, unforeseen integrity error |
| 422 | Request validation, or CSV validation failure |
| 503 | Database unavailable |
