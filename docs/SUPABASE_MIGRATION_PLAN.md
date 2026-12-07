# Supabase Migration Plan

Status: proposed, not applied

## Current state

- Project: `emvlymfedwcnbuxjwojx`
- Project status: `ACTIVE_HEALTHY`
- Database: PostgreSQL 17.12.0.002
- `public` application tables: none
- `alembic_version`: absent
- Supabase migration inventory: empty
- Remote rows: no application workflow can be verified until the schema exists

This plan creates the first PortfolioPulse application schema. It does not
modify or inspect existing application data because none was found.

## Intended state

Alembic revision head `0006_identity_indexes`, with the 11 ORM application
tables, composite tenant foreign keys, check constraints, unique constraints,
partial approval index and indexes described in
[`DATABASE_RECONCILIATION.md`](DATABASE_RECONCILIATION.md).

## Migration files

- `0001_initial.py`
- `0002_demo_email_example_domain.py`
- `0003_failed_context_nullable.py`
- `0004_reporting_lifecycle.py`
- `0005_reporting_schema_alignment.py`
- `0006_identity_indexes.py`

`0001` currently creates metadata at upgrade time. On this empty database,
`0004` is expected to detect that the reporting tables already exist and no-op.
This behavior is a known reproducibility defect and is not corrected by this
initial migration.

## Prerequisites

1. Supply a Supabase PostgreSQL URL through `DATABASE_URL`.
2. For Alembic invoked from `backend\`, put `DATABASE_URL` in
   `backend\.env`. Docker Compose instead reads the repository-root `.env`.
3. Use a Supavisor pooler for hosting environments without IPv6.
4. Include `sslmode=require` or a stronger appropriate SSL setting.
5. Use a dedicated application role, never the Supabase service-role key.
6. Run from a backup-protected environment.
7. Obtain explicit final approval before execution.

## Potential data loss

None is expected because the remote `public` schema is empty. The migration
history and platform schemas will be preserved.

## Rollback

- `0001` has `drop_all()` but this is destructive and will not be used.
- `0004` has no downgrade.
- The safe rollback is restoration from the Supabase backup/PITR facility.
- If migration fails after partial progress, stop and inspect `alembic_version`,
  table creation, constraints and logs before retrying.

## Verification

After approval and migration:

```powershell
Set-Location backend
..\.venv\Scripts\python.exe -m alembic current
..\.venv\Scripts\python.exe -m alembic check
```

The migration command, when separately approved, would be:

```powershell
Set-Location backend
..\.venv\Scripts\python.exe -m alembic upgrade head
```

Then start the FastAPI API against Supabase and verify `/health` and `/ready`,
create isolated synthetic rows through the application workflow, and read them
back through the API and read-only SQL. No unrelated sample data will be
inserted.

## Execution status

No production migration has been approved or executed. The effective local URL
was not verified against the Supabase project, so connection verification is
incomplete. Obtain explicit approval before any production migration.
