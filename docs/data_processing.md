# Data processing

The ingestion path lives in `backend/app/processing.py`. It is deterministic:
the same bytes and the same database state always produce the same result.

## Pipeline

```
upload bytes
  │
  ├─ size check        len(data) > MAX_UPLOAD_BYTES      → 400
  ├─ extension check   filename must end with .csv        → 400
  ├─ checksum          sha256(data)
  ├─ replay check      same (org, checksum) exists?       → replay result
  ├─ template resolve  explicit id, else the single active template → 400 if none/ambiguous
  ├─ create submission (status: submitted)
  ├─ transition        submitted → processing
  ├─ decode            utf-8-sig                          → rule: encoding
  ├─ header validation identity columns, order, dupes     → rules: columns, …
  ├─ per-row validation                                   → rules: …
  ├─ persist valid rows as company_metrics (unapproved)
  ├─ transition        processing → pending_review | validation_failed
  ├─ write processing_logs + audit_logs
  └─ commit
```

A failure anywhere after `db.add(submission)` rolls the whole transaction back.
There is no partial write.

## CSV shape

```
company_identifier,reporting_year,reporting_month,<metric…>
```

- The first three columns are fixed and must appear in that order.
- Metric columns must follow the selected template's `sort_order`. The default
  template order is `revenue, expenses, customer_count, new_customers,
  employee_count, cash_balance`.
- A column that the template does not define is rejected (`unknown_column`).
- Whitespace around header names is stripped; values are not trimmed beyond
  leading/trailing spaces.

## Validation rules

| Rule | Trigger |
|---|---|
| `encoding` | bytes are not UTF-8 / UTF-8-BOM |
| `empty` | no header at all |
| `empty_rows` | header present, no data rows |
| `columns` | first three columns are not the identity columns |
| `column_order` | metric columns do not follow template order |
| `duplicate_column` | two columns share a name |
| `unknown_column` | a metric column is not in the template |
| `required_columns` | a required metric column is missing |
| `blank_column` | an empty header name |
| `structure` | a row has a different field count from the header |
| `duplicate_row` | the same company/period appears twice in one file |
| `company_exists` | identifier not registered in this organisation |
| `valid_period` | year outside 2000–2100 or month outside 1–12 |
| `period_registered` | no `reporting_periods` row for that year/month |
| `template_period_mismatch` | the period is bound to a different template |
| `required_metric` | a required metric is blank |
| `invalid_type` | not a decimal/integer as the template declares |
| `out_of_range` | outside `NUMERIC(18,2)` or signed 32-bit integer |
| `below_minimum` / `above_maximum` | outside the template's bounds (negative is always rejected) |
| `new_le_total` | `new_customers > customer_count` |
| `company_access` | a company submitter uploaded another company's row |
| `single_company_period` | one file spans more than one company/period |
| `resubmission_context` | a correction changes company or period |

## Idempotency

The checksum is `sha256` of the raw bytes. If a submission with the same
`(organization_id, file_checksum)` exists, the upload is a replay: the existing
submission is returned with `idempotent_replay: true`.

The pre-check is an optimisation. The guarantee is the database: two concurrent
identical uploads can both pass the pre-check, so an `IntegrityError` on insert
is caught, the transaction is rolled back, and the winner is re-read and
returned as a replay. This is ADR-007.

A replay is only returned to a caller allowed to see that submission. A company
submitter cannot use a checksum to probe another company's upload.

## Partial acceptance

Valid rows are persisted under a `validation_failed` submission. They are
**never** visible to analytics, because every analytics query filters on
`submission_status == 'approved'`. This keeps the error report useful without
letting bad files influence a KPI.

## Lifecycle

```
submitted → processing → pending_review → approved
                       ↘ validation_failed  ↘ rejected
approved → superseded
```

Defined in `lifecycle.TRANSITIONS`. Any other transition is a 409.

- **Review** requires `pending_review`, not already reviewed, and a reviewer who
  is not the uploader (separation of duties, ADR-006).
- **Decision** requires `pending_review`, a completed review, and the `admin`
  role. Rejection requires a non-empty reason.
- **Approval** first supersedes any earlier approved submission for the same
  company/period, then approves the new one. The partial unique index guarantees
  a single approved row even under a race.

## Metrics semantics

- Flows accumulate over periods: revenue, expenses, new customers, profit.
- Snapshots describe one instant: customers, employees, cash balance.
- Portfolio totals use each company's latest approved period, so different
  companies may contribute different periods. The response says so via
  `reporting_basis` and `periods_may_differ`.
- A missing value stays `null`; it is never converted to zero.

## Demo seed

`scripts/seed_demo_data.py` is idempotent and refuses to run unless
`ENVIRONMENT=development` and `ENABLE_DEMO_SEEDING=true`. It creates one
organisation, three users (admin/analyst/viewer), ten companies, both years of
monthly periods, and the default template. It does not create submissions or
metrics; those come from an upload.
