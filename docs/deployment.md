# Deployment

## Local development

The checked-in Compose configuration is for local development only. It does not read the root `.env`: the API and migration service use a fixed local database URL, and the Next.js frontend is the default UI. Streamlit remains available behind the `streamlit` profile. Compose does not apply migrations during API startup.

Use an unused Compose project name so its database volume cannot be confused
with another local stack. Inspect existing containers and volumes first. The
README contains the exact commands to start the local database, run the
explicit migration service, and start FastAPI plus Next.js. Do not remove
existing volumes to resolve name conflicts.

Migrations are a separate operation:

```powershell
docker compose --env-file .env.local.example -p portfoliopulse-next-local --profile tools run --rm migrate
```

Run this only after verifying that the chosen Compose project points at a new,
local database. The example database credentials are for an isolated local
instance, not for shared or production deployments. Demo data remains opt-in.

To explicitly load synthetic demo data after the services are running:

```powershell
docker compose --env-file .env.local.example -p portfoliopulse-next-local exec -e ENABLE_DEMO_SEEDING=true backend python -m scripts.seed_demo_data
```

The seed command is idempotent and preserves existing passwords. To use a non-default local demo password, set `DEMO_PASSWORD` in the development `.env` before running the seed. The seed command refuses to run unless the environment is development and seeding is explicitly enabled. Never run it against a remote or shared database.

## Production configuration requirements

No production Compose file, cloud deployment, or deployment automation is included or claimed. A production deployment must provide these settings through its runtime environment or a secret manager:

| Setting | Requirement |
|---|---|
| `ENVIRONMENT` | Must explicitly be `production`. |
| `SECRET_KEY` | Required; exactly 64 hexadecimal characters (32 bytes), non-default, generated and stored as a secret. |
| `DATABASE_URL` | Explicit PostgreSQL URL; SQLite and the local development database password are rejected. |
| `CORS_ORIGINS` | Explicit comma-separated trusted HTTPS origins; empty, wildcard, or HTTP production origins are rejected. |
| `ENABLE_DEMO_SEEDING` | Must remain false; production startup rejects true. |
| `DEMO_PASSWORD` | Must not be configured in production. |

Settings are validated while the application modules load, before the FastAPI app and database engine are initialized. Validation messages do not print secret values. Migrations are an explicit operation, separate from API startup and synthetic-data seeding.

These configuration checks are a fail-closed baseline, not a complete production deployment plan. TLS termination, private networking, managed secrets, backups and recovery, monitoring, non-root containers, resource limits, and production CI/CD still need to be designed and verified.

## Vercel Services

The root `vercel.json` configures two services:

- `frontend-next` is public at `/` and owns all browser-facing routes.
- `backend` is internal. The Next.js service calls it through the Vercel-generated `BACKEND_URL` binding; FastAPI routes remain under `/api/v1`.

The Next.js API client reads `BACKEND_URL` only while handling a server request and appends `/api/v1`. Do not define `BACKEND_URL` manually in Vercel. For local development, `API_BASE_URL` remains supported. The upload route is a same-origin Next.js handler, so no public rewrite to FastAPI is required.

The Streamlit app in `frontend/` is not included in this Vercel project; it expects a persistent Streamlit server. The repository root has no Python application entrypoint, so the auto-detected root Python app is not included either.

Configure the backend's required production settings in Vercel's backend service environment, using the intended Supabase PostgreSQL connection string for `DATABASE_URL`. Keep credentials and the URL out of Git. Set `CORS_ORIGINS` to the exact HTTPS frontend origin, keep `ENABLE_DEMO_SEEDING` false, and do not set `DEMO_PASSWORD`. The Vercel-generated `BACKEND_URL` belongs to the Next.js service and must not be copied into project environment settings.

The last Supabase audit documentation reported an empty application schema; that state has not been rechecked for this deployment task. No database connection, migration, or first-admin provisioning has been performed. Before the app can serve real users, approve and apply the schema migrations to the intended Supabase environment and establish a secure first-admin provisioning method. The demo seed is restricted to development and is not a production bootstrap mechanism. Keep Preview isolated from live production data.
