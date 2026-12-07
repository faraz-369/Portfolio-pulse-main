# Supabase integration — Phase One repository audit

Date: 2026-12-07
Scope: `portfoliopulse-main/` at commit `e8abf6e` (Checkpoint 2).
This audit changed no code and no database.

This is a historical repository audit. A later read-only Supabase inventory was
performed and is documented in `SUPABASE_DATABASE_INVENTORY.md`; that inventory
does not imply that Vercel uses the inspected project or authorize any writes.

## 0. Executive summary

| Question | Answer |
| --- | --- |
| Can the backend talk to Supabase PostgreSQL today? | Yes, in principle: `DATABASE_URL` is already a configurable SQLAlchemy URL and production refuses non-PostgreSQL URLs and the dev password. No code change is needed to point it at Supabase. |
| Has it ever run against the Supabase project? | **No evidence.** Every test, migration and live check in the repository ran against SQLite or the local Docker `postgres:16` container. |
| Was the remote database inspected? | **No.** No Supabase MCP server is available in this environment (`search` returns zero Supabase tools) and no credentials were supplied. Phase Two is blocked; see §9. |
| Is the `create_all()` migration risk still present? | **Yes.** `alembic/versions/0001_initial.py` still calls `Base.metadata.create_all()`. Its blast radius is described in §5.3 and `docs/DATABASE_RECONCILIATION.md`. |
| Is the schema safe to apply to a fresh Supabase database? | Probably, but this has not been proven. The fresh-DB path through `0001`–`0006` is exercised only against SQLite and a local Postgres container. |

## 1. Existing architecture

```
Streamlit (frontend/)  ──HTTP──►  FastAPI (backend/app/main.py)
                                        │
                                        ├─ app/security.py      Argon2 + HS256 JWT, role checks
                                        ├─ app/processing.py    CSV parse/validate/ingest
                                        ├─ app/lifecycle.py     review + approve/reject state machine
                                        ├─ app/analytics.py     approved-only aggregates
                                        ├─ app/reporting_templates.py
                                        ├─ app/schemas.py       Pydantic v2 I/O contracts
                                        └─ app/db/session.py    sync SQLAlchemy engine + SessionLocal
                                              │
                                              ▼
                                   PostgreSQL 16 (Docker) or SQLite
```

A Next.js BFF frontend (`frontend-next/`) was added in Stage 3 and calls the same
API server-side. It holds a `pp_session` httpOnly cookie; it never touches the
database.

Stack (from `backend/requirements.txt`):

- FastAPI 0.115.12, Uvicorn 0.34.0
- Pydantic 2.10.6, pydantic-settings 2.8.1
- SQLAlchemy 2.0.38 (sync, `DeclarativeBase`), Alembic 1.15.1
- psycopg 3.2.6 (`postgresql+psycopg`)
- PyJWT 2.10.1, pwdlib[argon2] 0.2.1
- pandas 2.2.3 (CSV), pytest 8.3.5, ruff 0.11.0

## 2. Existing database architecture

Eleven tables, all in the default schema, all declared in
`backend/app/models.py` and created through SQLAlchemy metadata:

| Table | Purpose | Primary key |
| --- | --- | --- |
| `organizations` | Tenant root | `id` (string UUID) |
| `users` | Accounts, role, optional company binding | `id` |
| `companies` | Portfolio members per tenant | `id` |
| `reporting_templates` | Versioned metric schema | `id` |
| `template_metrics` | Metric definitions inside a template | `id` |
| `reporting_periods` | Registered reporting month | `id` |
| `report_submissions` | One uploaded CSV and its lifecycle | `id` |
| `company_metrics` | One validated row of approved/pending data | `id` |
| `submission_events` | Immutable state transitions | `id` |
| `processing_logs` | Pipeline diagnostics | `id` |
| `audit_logs` | Human actions | `id` |

Entity relationships (all tenant-scoped through composite foreign keys, see §4):

```
organizations 1─n users
organizations 1─n companies
organizations 1─n reporting_templates 1─n template_metrics
organizations 1─n reporting_periods ─n─1 reporting_templates
companies 1─n report_submissions ─n─1 reporting_periods
report_submissions 1─n company_metrics
companies 1─n company_metrics ─n─1 reporting_periods
report_submissions 1─n submission_events
report_submissions 1─n processing_logs
users 1─n audit_logs
users 1─n report_submissions (submitted_by / reviewed_by / decided_by)
report_submissions 1─n report_submissions (resubmission_of_id)
users 1─n users.company_id (company_submitter only)
```

## 3. Current database connection mechanism

`backend/app/core/config.py`

- `Settings` (pydantic-settings) reads `.env`.
- `development`: empty `DATABASE_URL` silently becomes `sqlite:///./portfolio.db`;
  CORS defaults to `http://localhost:8501`; demo password defaults.
- `production`: requires a 64-hex `SECRET_KEY`; requires `DATABASE_URL`;
  rejects non-`postgresql*` drivers; rejects the dev password `portfolio`;
  forbids `DEMO_PASSWORD` and `ENABLE_DEMO_SEEDING`; requires explicit HTTPS
  `CORS_ORIGINS`.

`backend/app/db/session.py`

```python
engine = create_engine(settings.database_url, pool_pre_ping=True, connect_args=...)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
```

- Synchronous engine, default SQLAlchemy pool (`QueuePool`, 5 connections + 10
  overflow for Postgres).
- `pool_pre_ping=True` protects against stale connections — relevant for a
  managed Postgres that drops idle sessions.
- No `pool_recycle`, no `connect_timeout`, no `statement_timeout`.
- No SSL parameters are configured; the URL must carry them.
- One session per request via the `get_db()` dependency (`try/finally: close`).

`backend/alembic/env.py` reads the same `Settings`, so migrations and the app can
never target different URLs unless the environment differs.

## 4. Existing integrity model

The design pushes tenant integrity into PostgreSQL rather than relying on
`WHERE organization_id = ...` discipline alone:

- **Composite tenant keys.** `users(organization_id, id)`,
  `companies(organization_id, id)`, `reporting_periods(organization_id, id)`,
  `report_submissions(organization_id, id)`, plus
  `reporting_periods(organization_id, id, template_id)` and
  `report_submissions(organization_id, id, company_id, reporting_period_id)`.
- **Composite foreign keys** referencing those keys, so a submission cannot
  reference another tenant's company, period, template, user or parent
  submission. A cross-tenant insert fails at the database, not in the API.
- **Check constraints:** known roles; role/company binding
  (`company_submitter` ⇔ `company_id IS NOT NULL`); submission status enum;
  submission company/period pairing; non-negative money and counts;
  `new_customers <= customer_count`; template version ≥ 1; metric range ordering;
  period dates ordered.
- **Partial unique index** `uq_approved_submission_company_period` on
  `(organization_id, company_id, reporting_period_id) WHERE submission_status =
  'approved'` — one approved report per company per period, enforced by the
  database.
- **Idempotency:** `uq_submission_org_checksum` on `(organization_id,
  file_checksum)`.
- **Global identity:** `uq_user_email_lower` — a functional unique index on
  `lower(email)` (the per-tenant `uq_user_org_email` remains but is redundant).
- **Indexes for read paths:** `ix_report_submissions_org_status`,
  `ix_submission_events_timeline`, plus per-FK indexes.

## 5. Migration history

| Revision | Down revision | What it actually does |
| --- | --- | --- |
| `0001_initial` | — | `Base.metadata.create_all()` / `drop_all()` |
| `0002_demo_email_example_domain` | 0001 | Data fix for demo e-mail domain |
| `0003_failed_context_nullable` | 0002 | Alters failed-submission context nullability |
| `0004_reporting_lifecycle` | 0003 | Templates, template metrics, submission events, reviewer/decider columns, composite FKs, checks, partial index, legacy data backfill |
| `0005_reporting_schema_alignment` | 0004 | Drops legacy single-column FKs, widens `users.role` to 30, adds event indexes |
| `0006_identity_indexes` | 0005 | Global `lower(email)` uniqueness + analytics index, idempotent |

### 5.1 The metadata-driven baseline (still present)

`0001_initial.upgrade()` is:

```python
def upgrade():
    Base.metadata.create_all(bind=op.get_bind())
```

Consequences, verified by reading the source:

1. **Revision 0001 is not immutable.** It emits whatever the *current* models
   define. Adding a column to `models.py` silently changes what a fresh
   `alembic upgrade head` creates at revision 0001 — before any later revision
   runs. On a fresh database the schema is therefore produced by the ORM, not by
   the DDL history.
2. **Later migrations are written to survive that.** `0004` inspects the schema
   and returns early when `reporting_templates` already exists:

   ```python
   existing_tables = set(sa.inspect(connection).get_table_names())
   if "reporting_templates" in existing_tables:
       ...raise if partial...; return
   ```

   So on a **fresh** database, all of `0004`'s `create_table`,
   `create_unique_constraint`, `create_foreign_key`, `create_check_constraint`,
   `create_index` and data backfill are skipped — `0001` already produced them
   from metadata. On a **legacy** database (created before the reporting
   lifecycle existed), `0004` does the real work.
3. **Two schema-production paths must converge.** `alembic check` verifies that
   the final metadata matches the database, so both paths converge today. They
   are not guaranteed to converge after a future model change, because only one
   path runs on a fresh database and only the other on an old one.
4. **`0005` and `0006` are written defensively** — `0005` inspects for legacy FK
   names and column length before altering, `0006` uses `CREATE ... IF NOT
   EXISTS`. Both are safe on either path.

This is a real defect, already recorded as ADR-004 with the decision **not** to
rewrite applied history. Fixing it properly means a new baseline revision, which
is a separate approved change (see §10).

### 5.2 Verified behaviour (re-run for this audit, 2026-12-07)

- **SQLite:** `alembic upgrade head` **fails** at `0003` with
  `sqlite3.OperationalError: near "ALTER"` — `0003` emits
  `ALTER COLUMN ... DROP NOT NULL`, which SQLite does not support. This is
  already recorded as expected in `docs/BASELINE_VERIFICATION.md`; the migration
  chain is PostgreSQL-only, and the application uses `create_all()` for SQLite
  tests.
- **PostgreSQL 16 (Docker, scratch database `pp_recon`):** `alembic upgrade head`
  reaches `0006_identity_indexes`; `alembic check` reports
  "No new upgrade operations detected." 11 application tables plus
  `alembic_version` were created.
- Confirmed in the live database: `uq_approved_submission_company_period` is a
  real partial index
  (`... WHERE submission_status = 'approved'`) and `uq_user_email_lower` indexes
  `lower(email)`.
- No downgrade is available for `0004` (raises `RuntimeError` by design) and
  `0001`'s downgrade is `drop_all()`.

### 5.3 Impact on Supabase specifically

The Supabase database is currently unverified. Three scenarios matter:

| Scenario | Behaviour |
| --- | --- |
| Empty Supabase database, `alembic upgrade head` | `0001` creates the full current schema; `0004` no-ops; `0005`/`0006` apply idempotently. Expected to work, **not yet proven on Supabase**. |
| Supabase `public` schema already contains objects (e.g. created in the dashboard) | `create_all()` will not alter existing tables; any drift surfaces only via `alembic check`. Risk of a half-matching schema. |
| Supabase database created by the SQL editor from an exported dump | Migration history table missing; `alembic upgrade head` would try `0001` again and collide. Requires `alembic stamp`, which must not be used to hide errors. |

## 6. Testing strategy

| Layer | Database | Evidence |
| --- | --- | --- |
| Unit/API tests | In-memory SQLite (`sqlite://`, `StaticPool`), `Base.metadata.create_all` | `backend/tests/conftest.py` |
| PostgreSQL integration | `PORTFOLIOPULSE_TEST_DATABASE_URL`, refuses names not ending `_test`, `drop_all` + `create_all` | `backend/tests/test_postgres_integration.py` |
| Migration | Fresh PostgreSQL 16 service container: `alembic upgrade head`, `alembic check` | `.github/workflows/ci.yml` `migrations` job |
| Live API | Docker Compose stack, 16 checks | `docs/BASELINE_VERIFICATION.md` |
| Frontend | Next build + live HTTP checks | `docs/PHASE2_STAGE3_FRONTEND_FOUNDATION.md` |

SQLite is not treated as proof of PostgreSQL behaviour: the Postgres suite exists
and is run in CI. However **no test targets Supabase**, and the Postgres suite uses
`create_all`, not migrations — so it does not verify the migration path.

## 7. Security model (database-relevant)

- Passwords: Argon2 via `pwdlib`; plaintext never stored.
- Tokens: HS256 JWT, 60 minutes, `sub`/`role`/`org`/`company`/`exp`.
- Authorisation: FastAPI dependencies (`get_current_user`, `require_roles`);
  company submitters are additionally constrained to their own company, and
  "not yours" returns 404 to avoid existence leaks.
- Tenant isolation: every query filters on `user.organization_id`; composite FKs
  make cross-tenant references impossible.
- `production` settings validation rejects weak secrets, dev passwords, demo
  seeding and non-HTTPS CORS.
- No database credential is ever sent to a browser: Streamlit and Next.js only
  receive an API token (Next BFF keeps it in an httpOnly cookie).
- **No Row Level Security is enabled.** The backend connects as a single
  privileged role, so RLS would not constrain it. See
  `docs/DATABASE_SECURITY_REVIEW.md` for the analysis (to be written after the
  remote role is inspected; see §9).

## 8. Existing problems found in this audit

| # | Severity | Problem | Evidence |
| --- | --- | --- | --- |
| A1 | High | `0001` is metadata-driven; schema history is not reproducible | `alembic/versions/0001_initial.py:14` |
| A2 | Medium | `0004` silently no-ops on fresh databases, so CI never executes its DDL path | `0004_reporting_lifecycle.py:200-213` |
| A3 | Medium | PostgreSQL tests use `create_all`, so they prove models, not migrations | `tests/test_postgres_integration.py:32-34` |
| A4 | Medium | No `connect_timeout`/`statement_timeout`/`pool_recycle`; a hung managed-Postgres connection blocks a worker | `app/db/session.py:6` |
| A5 | Medium | TLS is not enforced in code; it depends on the operator writing `sslmode=require` in `DATABASE_URL` | `app/db/session.py`, `.env.example` |
| A6 | Low | `uq_user_org_email` is redundant once `lower(email)` is globally unique | `models.py:50,85` |
| A7 | Low | No index supports `ORDER BY submitted_at DESC`; newest-first listing sorts after an org index scan | `models.py:295-311` |
| A8 | Low | No constraint ties `decision_reason` to a `rejected` decision | `models.py:256-265` |
| A9 | Info | `JSON` (not `JSONB`) is used for `details_json`; fine on SQLite, weaker on PostgreSQL (no indexing/GIN) | `models.py:431,451` |

## 9. Phase Two blocker — Supabase discovery could not be executed

What I attempted:

1. `search` for Supabase tools in the Code Mode catalogue → **zero results**.
   The only MCP server configured in this environment is Firecrawl.
2. DNS for the project: `emvlymfedwcnbuxjwojx.supabase.co` →
   `172.64.149.246`, `104.18.38.10` (Cloudflare front door, project exists).
3. DNS for the direct database host
   `db.emvlymfedwcnbuxjwojx.supabase.co` → **AAAA only**
   (`2406:da14:18fe:3101:0:e78:49b3:180a`), no A record. Direct Postgres access is
   IPv6-only, so any IPv4-only runner must use the Supavisor pooler.
4. `GET https://emvlymfedwcnbuxjwojx.supabase.co/rest/v1/` → `401` (project is
   live; PostgREST requires a key).

What is missing to finish Phase Two, and how to provide it safely:

- **Preferred:** enable the Supabase MCP server in this environment (read-only,
  project `emvlymfedwcnbuxjwojx`). Then I can list schemas, tables, columns,
  constraints, indexes, extensions, advisors and `alembic_version` directly.
- **Alternative:** a read-only Postgres role, e.g.

  ```sql
  create role pp_inspector login password '<generated>' ;
  grant connect on database postgres to pp_inspector;
  grant usage on schema public to pp_inspector;
  grant select on all tables in schema public to pp_inspector;
  alter default privileges in schema public grant select on tables to pp_inspector;
  ```

  and its **pooler** connection string (host
  `aws-0-<region>.pooler.supabase.com`, port `6543` or `5432`, user
  `pp_inspector.<project-ref>`), given to me only as an environment variable.
  Do **not** send the `postgres` owner password or the service-role key.

Without one of those, any table list I produced would be invented, which the
brief explicitly forbids.

## 10. Recommended changes (proposal only — nothing applied)

Ordered, smallest-correct-first. Items 1–3 are required for a trustworthy
Supabase integration; 4–6 are quality improvements.

1. **Add a PostgreSQL connection profile for managed hosts**
   (`app/db/session.py`): `pool_pre_ping` (already), `pool_recycle=1800`,
   `connect_timeout=10`, `options="-c statement_timeout=30000"` for the app
   engine, and refuse `sslmode=disable` when `ENVIRONMENT=production` by
   validating the URL in `Settings`. No behaviour change on SQLite.
2. **Prove migrations against PostgreSQL in CI** (new job): run
   `alembic upgrade head` then `alembic check`, and assert the resulting
   constraint/index set, against a Postgres service container. This closes A3.
   Optionally also run the API test suite once with
   `DATABASE_URL=postgresql+psycopg://...` so SQLite-only assumptions surface.
3. **Add a migration-path test for the legacy branch of `0004`** using a frozen
   schema snapshot, or explicitly document that the legacy branch is unverified.
   Cheapest honest option: document it and test it once against a restored
   pre-0004 dump (requires a dump, which does not exist today).
4. **Replace the metadata baseline with an explicit squashed baseline**
   (new revision `0007_squash_baseline` or a re-rooted history) so migration
   output stops depending on the ORM. This is ADR-004 territory and needs an
   explicit decision plus a plan for already-applied databases. **Not doing it
   without approval.**
5. **Switch `details_json` to `JSONB` on PostgreSQL** with a `JSONVariant`
   type decorator. Reversible; enables GIN indexes later.
6. **Add partial index / constraint refinements:** `decision_reason` required
   when `submission_status = 'rejected'`; index on
   `(organization_id, submitted_at DESC)` for the Reports list.

## 11. What the Supabase integration will and will not change

- **Will change:** environment configuration and connection hardening, CI
  coverage of the Postgres migration path, documentation, and verification.
- **Will not change:** the API surface, the authentication system, the lifecycle
  state machine, the analytics rules, or the schema design. Supabase is managed
  PostgreSQL, not Supabase Auth; no second identity system is introduced.
- **Will not enable RLS** for the application connection, because the backend
  uses one privileged role; RLS would be documentation theatre unless a separate
  low-privilege role were introduced. That trade-off is written up in the
  security review, not hand-waved.

## 12. Evidence needed before Phase Five can be called complete

1. Remote schema inventory (Phase Two) or an explicit statement that the remote
   database is empty.
2. Approval of the migration plan (Phase Eight).
3. A Supabase connection string supplied via environment variable.
4. A real workflow executed against Supabase and the resulting rows read back
   (Phase Nine).
5. Test output captured verbatim in `docs/DATABASE_TEST_REPORT.md`.
