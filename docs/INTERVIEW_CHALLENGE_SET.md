# Interview challenge set

Hard questions an experienced reviewer might ask about this codebase, with the
answer outline and the file to point at. If a question is unanswerable from the
repository, the honest answer says so.

## A. Python and data correctness

**A1. Why `Decimal` instead of `float` for money, and where could a float still
sneak in?**
`NUMERIC(18,2)` in PostgreSQL, `Decimal` in Python, string on the wire
(`analytics.decimal_or_none`). A float appears in `frontend/app.py`
(`trend_frame`) but only for charting, after the data has left the API. The
risk is a future endpoint that returns a float; a response-model test would
catch it.

**A2. What happens if a CSV contains `NaN`, `Infinity`, or `1e999`?**
`_parse_metric_value` calls `Decimal(raw)` then checks `value.is_finite()`.
Non-finite is `invalid_type`. `1e999` fails quantisation to 2 dp →
`out_of_range`.

**A3. `sum(available, Decimal("0"))` — why not `sum(available)`?**
`sum()` starts at the integer `0`; mixing `int` and `Decimal` works but returns
the wrong type semantics for an empty case. Starting at `Decimal("0")` keeps the
type stable. Empty input returns `None` before the call, because "no data" is
not "zero".

**A4. How do you distinguish "not reported" from "reported as zero"?**
`None` is preserved end to end. `sum_available` returns `None` when every value
is `None`; the UI renders "Not reported" rather than `0`.

## B. FastAPI and HTTP

**B1. Why does `POST /reports/upload` return 200 for a valid file but 422 for a
file that was stored?**
A `validation_failed` submission is still a real, queryable record with errors.
422 is the correct semantic: the request was understood but the entity was
invalid. Returning 400 would imply the file was rejected outright, which is
false — valid rows are staged (and invisible to analytics).

**B2. How does the API prevent a company submitter from uploading another
company's row?**
`processing.ingest` resolves each row's company, then compares against
`user.company_id` and emits `company_access` for mismatches, removing them from
the valid set. The route also restricts the role.

**B3. Where is CORS configured, and what breaks if it's wrong?**
`main.py` adds `CORSMiddleware` with `settings.trusted_cors_origins`.
Production requires explicit HTTPS origins and rejects `*`. Wrong origins break
the Streamlit→API call from the browser (though the Streamlit server itself is
same-origin to the API in Compose).

**B4. `get_current_user` returns 503 on `SQLAlchemyError`. Why not 401?**
A database outage is an availability failure. Returning 401 would cause clients
to discard valid tokens and re-authenticate in a loop.

**B5. Why re-load the user on every request instead of trusting the token's
role claim?**
So deactivation and role changes take effect immediately, and so a stale token
cannot keep privileges after an admin revokes them. Cost: one indexed primary-key
lookup per request.

## C. Database and concurrency

**C1. Show the constraint that makes double-approval impossible.**
`uq_approved_submission_company_period` — a partial unique index on
`(organization_id, company_id, reporting_period_id)` where
`submission_status = 'approved'`. Application code supersedes the old row, but
the index is the guarantee.

**C2. How do composite foreign keys prevent cross-tenant data?**
`company_metrics` references `companies (organization_id, id)` and
`reporting_periods (organization_id, id)`. Both columns must match, so a metric
cannot point at another tenant's company even if the query forgets a filter.

**C3. Two admins approve different submissions for the same company/period at
the same time. What happens?**
Both try to supersede and approve. The partial unique index lets one commit;
the other gets an `IntegrityError`, which the global handler turns into 409.
The loser must retry, which is correct — its approval did not take effect.

**C4. Why does `alembic check` pass even though `0001` is
`create_all`?**
Because `0001` created the schema from the same metadata `alembic check`
compares against. It proves the models match the database, not that history is
faithful. This is why the CI job upgrades an *empty* database.

**C5. How would you rewrite the migration baseline safely?**
Freeze the current schema into explicit `op.create_table` calls for `0001`,
make `0002–0005` genuinely incremental, then test an upgrade from a dump of the
oldest supported schema. Do it on a branch with a real database snapshot, not
blind.

## D. Security

**D1. A user's token is stolen. What limits the damage today, and what's
missing?**
Limit: 60-minute expiry, HTTPS, role/tenant checks, and the user can change
their password. Missing: revocation. A `token_version` column, incremented on
password change and checked in `get_current_user`, would close it.

**D2. Why is login timing equalised for unknown emails?**
Otherwise an attacker can enumerate registered emails by response time
(Argon2 is slow; skipping it is measurable). `_TIMING_DECOY_HASH` is verified
even when the user does not exist.

**D3. Why is separation of duties only on review, not decision?**
Only `admin` can decide. If the uploader were barred from deciding too, a
single-admin organisation could never approve its own uploads — a deadlock I hit
in tests. Review is where self-certification actually happens.

**D4. Where could a user still see another tenant's data?**
If a new route queries a model without an `organization_id` filter and without
a scoped helper. That is the structural weakness: the pattern is enforced by
convention and tests, not by the type system. A scoped repository is the fix.

**D5. Is CSV injection a risk here?**
Not for the current UI (values are rendered as text, not exported to a
spreadsheet). It becomes one the moment an export to Excel is added; cells
beginning with `=`, `+`, `-`, `@` would need escaping.

## E. Testing

**E1. Why does the default suite skip Postgres tests instead of failing?**
So a contributor without Docker can still run the fast suite. The risk is silent
under-coverage, which is why CI sets the variable and the skip reason is
explicit.

**E2. How do you test a race without threads?**
`test_duplicate_upload_race_returns_the_original_submission` monkeypatches the
pre-check to return `None` on the first call, forcing the insert to collide with
the existing row. It tests the recovery path deterministically.

**E3. What would you test next?**
Table-driven cases for each validation rule in `parse_and_validate` (79%
coverage), then an endpoint × role authorisation matrix.

**E4. What is the weakest part of the test suite?**
The authorisation matrix is sampled. Tenant isolation has good coverage, but not
every role on every route.

## F. System design

**F1. The upload holds a worker for its duration. When does that break?**
When files are large or many tenants upload at once. With a 2 MiB cap and a
single-digit-millisecond parse, it's fine now. The seam is
`processing.ingest` — move it behind a queue, return 202, poll a status.

**F2. How would you add notifications without coupling the API to email?**
Write a `submission_events` row (already done) and have a separate consumer read
the table or an outbox. Do not send email in the request path.

**F3. How would you make analytics fast at 10,000 companies?**
Pre-aggregate per company/period into a summary table on approval, add
`(organization_id, status)` covering indexes (one already exists), and cache the
portfolio JSON per tenant with invalidation on approval. Measure before
building.

**F4. How would you support a second currency?**
Store currency per company and per metric; never sum across currencies without
an FX rate and a reporting currency. This is a product decision, not a schema
tweak.

## G. "Show me you're honest" questions

**G1. What's the biggest lie in this repository's docs?**
Historically, `RELEASE_VERIFICATION.md` claimed 34 tests and a passing Ruff run;
the code had 54 tests and 35 Ruff errors. It's corrected now, and
`BASELINE_VERIFICATION.md` records commands rather than adjectives.

**G2. If I gave you a week, what would you do?**
Rewrite the migration baseline with a real upgrade test; add rate limiting and
token revocation; fill the validation-rule coverage; add request IDs and
structured logs. In that order.

**G3. What are you least sure about?**
Whether the hand-written authorisation is complete on every route. I tested the
high-risk tenant paths and the role gates, but I did not enumerate every
role × endpoint pair.
