# Engineering decisions (ADRs)

Short records of decisions that shape the codebase, including the ones made
during the 2026-12-07 audit. Each entry states the context, the decision, the
alternatives considered, and the consequence.

The pre-existing decision log is `docs/engineering_decisions.md`; it lists the
stack choices (FastAPI, PostgreSQL, Decimal, partial acceptance, RBAC). This
file records decisions that were not previously written down.

---

## ADR-001 — Keep the modular monolith

**Context.** The codebase has one FastAPI app, one database, one Streamlit
client. The brief was to harden, not to rewrite.

**Decision.** Keep the single deployable backend. Introduce service modules
(`analytics.py`, `processing.py`, `lifecycle.py`) instead of a premature
microservice split.

**Alternatives.** Split ingestion into a worker service — rejected: no evidence
of a latency or scale problem, and it would make the transaction boundary
harder to reason about for no benefit.

**Consequence.** Routes stay thin; business logic is importable and unit-testable
without HTTP. If ingestion ever needs to be asynchronous, `processing.ingest`
already has a single entry point to move behind a queue.

---

## ADR-002 — Approved-only analytics with flow/snapshot semantics

**Context.** Two company summaries existed: portfolio (latest approved report
per company) and company (totals across periods). Mixing them produced numbers
labelled the same way but meaning different things.

**Decision.** Keep both, but name the semantics explicitly in
`app/analytics.py`:

- Flow metrics (revenue, expenses, new customers, profit) accumulate over the
  reviewed periods.
- Snapshot metrics (customer count, employees, cash balance) are point-in-time
  and are never summed.
- The portfolio view uses each company's latest approved period and reports
  `reporting_basis` and `periods_may_differ` so a client cannot silently compare
  mismatched periods.
- A missing value stays `None`; it is never coerced to `0`.

**Alternatives.** Force every company onto the same period — rejected: it would
hide companies that have not reported yet and change the product.

**Consequence.** KPIs are testable without FastAPI. `None` preservation is
asserted by `test_rejected_submission_never_appears_in_analytics` and the
portfolio aggregation tests.

---

## ADR-003 — Deterministic validation only

**Context.** The brief prohibits an LLM or heuristic for validation, metrics,
authorisation, tenant isolation, lifecycle, and idempotency.

**Decision.** All of those are pure code paths with explicit rules and stable
error codes (`required_metric`, `out_of_range`, `below_minimum`,
`new_le_total`, `duplicate_row`, …). No model is called anywhere in the request
path.

**Consequence.** Every rejection is reproducible and testable. The cost is that
rules must be maintained by hand; a rule change is a code change and a test
change.

---

## ADR-004 — Do not rewrite the Alembic history; gate it in CI

**Context.** `0001_initial` calls `Base.metadata.create_all`. That means the
"initial" migration creates the *current* schema, and editing a model
retroactively changes what a fresh database gets. `0004_reporting_lifecycle`
detects that `reporting_templates` already exists and returns early, skipping
its own DDL. The chain therefore cannot faithfully upgrade a database created
by an older release, and `alembic check` passing is weaker evidence than it
looks.

**Options.**

1. Rewrite `0001` as explicit `op.create_table(...)` DDL for all 11 tables and
   make `0002–0005` genuine incremental steps. Correct, but a multi-hundred-line
   change that cannot be validated against a real production database from here.
2. Leave it and document it.
3. Leave the history alone, but add a CI job that upgrades an **empty**
   PostgreSQL database to `head` and runs `alembic check`, so a revision that
   cannot be applied from scratch fails the build.

**Decision.** Option 3 now, option 1 before the first production release. The
new `0006_identity_indexes` revision is written with `IF NOT EXISTS` so it is
correct whether the objects were created by `0001` (fresh database) or by the
migration (existing database) — a direct consequence of this constraint.

**Consequence.** Fresh databases are guaranteed to be creatable. Databases from
older releases are *not* guaranteed; that remains a known limitation and is
recorded in `docs/PRODUCT_SCOPE_AND_LIMITATIONS.md`.

---

## ADR-005 — Global email uniqueness

**Context.** `POST /auth/login` looks a user up by email with no tenant input,
but the database only enforced `(organization_id, email)`. Two tenants could
register `admin@example.com`; login then returned an arbitrary row.

**Decision.** Add a case-insensitive unique index over `lower(email)` for the
whole table, normalise stored addresses to lower case in migration `0006`, and
fail the migration if case-insensitive duplicates already exist rather than
guessing which account to keep.

**Alternatives.** Add a tenant selector to login — rejected: it leaks tenant
names and changes the UX. Make login take `(org, email)` — rejected: the same
password-reset and support problems remain.

**Consequence.** Email is a global identity. An operator upgrading a database
with duplicates must merge or rename accounts first; the migration says so and
names the conflicting addresses.

---

## ADR-006 — Separation of duties: review-side only

**Context.** The original workflow let the admin who uploaded a submission also
review it. That is a segregation-of-duties failure: the person who checks the
figures is the person who entered them.

**Options.**

1. Forbid uploader from reviewing **and** deciding.
2. Forbid uploader from reviewing only.
3. Add an explicit "reviewer" role.

**Decision.** Option 2. Only `admin` can decide; if the uploader were also
barred from deciding, an organisation with a single admin could never approve
anything — a functional deadlock, not a control. Blocking the uploader from
*reviewing* prevents self-certification while keeping the workflow operable.
This was found by implementing option 1 first and watching five existing
workflow tests deadlock.

**Consequence.** `mark_reviewed` calls `_ensure_not_own_work`; `approve_submission`
does not. A lone admin may approve a submission they uploaded, provided a
different user reviewed it.

---

## ADR-007 — Idempotency is decided by the database, not the check

**Context.** The upload path checked for an existing checksum and then inserted.
Two concurrent identical uploads could both pass the check and race to insert,
producing a 500.

**Decision.** Keep the pre-check for the common case, but treat an
`IntegrityError` on the unique checksum as a replay: roll back, re-read the
original submission, and return it. The check is an optimisation; the
constraint is the guarantee.

**Alternatives.** Serialisable isolation — rejected: heavier than needed and
database-specific. A distributed lock — rejected: new infrastructure for a
single-row condition.

**Consequence.** `test_duplicate_upload_race_returns_the_original_submission`
forces the race by monkeypatching the pre-check and asserts a replay, not a 500.

---

## ADR-008 — Template column order is data, not a constant

**Context.** The validator compared CSV headers against a fixed list of metric
keys. A template that ordered metrics differently was rejected even though the
file matched the template.

**Decision.** Derive the expected order from `template.metrics` sorted by
`sort_order`, and validate against that. The fixed list remains only as the
set of metric keys the system understands.

**Consequence.** Templates can reorder metrics. A file is valid if it matches the
template it is uploaded against, which is what the UI promises.

---

## ADR-009 — Keep the contract the frontend already reads

**Context.** Refactoring analytics risked breaking `frontend/app.py`, which
consumes `total_revenue`, `latest_reporting_period`, `metric_coverage`, and
similar keys directly.

**Decision.** Treat the existing JSON keys as a contract. The analytics
refactor preserves every key the frontend reads and adds fields; it does not
rename them. This is checked by grepping the frontend for each key and by the
API tests.

**Consequence.** No frontend change was needed for the analytics work. A future
API version bump is the right place to rename.

---

## ADR-010 — Session token in an httpOnly cookie via a Next.js BFF

**Context.** The API returns the JWT in the response body and has no refresh or
revocation. The Phase 2 frontend must survive reloads without exposing the token
to JavaScript. `localStorage` makes any XSS a full account takeover for the
token's 60-minute life.

**Decision.** Next.js route handlers and Server Actions act as a Backend For
Frontend: they call FastAPI, receive the token, and store it in an `httpOnly;
Secure; SameSite=Lax` cookie (`pp_session`). Server Components read the cookie
and call the API; the browser never holds the token. The generic API proxy is
avoided — reads happen in RSC, writes in Server Actions, and only upload uses a
route handler because it needs XHR progress.

**Alternatives.** Token in memory (lost on reload); `localStorage` (rejected);
adding refresh tokens to the backend (larger change, still needs somewhere to
store the refresh token safely).

**Consequence.** CSRF surface is limited to `SameSite=Lax` plus JSON-only
mutations; a future cross-site form POST would need an explicit CSRF token.
Logout is cookie deletion, not server-side revocation — documented, not solved.

---

## ADR-011 — Supabase for PostgreSQL, separate host for FastAPI

**Context.** The deployment target is Vercel for Next.js. Vercel does not host
PostgreSQL, and running FastAPI as Vercel Functions changes the runtime,
connection model, and migration story.

**Decision.** Use Supabase managed PostgreSQL as the database and Vercel for the
Next.js frontend. The API remains a normal long-lived Python process on a
container host (Render/Fly.io/Railway — final choice at Stage 9). Migrations run
as an explicit release step, not on application start.

**Consequences to handle in Stage 9.**

- The connection string must use SSL (`sslmode=require`).
- Serverless BFF routes would exhaust direct connections; the pooler is
  required if the BFF ever talks to the database directly (it does not — only
  FastAPI does), and FastAPI itself must cap its pool (`pool_size`,
  `max_overflow`).
- Supabase's transaction pooler (port 6543) does not support all prepared
  statements; psycopg3 needs `prepare_threshold=None` on that connection, or use
  the session pooler (5432) for the API and the direct connection for migrations.
- `alembic upgrade head` moves out of the container command and into the release
  process, because two replicas starting together must not race.

**Alternatives.** Neon (equivalent), RDS (heavier), Vercel Postgres (now
Neon-backed). Supabase was chosen by the project owner.
