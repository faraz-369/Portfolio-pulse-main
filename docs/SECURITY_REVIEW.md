# Security review

Scope: the FastAPI backend, its database schema and the Streamlit client in
this repository. Reviewed by reading the source and running the suite on
2026-12-07. This is a code-and-design review, not a penetration test.

## 1. Assets and trust boundaries

| Asset | Why it matters |
|---|---|
| Tenant data (companies, metrics, submissions) | Cross-tenant disclosure is the most damaging failure |
| Approved financial figures | Analytics drive decisions; unapproved data must never leak in |
| Password hashes | Argon2; compromise enables account takeover |
| JWT signing secret | Forging tokens defeats authentication |
| Audit and submission history | Evidence of who changed what, when |

Trust boundaries: browser → Streamlit → API → PostgreSQL. The Streamlit server
holds an API base URL but no database credentials. The API is the only writer.

## 2. Authentication

Implemented in `app/security.py`.

- Argon2 via `pwdlib.PasswordHash.recommended()`. Malformed stored hashes are
  treated as a failed login, not a 500.
- HS256 JWTs with `sub`, `org`, `role`, `iat`, `exp`. Expiry is enforced by
  `jwt.decode`.
- `get_current_user` re-loads the user from the database on every request, so a
  deactivated user, a role change, or a moved organisation takes effect at the
  next request rather than at token expiry.
- The token's `org` claim must match the stored user's organisation, so a
  forged-but-signed token cannot move a user between tenants.
- Failed login returns the same message and roughly the same cost whether or
  not the email exists (`_TIMING_DECOY_HASH` in `main.py`), limiting user
  enumeration.
- Email is matched case-insensitively and is unique installation-wide
  (`uq_user_email_lower`), because login identifies the account by email alone.

**Gap:** there is no token revocation list, refresh-token rotation, password
reset, MFA, or login rate limiting. A stolen token is valid until it expires
(60 minutes by default). Mitigation today is operational (short expiry, HTTPS,
secret rotation), not technical.

## 3. Authorisation and tenant isolation

- `require_roles(...)` guards every mutating route; role sets are explicit at
  the route.
- Every query is scoped by `organization_id` from the authenticated user, never
  from the request body.
- `_company_for_user` returns 404 for another tenant's company, so the API does
  not confirm that an identifier exists elsewhere.
- `_visible_submission_clause` limits company submitters to their own company,
  plus unassociated submissions they uploaded themselves.
- PostgreSQL composite foreign keys bind `(organization_id, company_id)` and
  `(organization_id, reporting_period_id)`, so a metric cannot reference a
  company or period in another tenant even if the query layer is bypassed.
- `uq_approved_submission_company_period` (partial unique index where
  `submission_status = 'approved'`) makes double-approval of the same
  company/period impossible at the database level.

**Gap:** authorisation is a set of hand-written checks spread across routes and
helpers. It is tested (`test_tenant_isolation.py`, five Postgres tests) but not
generated or centrally enforced, so a new route can omit a check. The structural
remedy is a repository/service layer that cannot build an unscoped query.

## 4. Input handling

- Pydantic validates every request body; unknown types are rejected.
- Uploads are capped at `MAX_UPLOAD_BYTES` (2 MiB) and must end in `.csv`.
  The handler reads `max_upload_bytes + 1` bytes, so an oversized upload is
  detected without buffering it.
- CSV parsing is `csv.DictReader` over decoded text — no `eval`, no formulas,
  no shell.
- Every metric value is parsed to `Decimal`/`int` and range-checked against the
  database column limits (`NUMERIC(18,2)`, signed 32-bit integer). A value that
  would overflow is a row-level validation error, not a 500.
- Negative metrics are rejected even when a template omits `minimum_value`.
- Duplicate header names and unknown metric columns are rejected.
- SQL is built with SQLAlchemy expressions; there is no string interpolation of
  user input.

**Gap:** no malware scan, no CSV injection sanitisation for spreadsheet exports
(the data is displayed in Streamlit, not exported to Excel), no per-tenant
upload quota.

## 5. Error handling and information disclosure

- Unforeseen `IntegrityError` → 409; `OperationalError` → 503. Neither returns
  a stack trace.
- Authentication failure → 401 with a generic message.
- An unavailable database during auth → 503, not 401, so an outage does not look
  like a credential problem.
- Configuration errors name the setting, never its value.

**Gap:** `DEBUG`/traceback behaviour depends on the ASGI server; the Docker
image runs `uvicorn` without `--reload`, which is correct for production.

## 6. Secrets and configuration

`app/core/config.py` rejects, in production: a secret that is not exactly 64
hex characters, a missing or non-PostgreSQL `DATABASE_URL`, the development
database password (`portfolio`), non-HTTPS or wildcard CORS origins, a demo
password, and demo seeding. `SECRET_KEY` never appears in a response or log.

**Gap:** the development secret in `.env.example` is a placeholder; nothing
prevents an operator from reusing it. Rotation of `SECRET_KEY` invalidates all
tokens, which is the intended but undocumented behaviour.

## 7. Audit trail

`audit_logs` records sensitive actions (login-adjacent actions are limited to
password change and submission events); `submission_events` records every state
transition with actor, previous state, new state, and reason. Both are scoped to
the organisation.

**Gap:** there is no tamper-evidence (no hash chain, no write-once storage).
An operator with database access can rewrite history.

## 8. Findings from this review

| ID | Finding | Severity | Status |
|---|---|---|---|
| ISS-003 | Same admin could upload and review their own submission (no separation of duties) | Medium | Fixed |
| ISS-004 | Email unique only per organisation while login uses email alone, allowing account shadowing across tenants | High | Fixed |
| ISS-005 | Case-variant company identifier returned 500 instead of 409 | Low | Fixed |
| ISS-006 | Identical upload replay could disclose another company's submission to a company submitter | Medium | Fixed |
| ISS-007 | Duplicate upload race surfaced as HTTP 500 | Low | Fixed |
| ISS-008 | Oversized/over-precise metrics raised a database error instead of a validation error | Low | Fixed |
| ISS-009 | No rate limiting on login | Medium | Open |
| ISS-010 | Large parts of `parse_and_validate` are untested | Low | Open |
| ISS-011 | No token revocation / password reset / MFA | Medium | Open |
| ISS-012 | Migration history is metadata-driven and not reproducible for old releases | Medium | Documented (ADR-004) |
| ISS-013 | `.env` is required by Compose but not created by setup | Low | Open |

Full descriptions and evidence are in `docs/ISSUE_REGISTER.md`.

## 9. Before this is exposed to the internet

1. Add rate limiting at the edge and on `/auth/login`.
2. Put the API behind TLS and a reverse proxy that strips `Server` headers.
3. Rotate `SECRET_KEY` from a managed secret store; restrict who can read it.
4. Add token revocation (a `token_version` column bumped on password change).
5. Add a password reset flow with single-use, expiring tokens.
6. Run `pip-audit` and pin/scan dependencies.
7. Review the authorisation matrix endpoint by endpoint against roles.
8. Back up the database and rehearse a restore.
