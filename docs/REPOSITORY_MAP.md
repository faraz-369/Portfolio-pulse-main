# Repository map

This map is written from the working tree on 2026-12-07. Every path below was
read while writing it; nothing here is inferred from file names alone.

## Top level

| Path | What it is | Read it when |
|---|---|---|
| `backend/` | FastAPI service, SQLAlchemy models, Alembic migrations, tests, seed script | Any server-side question |
| `frontend/` | Streamlit client that talks to the API over HTTP | Any UI question |
| `docs/` | Engineering, product and evidence documents | Before trusting any claim |
| `sample_data/` | Example CSV layout (README only in this tree) | Checking upload shape |
| `docker-compose.yml` | Postgres + backend + frontend, dev defaults | Running the stack |
| `Makefile` | Short aliases for the common commands | First run |
| `pyproject.toml` | Ruff (line length 100, rules `E,F,I,UP`) and pytest config | Lint/test behaviour |
| `.github/workflows/ci.yml` | Lint, tests (now with Postgres), fresh-migration gate | CI behaviour |
| `.env.example` | Required environment variables, development values | Local setup |

## Backend (`backend/`)

### Entry point and HTTP layer

| Path | Lines | Responsibility |
|---|---|---|
| `app/main.py` | 781 | FastAPI app, CORS, error handlers, every route, tenant-scoping helpers |
| `app/schemas.py` | 128 | Pydantic request/response models and the company-identifier normaliser |
| `app/security.py` | 81 | Argon2 hashing, JWT issue/verify, `get_current_user`, `require_roles` |
| `app/core/config.py` | 108 | Environment validation, production secret rules, CORS parsing |

`main.py` is deliberately a thin HTTP layer after the refactor: it authenticates,
authorises, scopes to the organisation, and delegates to the service modules
below. It is still the largest file and the first place to look for an endpoint.

### Service modules

| Path | Lines | Responsibility |
|---|---|---|
| `app/analytics.py` | 221 | Read-only KPI arithmetic. Flow vs snapshot semantics, approved-only queries, `None` preservation |
| `app/processing.py` | 670 | CSV parse, validate, persist. Idempotency, transaction boundary, template-driven columns |
| `app/lifecycle.py` | 142 | `TRANSITIONS` state machine, review, decision, supersede-on-approve, separation of duties |
| `app/reporting_templates.py` | 109 | Default template creation, template lookup, metric ordering |
| `app/demo_accounts.py` | 55 | Demo email migration and seed guard helpers |

### Persistence

| Path | Lines | Responsibility |
|---|---|---|
| `app/models.py` | 405 | 11 tables, composite tenant foreign keys, partial unique index, global email index |
| `app/db/base.py` | 3 | `Base` declarative class |
| `app/db/session.py` | 12 | Engine, `SessionLocal`, `get_db` dependency |
| `alembic/env.py` | 35 | Binds Alembic to `settings.database_url` and `Base.metadata` |
| `alembic/versions/0001_initial.py` | 12 | **Metadata-driven baseline**: calls `Base.metadata.create_all` |
| `alembic/versions/0002…0006` | — | Incremental revisions; see `docs/database_design.md` |

### Scripts and tests

| Path | Lines | Responsibility |
|---|---|---|
| `scripts/seed_demo_data.py` | 131 | Idempotent demo tenant; requires development + explicit opt-in |
| `tests/conftest.py` | 147 | In-memory SQLite fixtures, demo admin/analyst/viewer, default template |
| `tests/test_api.py` | 176 | Auth, companies, templates, periods |
| `tests/test_processing.py` | 377 | CSV validation, correction flow, analytics arithmetic |
| `tests/test_reporting_lifecycle.py` | 184 | End-to-end lifecycle and tenant scoping |
| `tests/test_tenant_isolation.py` | 194 | Cross-tenant access denial |
| `tests/test_postgres_integration.py` | 249 | Real Postgres constraints; requires a `*_test` database |
| `tests/test_regressions.py` | 490 | Regression tests for every defect found in the audit |
| `tests/test_config.py` | 108 | Production/development configuration rules |
| `tests/test_demo_accounts.py` | 212 | Demo email migration |
| `tests/test_kpis.py` | 9 | Decimal arithmetic smoke test |

## Frontend (`frontend/`)

| Path | Lines | Responsibility |
|---|---|---|
| `app.py` | 1057 | Login, overview, companies, reporting, submissions, analytics, activity, account pages |
| `api_client.py` | 15 | Thin `requests` wrapper with `APIConnectionError` |
| `Dockerfile` | 7 | Streamlit image |
| `requirements.txt` | 3 | `streamlit`, `requests`, `pandas` |

The frontend holds no business rules. It renders what the API returns, and
`total_*`/`latest_*` fields are consumed verbatim, so an API contract change is
visible in one grep.

## Data model at a glance (11 tables)

```
organizations ─┬─ users (role, company_id, unique lower(email))
               ├─ companies ─┬─ company_metrics ──┐
               │             └─ report_submissions ─┐│
               ├─ reporting_templates ─ template_metrics
               ├─ reporting_periods
               ├─ report_submissions ─ submission_events
               ├─ processing_logs
               └─ audit_logs
```

`company_metrics` and `report_submissions` carry `organization_id` **and**
composite foreign keys to `(organization_id, company_id)` and
`(organization_id, reporting_period_id)`, so a metric cannot reference another
tenant's company or period even if application code is wrong.

## Where the important logic lives

| Question | File |
|---|---|
| "Who can call this endpoint?" | `app/main.py` decorators + `app/security.py::require_roles` |
| "Can this user see this row?" | `app/main.py::_visible_submission_clause`, `_company_for_user` |
| "Is this CSV row valid?" | `app/processing.py::parse_and_validate` |
| "What states may a submission move through?" | `app/lifecycle.py::TRANSITIONS` |
| "Which rows count toward a KPI?" | `app/analytics.py::_approved_metric_statement` |
| "What does production refuse to start with?" | `app/core/config.py::_validate_configuration` |

## Anti-map: things that look important but are not

- `docs/8_MONTH_ENGINEERING_ROADMAP.md`, `docs/PRODUCT_STRATEGY.md`,
  `docs/product-audit/*` are planning documents, not descriptions of shipped
  behaviour. Do not cite them as proof that a feature exists.
- `PROOF_INDEX.md` and `PACKAGE_UPDATE_REPORT.md` are self-assessment artefacts.
  They were not verified during this audit and should be treated as claims.
