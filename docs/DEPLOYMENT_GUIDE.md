# Deployment guide

Two paths: local Docker Compose (for development and demos) and a manual
production-shaped deployment (for a real host). Nothing here is a turnkey
production platform; read §7 first.

## 1. Local, Docker Compose

### Prerequisites

- Docker Desktop (or Docker Engine + Compose v2)
- Free ports 8000 (API) and 8501 (Streamlit)

### Steps

```powershell
cd portfoliopulse-main
Copy-Item .env.example .env      # REQUIRED: compose references .env and fails without it
docker compose build
docker compose up -d
docker compose ps                # db should become healthy
```

The backend container runs `alembic upgrade head && uvicorn ...` on start.

Optional demo data:

```powershell
docker compose exec -e ENABLE_DEMO_SEEDING=true backend python -m scripts.seed_demo_data
```

The seed is idempotent and development-only. Run it twice to prove that.

Check:

```powershell
curl http://localhost:8000/health     # {"status":"alive"}
curl http://localhost:8000/ready      # {"status":"ready","database":"connected"}
start http://localhost:8501
```

Demo accounts after seeding (password `ChangeMe123!`):
`admin@portfoliopulse.example.com`,
`analyst@portfoliopulse.example.com`,
`viewer@portfoliopulse.example.com`.

### Common problems

| Symptom | Cause | Fix |
|---|---|---|
| `env file ... not found` | `.env` missing | `Copy-Item .env.example .env` |
| Backend restarts on start | database not ready yet | wait for `db` healthy; compose already uses a healthcheck |
| `alembic` failure at `0003` | you pointed it at SQLite | the chain is PostgreSQL-only |
| Port already in use | another service on 8000/8501 | change the host side of the port mapping |
| Frontend cannot reach API | wrong `API_BASE_URL`, or CORS | API URL is `http://backend:8000/api/v1` inside Compose; CORS must include `http://localhost:8501` |

## 2. Configuration reference

| Variable | Development default | Production requirement |
|---|---|---|
| `ENVIRONMENT` | must be set explicitly | `production` |
| `SECRET_KEY` | any (dev only) | **exactly 64 hex characters** (32 bytes) |
| `DATABASE_URL` | `sqlite:///./portfolio.db` | `postgresql+psycopg://…`, password ≠ `portfolio` |
| `CORS_ORIGINS` | `http://localhost:8501` | comma-separated HTTPS origins, no `*` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | 60 | choose deliberately |
| `MAX_UPLOAD_BYTES` | 2097152 | size to your needs |
| `DEMO_PASSWORD` | `ChangeMe123!` | must be unset |
| `ENABLE_DEMO_SEEDING` | `false` | must be `false` |

Generate a production secret:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

Startup fails closed if any production rule is violated. The error names the
setting and never prints its value.

## 3. Manual deployment (no Compose)

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r backend/requirements.txt
cd backend

export ENVIRONMENT=production
export SECRET_KEY=$(python -c "import secrets; print(secrets.token_hex(32))")
export DATABASE_URL="postgresql+psycopg://app_user:...@db-host:5432/portfolio"
export CORS_ORIGINS="https://reports.example.com"

alembic upgrade head
uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 4
```

Frontend:

```bash
cd frontend
pip install -r requirements.txt
export API_BASE_URL="https://api.example.com/api/v1"
streamlit run app.py --server.port 8501 --server.address 0.0.0.0
```

## 4. Database

- Create a dedicated role for the application; do not use the `postgres`
  superuser.
- Create a separate `_test` database for the integration suite. Never point
  `PORTFOLIOPULSE_TEST_DATABASE_URL` at production — the fixture drops tables.
- Back up before `alembic upgrade head`.
- Migration `0006` will refuse to run if duplicate emails exist; it prints the
  conflicting addresses. Resolve them manually, then retry.

## 5. Reverse proxy

Terminate TLS at nginx/Caddy/Traefik and forward to `127.0.0.1:8000` and
`127.0.0.1:8501`. Set:

- `CORS_ORIGINS` to the public Streamlit origin,
- request body limit at least `MAX_UPLOAD_BYTES`,
- timeouts above your slowest upload,
- no public access to PostgreSQL.

## 6. Health checks

- Liveness: `GET /health` — never touches the database.
- Readiness: `GET /ready` — checks a trivial query; use this for load balancer
  membership.
- Do not use `/health` to decide whether the database is up.

## 7. Honest production readiness

This project is **not** production-ready as shipped. Before exposing it:

1. Rewrite the Alembic baseline as explicit DDL (ADR-004); the current history
   is not safe for upgrading an older release.
2. Add rate limiting on `/auth/login`, token revocation, and a password reset
   flow (ISS-011).
3. Replace `alembic upgrade head && uvicorn` with a separate migration step when
   running more than one replica.
4. Add structured logging, metrics, and alerting.
5. Run `pip-audit`, pin dependencies, and scan images.
6. Have the authorisation matrix reviewed endpoint by endpoint.

See `docs/PRODUCT_SCOPE_AND_LIMITATIONS.md` for the full list.
