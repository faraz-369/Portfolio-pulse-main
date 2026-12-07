# Architecture

## Shape

A modular monolith: one FastAPI process, one PostgreSQL database, one Streamlit
process. No queue, no cache, no background worker.

```
Browser
  │  HTTPS (production) / HTTP (development)
  ▼
Streamlit  (frontend/app.py, port 8501)
  │  JSON over HTTP, Bearer token in memory
  ▼
FastAPI    (backend/app/main.py, port 8000)
  │  SQLAlchemy 2.x, one Session per request
  ▼
PostgreSQL (port 5432)  ── Alembic owns the schema
```

The Streamlit server has no database credentials. Every read and write goes
through the API, so authorisation and tenant scoping live in exactly one place.

## Backend layers

| Layer | Files | Rule |
|---|---|---|
| HTTP | `app/main.py` | Authenticate, authorise, scope to organisation, delegate. No business rules. |
| Application | `app/processing.py`, `app/lifecycle.py`, `app/reporting_templates.py` | Pure functions over a `Session`; raise `HTTPException` for policy failures |
| Read model | `app/analytics.py` | Read-only queries; importable without FastAPI |
| Persistence | `app/models.py`, `app/db/` | Constraints are the last line of defence |
| Cross-cutting | `app/security.py`, `app/core/config.py`, `app/schemas.py` | Auth, settings, input/output shape |

Dependency direction is one-way: HTTP → application → persistence. `analytics`
and `processing` do not import `main`.

## Request lifecycle

1. **Parse and validate.** Pydantic turns the body into a model; invalid input
   is a 422 before any handler runs.
2. **Authenticate.** `get_current_user` decodes the JWT, re-loads the user, and
   checks that the user, the organisation, and the token's `org` claim agree.
3. **Authorise.** `require_roles(...)` checks the role at the route.
4. **Scope.** Every query includes `organization_id == user.organization_id`.
   Company submitters additionally get a company clause.
5. **Delegate.** The route calls a service function.
6. **Commit or roll back.** One transaction per request; `get_db` closes the
   session. Constraint failures become 409/503 via the global handlers.
7. **Serialise.** Response models or explicit dicts. Money is a string, never a
   float, so JSON cannot introduce binary rounding.

## Why these boundaries

- **Service modules exist so they can be tested without HTTP.** The analytics
  arithmetic has no FastAPI import; the ingestion rules take bytes and a
  `Session`.
- **The route is the authorisation surface.** Keeping it thin makes the security
  review a single-file exercise: every `Depends(require_roles(...))` is visible
  in `main.py`.
- **The database is the integrity surface.** Composite tenant foreign keys and a
  partial unique index enforce invariants that application code cannot be
  trusted to remember.

## Known architectural gaps

| Gap | Consequence | Remedy |
|---|---|---|
| Authorisation is hand-written per route | A new route can forget a clause | A repository layer that cannot build an unscoped query |
| Synchronous ingestion in the request | Large files hold a worker | Move `processing.ingest` behind a queue if needed |
| No service layer for companies/templates | Some rules live in routes | Extract when a second caller appears |
| No cache | Analytics re-query on every page load | Fine at demo scale; add a read replica or cache later |

## Deployment topology

`docker-compose.yml` runs `db`, `backend`, `frontend`. The backend container
runs `alembic upgrade head && uvicorn ...` as its command, so migrations are
applied on start. This is acceptable for one instance; at multiple replicas,
migrations must move to a separate release step to avoid a thundering herd of
concurrent upgrades.
