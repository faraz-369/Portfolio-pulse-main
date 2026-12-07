# Evidence report

An index of what was actually run and changed on 2026-12-07, and where the proof
lives. If a claim is not tied to a command in this file or in
`docs/BASELINE_VERIFICATION.md`, treat it as unverified.

## 1. Commands executed

| # | Command | Result |
|---|---|---|
| 1 | `python -m pip install -r backend/requirements.txt` (into `.venv`) | success |
| 2 | `ruff check .` (baseline) | 35 errors — FAIL |
| 3 | `pytest backend/tests -q` (baseline) | 54 passed, 5 skipped |
| 4 | `alembic upgrade head` on SQLite | fails at `0003` (PostgreSQL-only chain) |
| 5 | `alembic upgrade head` on PostgreSQL 16 | reached `0005` |
| 6 | `pytest backend/tests/test_regressions.py -q` (new tests, pre-fix) | multiple failures reproducing defects |
| 7 | `pytest backend/tests -q` (after fixes, SQLite) | 78 passed, 5 skipped |
| 8 | `pytest backend/tests/test_postgres_integration.py -q` with `PORTFOLIOPULSE_TEST_DATABASE_URL` | 5 passed |
| 9 | `pytest backend/tests -q --cov=app --cov-report=term-missing` with the PG variable | 83 passed, 89% coverage |
| 10 | `alembic upgrade head` on empty DB `portfolio_fresh` | reached `0006_identity_indexes` |
| 11 | `alembic check` after upgrade | `No new upgrade operations detected.` |
| 12 | `pg_indexes` on `portfolio_fresh` | `uq_user_email_lower`, `ix_report_submissions_org_status` present |
| 13 | `ruff check .` (final) | `All checks passed!` |
| 14 | `docker compose build` | backend and frontend built |
| 15 | `docker compose up -d` | db healthy; backend and frontend up |
| 16 | `curl /health`, `/ready`, `/docs`, `:8501` | 200, 200, 200, 200 |
| 17 | `python -m scripts.seed_demo_data` ×2 | success both times (idempotent) |
| 18 | Live API smoke (16 assertions) | 16/16 passed |

The live smoke script was deleted after the run; its assertions are reproduced
in `docs/BASELINE_VERIFICATION.md` §5.

## 2. Files created

| File | Why |
|---|---|
| `backend/app/analytics.py` | Extracted KPI arithmetic from `main.py` so it is testable without HTTP |
| `backend/alembic/versions/0006_identity_indexes.py` | Global `lower(email)` uniqueness + analytics index; idempotent |
| `backend/tests/test_regressions.py` | One test per defect found; 24 tests |
| `docs/REPOSITORY_MAP.md` | Where everything is |
| `docs/BASELINE_VERIFICATION.md` | Command-by-command evidence |
| `docs/SECURITY_REVIEW.md` | Threat model, controls, findings |
| `docs/DECISION_RECORDS.md` | ADRs 001–009 |
| `docs/ISSUE_REGISTER.md` | 15 issues with evidence and status |
| `docs/DEPLOYMENT_GUIDE.md` | Local + production-shaped deployment |
| `docs/DEMO_GUIDE.md` | 10-minute demo script |
| `docs/INTERVIEW_GUIDE.md` | How to discuss the work |
| `docs/INTERVIEW_CHALLENGE_SET.md` | 25+ hard questions with answers |
| `docs/LEARNING_AND_MASTERY_PLAN.md` | 8-week plan |
| `docs/PRODUCT_SCOPE_AND_LIMITATIONS.md` | What exists and what does not |
| `docs/EVIDENCE_REPORT.md` | This file |

## 3. Files modified (functional)

| File | Change |
|---|---|
| `backend/app/main.py` | Routes delegate to services; global `IntegrityError`→409 and `OperationalError`→503 handlers; `create_company` returns 201; `_visible_submission_clause`; removed dead `func_max_version`; 503 on DB failure during auth |
| `backend/app/processing.py` | Template-driven column order; numeric range checks; empty/encoding rules; replay authorisation; `IntegrityError` race recovery; single commit |
| `backend/app/lifecycle.py` | `_ensure_not_own_work` blocks self-review; decision deliberately unblocked |
| `backend/app/security.py` | Case-insensitive `find_user_by_email`; 503 vs 401 distinction; corrupt-hash safety |
| `backend/app/models.py` | `uq_user_email_lower`, `ix_report_submissions_org_status` |
| `backend/app/schemas.py` | Company identifier normalisation and validation; input length bounds |
| `backend/scripts/seed_demo_data.py` | Rewritten into idempotent seed functions |
| `backend/alembic/versions/0004_reporting_lifecycle.py` | One over-long SQL line wrapped (no behaviour change) |
| `backend/tests/test_api.py`, `test_processing.py`, `test_demo_accounts.py` | Updated for 201, multi-actor workflow, global email uniqueness |
| `frontend/app.py` | Extracted `trend_frame`; wrapped long lines; removed mojibake separators |
| `.github/workflows/ci.yml` | PostgreSQL service so integration tests run; fresh-migration job |

## 4. Files modified by `ruff --fix`

35 lint findings were auto-fixed across the backend and tests: import sorting
(`I001`) and `datetime.UTC` (`UP017`). These are mechanical and behaviour-neutral;
the suite was re-run after the fix (command 7).

## 5. Documents corrected

| Document | Correction |
|---|---|
| `README.md` | Test count 34 → 78/5 (83 with PG); Ruff "passed" → actually was failing, now passes; secret "≥32 chars" → 64 hex |
| `docs/RELEASE_VERIFICATION.md` | Stale 2026-11-10 table replaced with a measured 2026-12-07 table and a pointer to the baseline report |
| `docs/security.md` | Secret rule corrected; new controls documented |

## 6. What is proven vs. asserted

| Claim | Status |
|---|---|
| Lint passes | **Proven** — command 13 |
| 78 tests pass on SQLite; 83 with PostgreSQL | **Proven** — commands 7, 9 |
| 89% line coverage | **Proven** — command 9 |
| Fresh PostgreSQL migrates to head; no drift | **Proven** — commands 10, 11 |
| Docker images build and the stack runs | **Proven** — commands 14–17 |
| Approved-only analytics, self-review blocked, tenant scoping | **Proven** — command 18 + integration tests |
| CI workflow itself passes on GitHub | **Not proven** — no hosted run observed |
| Safe under concurrent load | **Not proven** — one mocked race only |
| Production-ready / secure | **Not claimed** — see `PRODUCT_SCOPE_AND_LIMITATIONS.md` |
| Migration chain upgrades an old release | **Not proven** — known limitation, ADR-004 |
| Real users / business impact | **None** — synthetic data only |

## 7. Reproduce the whole thing

```powershell
cd portfoliopulse-main
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt

.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m pytest backend\tests -q

docker run -d --name pp-test-db -e POSTGRES_USER=portfolio `
  -e POSTGRES_PASSWORD=portfolio -e POSTGRES_DB=portfoliopulse_test `
  -p 55432:5432 postgres:16
$env:PORTFOLIOPULSE_TEST_DATABASE_URL="postgresql+psycopg://portfolio:portfolio@localhost:55432/portfoliopulse_test"
.\.venv\Scripts\python.exe -m pytest backend\tests -q

Copy-Item .env.example .env
docker compose build
docker compose up -d
docker compose exec -e ENABLE_DEMO_SEEDING=true backend python -m scripts.seed_demo_data
```

No step in §7 touches a real database: the integration database name must end in
`_test`, and Compose uses a named volume.
