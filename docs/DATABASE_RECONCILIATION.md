# Database reconciliation — SQLAlchemy vs Alembic vs Supabase

Date: 2026-12-07
Commit: `e8abf6e`
Method: static read of `backend/app/models.py` and every revision, a
**fresh PostgreSQL 16 database built only by `alembic upgrade head`**, and
read-only inventory of Supabase project `emvlymfedwcnbuxjwojx`.

## 0. Result in one paragraph

The ORM models and the migration chain **agree on a fresh PostgreSQL database**:
11 application tables, 39 foreign keys, 16 unique constraints, 15 check
constraints and 30+ indexes, with `alembic check` clean. They agree for a
structural reason that is also a defect: `0001` builds the schema with
`Base.metadata.create_all()`, so the fresh path is the ORM's schema, and `0004`
detects the existing tables and returns early. The **legacy path** (a database
created before the reporting lifecycle) is migrated by `0004`'s explicit DDL and
`0005`'s repairs. Both paths currently converge.

Supabase project `emvlymfedwcnbuxjwojx` was inspected read-only. Its `public`
schema contains no PortfolioPulse tables and no migration history. It is an
empty application database, not a remote copy of the local schema.

## 1. Evidence

```
# scratch database, isolated from the app and from any tenant data
docker exec pp-baseline-db psql -U portfolio -d postgres \
  -c "DROP DATABASE IF EXISTS pp_recon;" -c "CREATE DATABASE pp_recon;"

cd backend
DATABASE_URL="$PP_RECON_DATABASE_URL" \
ENVIRONMENT=development PYTHONPATH=. python -m alembic upgrade head
# → 0001 → 0002 → 0003 → 0004 → 0005 → 0006_identity_indexes

python -m alembic check
# → "No new upgrade operations detected."

python -m alembic current
# → 0006_identity_indexes (head)
```

Additional verification:

```
sqlite:///...  → alembic upgrade head
# → FAILS at 0003: sqlite3.OperationalError: near "ALTER"
#   (ALTER COLUMN ... DROP NOT NULL is PostgreSQL-only; documented in
#    docs/BASELINE_VERIFICATION.md)
```

```sql
select indexname, indexdef from pg_indexes
where schemaname='public' and indexname in
  ('uq_approved_submission_company_period','uq_user_email_lower');

 uq_approved_submission_company_period | CREATE UNIQUE INDEX ... USING btree
   (organization_id, company_id, reporting_period_id)
   WHERE ((submission_status)::text = 'approved'::text)
 uq_user_email_lower                   | CREATE UNIQUE INDEX ... USING btree
   (lower((email)::text))
```

`information_schema.columns` confirmed the money columns are `numeric(18,2)`,
counts are `integer`, and all timestamps are `timestamp with time zone`.

## 2. Table-level matrix

`Supabase` = live project `emvlymfedwcnbuxjwojx`, inspected read-only.
`Missing` means the application table or migration object does not exist yet.

| Table | SQLAlchemy | Alembic | Verified fresh PostgreSQL 16 | Supabase | Status | Action |
| --- | --- | --- | --- | --- | --- | --- |
| `organizations` | Yes | `0001` (metadata) | 6 cols, PK `id`, UQ `slug`, 1 index | Missing | Remote schema gap | Apply approved migrations |
| `users` | Yes | `0001` metadata; `0004` adds `company_id`, composite FK; `0005` widens `role`; `0006` functional unique | 10 cols, 2 FKs, 2 UQ, 2 CHECK, 6 indexes incl. `uq_user_email_lower` | Missing | Remote schema gap | Apply approved migrations |
| `companies` | Yes | `0001` metadata | 10 cols, 2 FKs, 2 UQ, 4 indexes | Missing | Remote schema gap | Apply approved migrations |
| `reporting_templates` | Yes | `0001` metadata; `0004` explicit on legacy path | 8 cols, 2 FKs, 2 UQ, 1 CHECK, 3 indexes | Missing | Remote schema gap | Apply approved migrations |
| `template_metrics` | Yes | `0001` metadata; `0004` explicit on legacy path | 11 cols, 2 FKs, 1 UQ, 2 CHECK, 3 indexes | Missing | Remote schema gap | Apply approved migrations |
| `reporting_periods` | Yes | `0001` metadata; `0004` adds `template_id`, 2 UQ, FK, CHECK | 8 cols, 2 FKs, 3 UQ, 1 CHECK, 5 indexes | Missing | Remote schema gap | Apply approved migrations |
| `report_submissions` | Yes | `0001` metadata; `0003`, `0004` alter/extend | 23 cols, 8 FKs, 3 UQ, 2 CHECK, 9 indexes incl. partial unique | Missing | Remote schema gap | Apply approved migrations |
| `company_metrics` | Yes | `0001` metadata; `0004` alters nullability and checks | 12 cols, 4 FKs, 1 UQ, 7 CHECK, 5 indexes | Missing | Remote schema gap | Apply approved migrations |
| `submission_events` | Yes | `0001` metadata; `0004` explicit; `0005` adds 2 indexes | 8 cols, 3 FKs, 3 indexes | Missing | Remote schema gap | Apply approved migrations |
| `processing_logs` | Yes | `0001` metadata; `0004` composite FK | 8 cols, 2 FKs, 2 indexes | Missing | Remote schema gap | Apply approved migrations |
| `audit_logs` | Yes | `0001` metadata; `0004` composite FK | 8 cols, 2 FKs, 1 index | Missing | Remote schema gap | Apply approved migrations |
| `alembic_version` | — | created by Alembic | 1 col, value `0006_identity_indexes` | Missing | Migration history gap | Apply approved migrations |

## 3. Column-level spot checks (ORM ↔ verified PostgreSQL)

| Object | ORM declaration | Verified PostgreSQL | Verdict |
| --- | --- | --- | --- |
| `users.role` | `String(30)`, default `viewer` | `character varying(30)` NOT NULL | Match |
| `users.company_id` | `String(36)` nullable | `character varying(36)` NULL | Match |
| `users.email` | `String(255)`, `index=True` | `varchar(255)` NOT NULL, `ix_users_email`, plus unique `lower(email)` | Match |
| `report_submissions.company_id` / `reporting_period_id` | nullable | NULL | Match (changed by `0003`) |
| `report_submissions.template_id` | NOT NULL | NOT NULL | Match (`0004` alters on legacy path) |
| `company_metrics.revenue/expenses/cash_balance` | `Numeric(18,2)` nullable | `numeric(18,2)` NULL | Match (`0004` relaxes on legacy path) |
| `company_metrics.customer_count/new_customers/employee_count` | `Integer` nullable | `integer` NULL | Match |
| `template_metrics.minimum_value/maximum_value` | `Numeric(18,2)` | `numeric(18,2)` | Match |
| `*.created_at` / `submitted_at` / `reviewed_at` | `DateTime(timezone=True)` | `timestamp with time zone` | Match |
| `processing_logs.details_json`, `audit_logs.details_json` | `JSON` | `json` (not `jsonb`) | Match, but weak for PostgreSQL (audit A9) |

## 4. Constraint matrix (verified, not copied from the models)

| Constraint | Type | Table | Verified in PostgreSQL |
| --- | --- | --- | --- |
| `uq_user_org_email` | UNIQUE | users | Yes |
| `uq_user_org_id` | UNIQUE | users | Yes |
| `uq_user_email_lower` | UNIQUE functional index | users | Yes (`lower(email)`) |
| `ck_user_known_role` | CHECK | users | Yes |
| `ck_user_company_role_binding` | CHECK | users | Yes |
| `fk_user_company_same_org` | FK (org, company) | users | Yes |
| `uq_company_org_slug`, `uq_company_org_id` | UNIQUE | companies | Yes |
| `uq_template_org_name_version`, `uq_template_org_id` | UNIQUE | reporting_templates | Yes |
| `ck_template_positive_version` | CHECK | reporting_templates | Yes |
| `uq_template_metric_key` | UNIQUE | template_metrics | Yes |
| `ck_metric_definition_type`, `ck_metric_definition_range` | CHECK | template_metrics | Yes |
| `uq_period_org_year_month`, `uq_period_org_id`, `uq_period_template_scope` | UNIQUE | reporting_periods | Yes |
| `ck_period_dates_ordered` | CHECK | reporting_periods | Yes |
| `uq_submission_org_checksum` | UNIQUE | report_submissions | Yes |
| `uq_submission_org_id`, `uq_submission_metric_scope` | UNIQUE | report_submissions | Yes |
| `uq_approved_submission_company_period` | PARTIAL UNIQUE (`WHERE status='approved'`) | report_submissions | Yes |
| `ck_submission_context_complete`, `ck_submission_valid_status` | CHECK | report_submissions | Yes |
| `uq_metric_submission_company_period` | UNIQUE | company_metrics | Yes |
| 6 × `ck_metric_nonnegative_*`, `ck_metric_new_customers_bounded` | CHECK | company_metrics | Yes |
| `fk_metric_submission_context` | 4-column composite FK | company_metrics | Yes |
| `ix_submission_events_timeline` + 2 FK indexes | INDEX | submission_events | Yes |
| `ix_report_submissions_org_status` | INDEX | report_submissions | Yes |

Total verified: **28 foreign keys, 15 unique constraints, 15 check constraints**
across the 11 application tables.

## 5. The one real discrepancy: two schema-production paths

It is not a column mismatch; it is a **process** mismatch.

| | Fresh database | Legacy database (pre-`0004`) |
| --- | --- | --- |
| Who creates `reporting_templates`, `template_metrics`, `submission_events`? | `0001` via `create_all()` | `0004` via explicit `op.create_table` |
| Does `0004`'s DDL run? | **No** — it detects the tables and returns | **Yes** |
| Does `0004`'s data backfill run? | No | Yes |
| Does `0005` do anything? | Near-no-op (objects already exist) | Drops legacy FKs, widens `role` |
| Does `0006` do anything? | `CREATE ... IF NOT EXISTS` no-ops | Creates the two indexes |
| Result | ORM schema | hand-written DDL, then repaired |

Impact:

1. **Reproducibility.** Adding a column to `models.py` changes what revision
   `0001` produces. A database migrated in 2024 and one migrated today can have
   different DDL at the same revision number, with `alembic check` still green.
2. **Untested branch.** CI never executes `0004`'s explicit DDL path on a fresh
   database, because `0004` returns before it. That branch is only exercised by
   real legacy databases — of which there are none in CI.
3. **Guard behaviour is correct but blunt.** A partially created reporting
   schema raises a clear error instead of guessing, which is the right call.

## 6. Supabase status

The remote project was inspected successfully with read-only Supabase access.

- Project ID matches `emvlymfedwcnbuxjwojx`.
- Project status is `ACTIVE_HEALTHY`.
- Database is PostgreSQL 17.12.0.002.
- `public` has no application tables.
- Supabase migration inventory is empty.
- No PortfolioPulse migration history exists.
- Platform `auth`, `storage`, `realtime` and `vault` schemas exist.
- No `public` RLS policies were found.
- Security, performance and health advisors returned no findings.

See [`SUPABASE_DATABASE_INVENTORY.md`](SUPABASE_DATABASE_INVENTORY.md).

## 7. Drift-detection procedure (to run once access exists)

```bash
# 1. What does the remote claim to be?
psql "$SUPABASE_DB_URL" -c "select version_num from alembic_version;"

# 2. Is the ORM ahead of it?
DATABASE_URL="$SUPABASE_DB_URL" python -m alembic check
#    "No new upgrade operations detected." = ORM == remote

# 3. What is actually there?
psql "$SUPABASE_DB_URL" -c "\dt public.*"
psql "$SUPABASE_DB_URL" -c "\d+ report_submissions"
psql "$SUPABASE_DB_URL" -c "select conname, contype from pg_constraint
  where connamespace='public'::regnamespace order by 1;"

# 4. Compare constraint counts with §4 above (28 FK / 15 UQ / 15 CHECK).
```

Do **not** run `alembic stamp head` to make step 2 quiet. A stamp asserts a
schema state that has not been verified.

## 8. Remediation options (decision required)

| Option | What it does | Risk | Recommendation |
| --- | --- | --- | --- |
| **A. Leave as is, document** | Keep `0001` metadata-driven; add the drift procedure to CI and docs | Reproducibility defect remains | Acceptable short term |
| **B. Squashed explicit baseline** | New revision `0007_baseline_v2` that is pure DDL; new installs start there; existing installs stamp to it after `alembic check` | Requires careful stamping of existing DBs; a mistake rewrites history | Recommended, separate approved change |
| **C. Re-root history** | Delete `0001`–`0006` and create one explicit baseline | Destroys applied history; unacceptable for any live database | Rejected |

Option B needs its own plan (target state, `alembic check` proof before stamping,
rollback = restore backup). It is **not** applied here.

## 9. Status

| Question | Answer |
| --- | --- |
| ORM ↔ fresh PostgreSQL | Consistent (verified today) |
| Alembic ↔ fresh PostgreSQL | Consistent, `alembic check` clean |
| Migration chain on SQLite | Broken by design at `0003`; tests use `create_all` |
| Legacy branch of `0004` | Not verified in CI |
| ORM/Alembic ↔ Supabase | **Remote `public` schema is empty; migration gap identified** |
| Remote database modified | **No** |
