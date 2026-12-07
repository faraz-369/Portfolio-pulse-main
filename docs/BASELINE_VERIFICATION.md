# Baseline verification

Every result below was produced by running the command shown, on this machine,
against this working tree on 2026-12-07. Statuses are limited to **PASS**,
**FAIL**, **BLOCKED** and **NOT RUN**. A check that was not executed is not
described as passing.

## 1. Environment

| Item | Value |
|---|---|
| OS | Windows (win32) |
| Python (venv) | 3.13.5 |
| CI target Python | 3.12 (`.github/workflows/ci.yml`) |
| Database engine for integration | PostgreSQL 16, container `pp-baseline-db`, host port 55432 |
| Working tree | `portfoliopulse-main` (no `.git`; commit SHA unavailable) |
| Virtual environment | `portfoliopulse-main\.venv` |

Dependency install: `python -m pip install -r backend/requirements.txt` — PASS
(recorded as `deps-ok`).

## 2. Baseline, before any change

These are the numbers the repository shipped with. They are the reason the
first fixes were Lint and identity.

| Check | Command | Result | Status |
|---|---|---|---|
| Lint | `ruff check .` | 35 errors (24 auto-fixable), including `E501`, `I001`, `UP017` | FAIL |
| Unit/API tests | `pytest -q` | 54 passed, 5 skipped (Postgres tests skip without an env var) | PASS |
| Alembic on SQLite | `alembic upgrade head` | fails at `0003` with `sqlite3.OperationalError: near "ALTER"` | FAIL (expected; chain is PostgreSQL-only) |
| Alembic on fresh PostgreSQL | `alembic upgrade head` | reaches `0005_reporting_schema_alignment`; `alembic check` clean | PASS |

Two shipped documents disagreed with this reality:

- `README.md` and `docs/RELEASE_VERIFICATION.md` claimed **34 tests passed and
  Ruff passed**. The actual baseline was 54 passed / 5 skipped and Ruff
  **failed**.
- Both described the production secret as "at least 32 characters".
  `app/core/config.py` requires **exactly 64 hexadecimal characters**.

Both documents have been corrected; see `docs/ISSUE_REGISTER.md` (ISS-001,
ISS-002).

## 3. After the hardening changes

| Check | Command | Actual result | Status |
|---|---|---|---|
| Lint | `ruff check .` | `All checks passed!` | PASS |
| Unit/API suite (SQLite) | `pytest backend/tests -q` | `78 passed, 5 skipped` | PASS |
| Full suite incl. PostgreSQL | `pytest backend/tests -q` with `PORTFOLIOPULSE_TEST_DATABASE_URL` set | `83 passed` (78 + 5 integration) | PASS |
| Coverage | `pytest --cov=app --cov-report=term-missing` | `TOTAL 1071 statements, 117 missed, 89%` | PASS |
| Fresh migration | `alembic upgrade head` on empty DB `portfolio_fresh` | reaches `0006_identity_indexes` | PASS |
| Schema drift | `alembic check` after upgrade | `No new upgrade operations detected.` | PASS |
| New indexes present | `pg_indexes` on `portfolio_fresh` | `uq_user_email_lower`, `ix_report_submissions_org_status` | PASS |
| Docker images | `docker compose build` | see §5 | see §5 |
| Live workflow | see §5 | see §5 | see §5 |

Per-module coverage after the change:

| Module | Cover | Missing lines |
|---|---|---|
| `app/models.py` | 100% | — |
| `app/analytics.py` | 97% | 46, 222 |
| `app/core/config.py` | 95% | 33–36 |
| `app/reporting_templates.py` | 95% | 34 |
| `app/schemas.py` | 94% | 47, 49, 111, 117, 130, 142 |
| `app/main.py` | 88% | 87, 95, 187, 223, 241–245, 260, 280, 298–299, 319, 321, 323, 395–409, 457–468, 490, 531, 574, 582, 595, 837 |
| `app/security.py` | 88% | 53–54, 80, 85–87, 95 |
| `app/lifecycle.py` | 84% | 63, 99, 103, 125, 130, 134, 149 |
| `app/processing.py` | 79% | 103–104, 106, 109–110, 115–116, 132, 146–148, 181, 196, 200, 210, 220, 230, 242, 252, 270–279, 283–292, 310–313, 327–338, 354, 373, 382, 515, 518, 529, 536, 564–576, 586–597, 608–619, 719–724 |
| `app/db/session.py` | 64% | 11–15 |

The uncovered `processing.py` ranges are concentrated in the large
`parse_and_validate` function; they are the next target for table-driven tests
(see `docs/ISSUE_REGISTER.md`, ISS-010).

## 4. Test count reconciliation

| Stage | Passed | Skipped | Notes |
|---|---|---|---|
| Baseline | 54 | 5 | 5 skips = `test_postgres_integration.py` without an env var |
| After fixes, SQLite only | 78 | 5 | 24 new tests: regression suite + lifecycle/analytics additions |
| After fixes, with PostgreSQL | 83 | 0 | all five integration tests execute |

The jump from 54 to 78 is additive test coverage of defects that previously had
no test. No existing test was deleted; several were updated because the
behaviour they asserted was the defect (for example, the workflow helper used
one admin to upload, review and approve, which the separation-of-duties rule
now forbids).

## 5. Container and live workflow

Run against the real Docker stack on 2026-12-07.

| Step | Command | Actual result | Status |
|---|---|---|---|
| Build | `docker compose build` | `backend Built`, `frontend Built` | PASS |
| Startup | `docker compose up -d` | `db` healthy; backend and frontend `Up`; ports 8000/8501 mapped | PASS |
| Liveness | `GET /health` | 200 `{"status":"alive"}` | PASS |
| Readiness | `GET /ready` | 200 `{"status":"ready","database":"connected"}` | PASS |
| API docs | `GET /docs` | 200 | PASS |
| Frontend | `GET http://localhost:8501` | 200 | PASS |
| Seed | `docker compose exec -e ENABLE_DEMO_SEEDING=true backend python -m scripts.seed_demo_data` | success message; second run identical (idempotent) | PASS |
| Demo logins | `POST /api/v1/auth/login` admin/analyst/viewer | 200 + token for each | PASS |
| Bad password | `POST /api/v1/auth/login` wrong password | 401 `Incorrect email or password` | PASS |
| Tenant data | `GET /api/v1/companies` as admin | 200, 10 companies | PASS |
| Valid upload | `POST /api/v1/reports/upload` | 200, `pending_review`, 1 valid row | PASS |
| Invalid upload | same, revenue `-5`, new customers `60 > 42` | 422, rules `below_minimum` and `new_le_total` | PASS |
| Viewer upload | same as viewer | 403 | PASS |
| Self-review | uploader reviews own file | 409 `You cannot review a submission you uploaded` | PASS |
| Review | analyst reviews | 200, `reviewed: true` | PASS |
| Approve | admin decides | 200, `approved` | PASS |
| Analytics | `GET /api/v1/analytics/portfolio/overview` | `total_revenue` = `120000.00` (only the approved file) | PASS |
| Event trail | `GET /reports/{id}/events` | `submitted → processing → pending_review → approved` | PASS |

Aggregate: **16 of 16 live checks passed**. The smoke script was removed after
the run; the exact requests are reproduced in §5's command column and in
`docs/DEMO_GUIDE.md`.

Note: the demo seed created users whose emails are unique installation-wide
(ISS-004 fix); the second seed run did not duplicate them.

## 6. What this does **not** prove

- No hosted CI run was observed; the workflow file is updated but its first run
  happens on push.
- No load, soak, or concurrency test beyond the single mocked race in
  `test_duplicate_upload_race_returns_the_original_submission`.
- No independent security review, penetration test, or dependency audit.
- No multi-node deployment, backup/restore drill, or disaster recovery test.
- No background workers, email, or notifications exist.
