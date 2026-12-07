# Database design

Eleven tables, all tenant-scoped through `organization_id`. The schema is
defined in `backend/app/models.py`; migrations live in `backend/alembic/versions`.

## Tables

| Table | Purpose | Key constraints |
|---|---|---|
| `organizations` | Tenant root | unique `slug` |
| `users` | Accounts | unique `lower(email)` globally; `ck_user_known_role`; `ck_user_company_role_binding` (only `company_submitter` has a `company_id`); `fk_user_company_same_org` |
| `companies` | Portfolio companies | unique `(organization_id, slug)`, unique `(organization_id, id)` (target for composite FKs) |
| `reporting_templates` | Versioned metric definitions | unique `(organization_id, name, version)`; `ck_template_positive_version` |
| `template_metrics` | Ordered metrics per template | unique `(template_id, metric_key)`; `fk_template_creator_same_org` |
| `reporting_periods` | Year/month, bound to one template | unique `(organization_id, year, month)` |
| `report_submissions` | One uploaded file | partial unique `(organization_id, company_id, reporting_period_id)` where `status = 'approved'`; index `(organization_id, submission_status)` |
| `company_metrics` | Parsed metric row | unique `(submission_id, company_id, reporting_period_id)`; composite FKs to company and period |
| `submission_events` | State transitions | one row per transition with actor and reason |
| `processing_logs` | Ingestion diagnostics | scoped to organisation and submission |
| `audit_logs` | Business actions | scoped to organisation |

## The composite tenant foreign keys

`company_metrics` and `report_submissions` carry both `organization_id` and
`company_id`, and reference `companies (organization_id, id)`. The same pattern
binds `reporting_period_id`. This makes a cross-tenant reference impossible at
the database level: even a bug that skips the application's tenant filter cannot
insert a metric pointing at another organisation's company.

The integration tests in `test_postgres_integration.py` prove these constraints
on real PostgreSQL; SQLite does not enforce composite FKs the same way, which is
why those five tests are not part of the default run.

## The approved-uniqueness index

```sql
CREATE UNIQUE INDEX uq_approved_submission_company_period
  ON report_submissions (organization_id, company_id, reporting_period_id)
  WHERE submission_status = 'approved';
```

Two admins approving the same company/period concurrently must not both
succeed. The application supersedes the previous approved submission before
approving the new one, but the partial index is what actually guarantees a
single approved row under concurrency.

## Money and counts

- Monetary columns are `NUMERIC(18, 2)`. Money never touches a float in Python;
  `Decimal` is used end to end, and the API serialises it as a string.
- Counts are signed 32-bit integers. Validation rejects values outside those
  ranges before insert (see `processing.py`).
- A missing value is `NULL`, never `0`. Analytics and the UI distinguish "not
  reported" from "reported as zero".

## Indexes

| Index | Serves |
|---|---|
| `uq_user_email_lower` | Login lookup by email |
| `ix_report_submissions_org_status` | Analytics "approved only" filter |
| `ix_*_organization_id` | Every tenant-scoped list query |
| `ix_company_metrics_report_submission_id` | Metrics for a submission |
| `uq_metric_submission_company_period` | One metric per company/period per submission |

## Migration strategy and its known limit

`0001_initial` calls `Base.metadata.create_all` rather than explicit DDL. A fresh
database therefore has the *current* model schema as soon as `0001` runs, and
later revisions either add nothing or guard themselves. `0004` and `0006` are
written to tolerate objects that already exist.

Consequences:

- Fresh databases always reach `head` (CI proves this on an empty PostgreSQL).
- The chain does **not** faithfully represent the schema of an older release, so
  upgrading a database created before this repository's history is not
  guaranteed.
- `alembic check` compares models to the database; because `0001` already used
  the models, it will report "no drift" even if history is wrong.

Before the first production release, `0001` should be rewritten as explicit
`op.create_table` calls and `0002–0005` made genuinely incremental. See
ADR-004 in `docs/DECISION_RECORDS.md`.

## Safe test data

`test_postgres_integration.py` refuses to run unless the database name ends in
`_test`, and it drops and recreates tables there. Never point
`PORTFOLIOPULSE_TEST_DATABASE_URL` at the application database.
