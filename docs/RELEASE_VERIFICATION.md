# Release verification protocol

This document defines the evidence required before describing PortfolioPulse as a verified release. A command listed here is a required check, not evidence that it has already passed.

## 1. Reproducible environment

From the repository root:

```bash
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# macOS/Linux: source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r backend/requirements.txt
```

Record the Python version, operating system, dependency installation output, and commit SHA.

## 2. Static checks and automated tests

```bash
ruff check backend
python -m compileall -q backend/app backend/tests
cd backend
python -m pytest -q --disable-warnings --maxfail=1
python -m pytest --cov=app --cov-report=term-missing
```

Evidence to retain: full command, exit code, date, commit SHA, test count, failure output (if any), and coverage output. Never report a test as passing if it was skipped, blocked, or not run.

## 3. Database and migration checks

With PostgreSQL available and `DATABASE_URL` configured:

```bash
cd backend
alembic upgrade head
alembic current
alembic check
```

Run the API against the migrated database and verify `/health` and `/ready` separately. `/health` is process liveness; `/ready` verifies database connectivity.

## 4. Container checks

From repository root:

```bash
docker compose config
docker compose build --no-cache
docker compose up -d
docker compose ps
docker compose logs --no-color
```

Verify API readiness and frontend-to-API connectivity. Save logs and redact credentials before sharing evidence.

## 5. Required manual acceptance scenarios

- Unauthenticated API requests are rejected.
- A viewer cannot perform admin writes or upload reports.
- Company submitters can access only their bound company and their own unassociated failed uploads.
- An organisation cannot retrieve another organisation's companies, submissions, metrics, or logs.
- Identical file retries are idempotent and do not expose another company's submission.
- CSV validation reports invalid values, malformed rows, extra columns, duplicate rows, and unknown company identifiers.
- Corrected submissions link to prior submissions without overwriting them.
- Review is required before admin approval/rejection; invalid transitions are rejected.
- Only approved metrics contribute to company and portfolio analytics; superseded/rejected data is excluded.
- Template versions remain bound to historical reporting periods.
- February ends on February 28 in a common year and February 29 in a leap year; 30- and 31-day months are also correct.
- Trend results are chronological even when records are inserted out of order.
- Audit and processing logs are scoped to the authenticated organisation and submission transitions are traceable.
- Password change requires the current password and a new password meeting the minimum length.

## 6. Release evidence record

The 2026-11-10 record that previously lived here was **stale and inaccurate**:
it claimed 34 tests with no skips and a passing Ruff run, while the code in this
workspace produced 54 passing tests, 5 skipped, and 35 Ruff errors. It has been
replaced by a command-by-command record in
[`BASELINE_VERIFICATION.md`](BASELINE_VERIFICATION.md), which is the only
place where "verified" is asserted for this workspace.

Current status (2026-12-07, local Windows, Python 3.12 venv, PostgreSQL 16
container):

| Check | Command | Result |
|---|---|---|
| Lint | `ruff check .` | PASS — no findings |
| Unit/API suite | `pytest -q` (SQLite) | PASS — 78 passed, 5 skipped |
| PostgreSQL integration | `pytest -q tests/test_postgres_integration.py` with `PORTFOLIOPULSE_TEST_DATABASE_URL` | PASS — 5 passed |
| Fresh migration | `alembic upgrade head` on empty PostgreSQL | PASS — reaches `0006_identity_indexes` |
| Schema drift | `alembic check` after upgrade | PASS — no new upgrade operations |
| Docker / live workflow | see `BASELINE_VERIFICATION.md` | recorded there |

Do not describe this project as release-ready on the strength of this table
alone; it establishes only that the recorded commands passed in this workspace
on that date.

## 7. Definition of release-ready

A release is eligible to be called *verified for the tested environment* only after all applicable automated checks, migration checks, container checks, and manual acceptance scenarios pass on a recorded commit. This does not by itself establish production readiness, security certification, external adoption, or customer impact.
