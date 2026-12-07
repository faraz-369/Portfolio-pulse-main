# Learning and mastery plan

An 8-week plan built around this repository. Each week has a concrete exercise
that changes or verifies code, and a self-check you should be able to answer
without notes. Do the exercises on a branch; keep the main tree green.

The goal is not to memorise the codebase. It is to be able to rebuild the
reasoning behind it.

---

## Week 1 — Read the system, not the files

**Do**

- Draw the request path for `POST /api/v1/reports/upload` from the route to the
  commit, naming each function.
- Run the suite with and without `PORTFOLIOPULSE_TEST_DATABASE_URL` and explain
  the difference in counts.
- Run `ruff check .` and explain every rule group (`E`, `F`, `I`, `UP`).

**Exercise.** Add a `GET /api/v1/companies/{id}/submissions` endpoint that lists
submissions for one company, scoped by tenant, and test it for admin, analyst,
submitter, viewer, and a foreign tenant.

**Self-check.** Where is tenant scoping applied? Name two independent layers.

---

## Week 2 — Relational modelling

**Do**

- Read `app/models.py` top to bottom. For each constraint, write the bug it
  prevents in one sentence.
- Recreate the schema from the model definitions by hand on paper.

**Exercise.** Add a `company_aliases` table so a CSV can use a short name, with a
composite tenant FK to `companies`. Write the migration and a Postgres test
proving a cross-tenant alias is impossible.

**Self-check.** Why is `uq_approved_submission_company_period` partial? What
breaks if you drop the `WHERE` clause?

---

## Week 3 — Validation and error design

**Do**

- List every rule in `parse_and_validate` and the user-facing message.
- Find the uncovered lines from the coverage report and predict what input
  reaches them.

**Exercise.** Write table-driven tests for every rule (one parametrised test per
rule), raising `processing.py` coverage above 90%.

**Self-check.** Why does a `validation_failed` submission still store valid
rows? What stops those rows reaching analytics?

---

## Week 4 — Transactions and concurrency

**Do**

- Trace the transaction boundary in `ingest`.
- Explain why `db.commit()` appears once.

**Exercise.** Write a real concurrency test: two threads, two sessions, the same
checksum, assert exactly one submission and one replay. Use PostgreSQL.

**Self-check.** What does the `except IntegrityError` path do, in order? Why is
the pre-check not the guarantee?

---

## Week 5 — Auth, authorisation, and threat modelling

**Do**

- Build a role × endpoint matrix from the route decorators.
- List every place `organization_id` comes from.

**Exercise.** Implement `token_version` revocation: a column on `users`,
incremented on password change, checked in `get_current_user`, with a test that
an old token is rejected.

**Self-check.** Why does login take the same time for an unknown email? What is
the remaining enumeration channel?

---

## Week 6 — Migrations and release engineering

**Do**

- Run `alembic upgrade head` on an empty PostgreSQL and read every revision.
- Explain why `alembic check` passing is not proof the history is correct.

**Exercise.** Create a `v1` schema dump, rewrite `0001` as explicit DDL on a
branch, and prove an upgrade from `v1` to `head` produces the same schema as a
fresh create (compare `pg_dump --schema-only`).

**Self-check.** What would break today if a customer were on last quarter's
schema?

---

## Week 7 — Testing strategy and CI

**Do**

- Read `.github/workflows/ci.yml`. Explain each step and what it would catch.
- Purposefully break a test and a migration; watch CI-equivalent commands fail.

**Exercise.** Add a job that runs `pip-audit` and one that fails if coverage
drops below 85%. Make both pass.

**Self-check.** What is the difference between a passing test and a meaningful
test? Give an example from this repo.

---

## Week 8 — Communication and defence

**Do**

- Deliver the 2-minute story in `docs/INTERVIEW_GUIDE.md` to a person who does
  not know the project. Note where they interrupt.
- Answer the full `docs/INTERVIEW_CHALLENGE_SET.md` on paper.

**Exercise.** Write a one-page incident-style postmortem for the
"email shadowing" bug: impact, timeline, root cause, fix, prevention. No blame,
no invented users.

**Self-check.** Can you explain, without notes, why separation of duties is
enforced only on review? Can you explain what you would do with one more week,
and why that order?

---

## Reference reading (map to this repo)

| Topic | Read | Then do |
|---|---|---|
| SQLAlchemy 2.0 style | `app/models.py`, `app/analytics.py` | Rewrite one query in 1.4 style and back |
| FastAPI dependencies | `app/main.py`, `app/security.py` | Add a dependency that logs request IDs |
| PostgreSQL partial indexes | `models.py` | Explain the query plan with `EXPLAIN` |
| Alembic | `alembic/versions/*` | Write a reversible `drop_column` revision |
| Pydantic v2 | `app/schemas.py` | Add a validator with a custom message |
| Streamlit | `frontend/app.py` | Add a page that reads an existing endpoint |
| Docker | `Dockerfile`, `docker-compose.yml` | Shrink the backend image with a multi-stage build |

## Habits that make the difference

1. **Reproduce before fixing.** A red test is the contract; a fix without one is
   a guess.
2. **One behaviour per commit.** The regression suite is only useful if a
   failure points at one defect.
3. **Name the trade-off.** "I chose X because Y costs Z" beats "I used X".
4. **Never describe skipped as passed.** The five skipped tests were the most
   honest part of the baseline report.
5. **Delete the scaffolding.** The live smoke script was removed after its
   result was recorded; evidence lives in the doc, not as dead code.
