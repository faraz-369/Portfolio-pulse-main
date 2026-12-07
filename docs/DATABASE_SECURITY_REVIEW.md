# Database security review — PortfolioPulse

Status: **application-side analysis complete; the Supabase project was inventoried
read-only. The database role used by the Vercel backend remains unverified.**
See `docs/SUPABASE_DATABASE_INVENTORY.md` for observed project roles and schema.

## 1. What is being protected

A multi-tenant reporting platform. The sensitive facts are:

- who exists in each organisation (`users`), including e-mail and role;
- each tenant's portfolio (`companies`);
- monthly financials per company (`company_metrics`), before and after approval;
- who approved what, and when (`submission_events`, `audit_logs`);
- uploaded file contents (stored transiently; only parsed rows are persisted).

The realistic threats are cross-tenant disclosure, privilege escalation
(submitter → approver), tampering with approved financial history, and
credential leakage from the hosting platform.

## 2. Authentication and authorisation are separate

| Concern | Mechanism | Where |
| --- | --- | --- |
| "Who are you?" | Argon2 password hash + HS256 JWT (60 min) | `app/security.py` |
| "What may you do?" | Role dependency + organisation/company scoping in every query | `app/main.py`, `app/security.py` |
| "Can the database itself stop a mistake?" | Composite tenant foreign keys, check constraints, partial unique index | `app/models.py` |

Roles: `admin`, `analyst`, `viewer`, `company_submitter`.

Notable rules, all enforced server-side and re-checked by the API on every
request (the frontend's hidden buttons are cosmetic only):

- `admin` decides (`POST /reports/{id}/decision`); `analyst` reviews
  (`POST /reports/{id}/review`). Separation of duties is deliberate (ADR-006).
- `company_submitter` may see and upload only for the company in
  `users.company_id`; requests for anything else return **404**, not 403, so the
  API does not confirm that another company's record exists.
- `viewer` has read-only access to portfolio and company analytics; portfolio
  analytics return 403 for `company_submitter`.

## 3. Tenant isolation: two independent layers

**Layer 1 — every query filters on `organization_id`.** The tenant comes from the
verified JWT, never from a request body or query parameter.

**Layer 2 — the schema makes cross-tenant rows impossible.** Composite foreign
keys reference `(organization_id, id)` pairs:

```
users(organization_id, company_id)            → companies(organization_id, id)
report_submissions(organization_id, company_id) → companies(organization_id, id)
report_submissions(organization_id, reporting_period_id, template_id)
                                              → reporting_periods(organization_id, id, template_id)
company_metrics(organization_id, report_submission_id, company_id, reporting_period_id)
                                              → report_submissions(organization_id, id, company_id, reporting_period_id)
```

A bug that forgets a `WHERE organization_id = ...` filter cannot *write* a
cross-tenant reference, because the composite key does not exist. It could still
*read* another tenant's rows if it also omitted the tenant filter on the primary
table — which is why layer 1 is tested explicitly
(`backend/tests/test_tenant_isolation.py`).

**Known limitation:** the database does not enforce that
`company_metrics.company_id` equals the company on the parent submission by
itself — that is exactly what `fk_metric_submission_context` does, and it is the
reason the schema carries the wide four-column unique key
`uq_submission_metric_scope`. Removing it would silently weaken isolation.

## 4. Row Level Security: evaluated, deliberately not enabled

The brief says: do not enable RLS blindly, and do not assume it is enforced.
Here is the actual reasoning.

RLS policies are evaluated against the role that owns the connection. PortfolioPulse
connects with **one application role** (the Supabase `postgres` owner in the
default setup, or a dedicated `pp_app` role if provisioned). If that role is the
table owner or has `BYPASSRLS`, RLS is **not enforced** for it — enabling it would
add policies that never run, giving a false sense of safety.

So:

- **Enabling RLS now would be theatre.** The API is the only client of the
  database; there is no direct browser → Postgres path, and no PostgREST access
  from the product.
- **RLS becomes meaningful** only with a second, restricted role and a
  per-request `SET LOCAL app.organization_id`, which is not the current
  architecture and would add a session-variable failure mode to every query.

Decision: **no RLS for the app connection today.** The row-level guarantee is
carried by tenant-scoped queries plus composite foreign keys. If the project ever
exposes Supabase's REST/Realtime APIs directly to clients, RLS must be enabled —
and the connection role must be a non-owner with policies bound to
`auth.uid()` or a JWT claim, tested for both allowed and denied access.

**Unverified:** the remote role's attributes (`rolbyspassrls`, ownership) could
not be inspected. This section must be re-checked against the real Supabase
roles before it is quoted as fact.

## 5. Credential handling

| Secret | Stored where | Never |
| --- | --- | --- |
| `DATABASE_URL` (contains the Postgres password) | backend `.env` / host environment | in git, in the frontend bundle, in logs |
| `SECRET_KEY` (JWT signing) | backend environment, 64-hex enforced in production | in the frontend, in the repo |
| `DEMO_PASSWORD` | development only; production startup fails if set | in production |
| Supabase anon/publishable key | not used by PortfolioPulse | — |
| Supabase service-role key | **not used at all** | must never reach any client |

`app/core/config.py` fails fast in production if `SECRET_KEY` is not 64 hex
characters, if `DATABASE_URL` is not PostgreSQL, if it uses the development
password, or if demo seeding is enabled. That converts several silent
misconfigurations into startup failures.

`.env` is git-ignored (`.gitignore` line 1), and `.env.example` contains
placeholders only.

## 6. Why PostgreSQL constraints matter more than service-layer checks

Service code can be bypassed by a future script, a data fix, or a race. The
database cannot be bypassed by application code:

- `ck_user_role`: no unknown role can exist, so no dependency can be tricked by
  a typo into granting something.
- `ck_user_company_role_binding`: a `company_submitter` must be attached to a
  company, and staff must not be — the two states cannot drift.
- `uq_approved_submission_company_period` (partial, `WHERE status='approved'`):
  two concurrent approvals cannot both succeed; the second transaction raises a
  unique violation. This is a database guarantee, not a check-then-act in Python.
- `ck_submission_valid_status` and the lifecycle function together prevent an
  illegal transition being persisted, even if a queue worker replays an event.

## 7. Cross-tenant leak investigation runbook

If a leak is suspected:

1. Identify the request: user, endpoint, timestamp, tenant.
2. Check `audit_logs` and `processing_logs` for that user and window.
3. Reproduce with the same JWT against the same endpoint.
4. Inspect the SQLAlchemy statement (enable `echo=True` in a scratch session) and
   confirm the `organization_id` predicate is present.
5. If the predicate is present but the data is wrong, check the composite FKs —
   if a row references a foreign tenant, the constraint was dropped or bypassed.
6. Compare `users.organization_id` for the caller with the row's
   `organization_id`.
7. If the predicate is missing, treat it as a code defect: add a regression test
   in `backend/tests/test_tenant_isolation.py` before the fix.

## 8. Verified vs unverified

| Claim | Status |
| --- | --- |
| Every API query filters by tenant | Verified by code review `main.py` + tenant tests |
| Cross-tenant FK inserts fail | Verified by `test_tenant_isolation.py` on SQLite/Postgres |
| Concurrent approvals cannot both succeed | Verified by the partial unique index and the concurrency test in `test_reporting_lifecycle.py` |
| Production refuses weak secrets/dev password | Verified by `test_config.py` |
| Supabase role inventory / public RLS policies | Read-only inventory recorded in `SUPABASE_DATABASE_INVENTORY.md` |
| Effective role used by the Vercel backend | **Unverified**; Vercel's `DATABASE_URL` target and role are unknown |
| TLS enforced on the wire | **Unverified** — currently operator-supplied in `DATABASE_URL` (`sslmode=require`); hardening proposed in audit §10.1 |
| Database password not exposed to frontends | Verified: neither frontend has a database driver or credential |
