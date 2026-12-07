# Interview guide

How to talk about PortfolioPulse without overclaiming. Every statement below is
backed by a file or a command; keep it that way in the room.

## 30-second version

"PortfolioPulse is a multi-tenant reporting platform. Companies upload monthly
CSV files, the backend validates every row deterministically, analysts review,
admins approve, and only approved figures reach analytics. It's FastAPI,
PostgreSQL, SQLAlchemy 2, Alembic, Streamlit. I audited it, found and fixed a
set of real defects — account shadowing across tenants, a login-by-email
uniqueness bug, a 500 on duplicate uploads, a missing separation of duties — and
wrote regression tests for each. The suite is 83 tests, 89% coverage, and Ruff
is clean."

## 2-minute version

1. **Problem.** A team collecting monthly numbers by email has no validation,
   no audit trail, and no single approved source of truth.
2. **Model.** Tenant → companies → monthly periods → submissions → metrics.
   Metrics reference company and period through composite tenant foreign keys,
   so a cross-tenant row is impossible at the database level.
3. **Ingestion.** CSV → sha256 idempotency → template-driven header/row
   validation → persist valid rows as unapproved → state machine.
4. **Lifecycle.** `submitted → processing → pending_review → approved/rejected`;
   approval supersedes the previous approved submission; a partial unique index
   guarantees one approved row per company/period.
5. **Analytics.** Approved-only. Flows accumulate, snapshots don't; missing
   values stay `null`.
6. **What I changed.** Fixed 15 issues, added ~24 tests, added a Postgres CI job
   and a fresh-migration gate.

## The defects, told as stories

Interviewers care more about how you found a bug than that you fixed it. Use
this shape: symptom → investigation → root cause → fix → test → trade-off.

### 1. "Two tenants could own the same email"

- **Symptom.** Reading the login query: `WHERE lower(email) = :email` with no
  tenant. Reading the schema: unique only on `(organization_id, email)`.
- **Root cause.** Login treats email as a global identifier; the schema treated
  it as tenant-local.
- **Fix.** Case-insensitive unique index on `lower(email)`, normalise stored
  addresses, and a migration that refuses to run if duplicates already exist
  rather than silently deleting an account.
- **Test.** Inserting a duplicate from a second organisation raises
  `IntegrityError`.
- **Trade-off.** Email becomes a global identity; an operator upgrading must
  merge accounts. I chose an explicit failure over a guessed merge.

### 2. "An admin could approve their own upload"

- **Symptom.** A regression test asserting self-review is rejected failed.
- **Fix attempt #1.** Block the uploader from reviewing **and** deciding.
- **What happened.** Five existing workflow tests deadlocked: only `admin` can
  decide, so a single-admin org could never approve anything.
- **Fix #2.** Block the uploader from **reviewing** only. Decision stays with
  admin.
- **Lesson I tell.** "A control that makes the product unusable isn't a
  control." This is why I kept the test that documents the deliberate
  asymmetry.

### 3. "A duplicate upload returned 500"

- **Root cause.** Check-then-insert race; the pre-check was treated as the
  guarantee.
- **Fix.** Keep the pre-check as an optimisation; catch `IntegrityError`, roll
  back, re-read the winner, return it as a replay.
- **Test.** Monkeypatch the pre-check to fail so the insert really collides.
- **Principle.** Optimistic concurrency with the database as the arbiter.

### 4. "Case-variant company names crashed the API"

- `CASE-1` then `case-1` → `IntegrityError` → 500. Fix: normalise identifiers
  in the schema, plus a global `IntegrityError` → 409 handler for races the
  check misses.

### 5. "The migration chain looks fine but isn't"

- **Symptom.** `alembic check` says no drift, but `0001` is
  `Base.metadata.create_all`.
- **Consequence.** Editing a model changes what a *fresh* database gets, and the
  history can't upgrade an older release.
- **Decision.** I did **not** rewrite five revisions blind. I added a CI job
  that upgrades an empty database to `head` and runs `alembic check`, and
  documented the constraint. Rewriting the baseline is a pre-production task.
- **Why this is a strong answer.** It shows judgement about risk, not just
  willingness to refactor.

## Architecture questions

**Why a monolith?** One deployable, one transaction boundary, no distributed
consistency. The service modules (`processing`, `lifecycle`, `analytics`) are
importable and testable without HTTP, so extraction later is a move, not a
rewrite.

**Why is `main.py` still large?** It's the authorisation surface and the route
table. Keeping it thin in logic but complete in routes makes the security review
one file. Companies/templates could move to services next.

**Where does authorisation happen?** Role check at the route via
`require_roles`, tenant scope in every query via `organization_id` from the
token, and a second line of defence in the database through composite foreign
keys.

**How do you know analytics never include unapproved data?** One predicate,
`ReportSubmission.submission_status == 'approved'`, lives in a single SQL
builder in `analytics.py`. Every read path uses it. A test uploads, rejects, and
asserts the portfolio total is `null`.

**Why `Decimal` and string serialisation?** Financial arithmetic must not use
binary floats. `Decimal` in Python, `NUMERIC(18,2)` in PostgreSQL, string on the
wire; the frontend converts only for charting.

## Trade-offs you should be ready to defend

| Choice | Cost | Why |
|---|---|---|
| Synchronous ingestion | A slow upload holds a worker | Bounded 2 MiB files; no queue infrastructure |
| SQLite default tests | Postgres constraints not covered | Fast, isolated; separate Postgres suite covers them |
| Hand-written authz | Easy to forget on a new route | Explicit and greppable; a repository layer is the next step |
| Partial acceptance | Unapproved metric rows stored | Error report stays useful; analytics filter them out |
| No token revocation | Stolen token valid until expiry | Short expiry; revocation is the next security task |

## What to say when you don't know

"I haven't measured that. What I can show is the command and the result for X."
Then give the file and the test name. Never invent a metric, a user count, or a
production incident.

## Numbers to memorise

- 11 tables; 4 roles.
- 83 tests passing with PostgreSQL (78 on SQLite alone, 5 skipped).
- 89% line coverage; `processing.py` 79%.
- Ruff: clean.
- 15 issues found, 11 fixed, 4 open/documented.

## Red flags to avoid

- Calling it "production-ready".
- Saying "AI-powered" — there is no ML, deliberately.
- Claiming real users, revenue, or scale.
- Saying "all tests pass" without the skip caveat.
