# Supabase Database Inventory

Date: 2026-12-07
Project: `emvlymfedwcnbuxjwojx`
Project name: `PortfolioPulse`
Region: `ap-northeast-1`
Database: PostgreSQL 17.12.0.002
Project status: `ACTIVE_HEALTHY`
Project URL: `https://emvlymfedwcnbuxjwojx.supabase.co`

## Scope

This inventory was collected through the authenticated, read-only Supabase MCP
endpoint:

`https://mcp.supabase.com/mcp?project_ref=emvlymfedwcnbuxjwojx&read_only=true`

No database write, migration or DDL operation was performed.

## Application schema

The `public` schema has **no application tables**.

The Supabase migration-list operation returned no migrations, and a read-only
catalogue query found no application relations in `public`.

PortfolioPulse tables do not yet exist in the remote database.

## Platform schemas

The database contains Supabase platform objects in addition to `public`.

| Schema | Observed objects | Purpose |
| --- | --- | --- |
| `auth` | GoTrue identity/auth tables and migration table | Supabase Auth platform data |
| `storage` | Buckets, objects and multipart upload tables | Supabase Storage platform data |
| `realtime` | Messages and subscription tables | Supabase Realtime platform data |
| `vault` | Secrets table and decrypted-secrets view | Supabase Vault |
| `extensions` | Extension views such as `pg_stat_statements` | Extension objects |

No `public` RLS policies were found.

## Relevant database roles

| Role | Login | Bypass RLS | Notes |
| --- | --- | --- | --- |
| `anon` | No | No | Public anonymous API role |
| `authenticated` | No | No | Authenticated API role |
| `authenticator` | Yes | No | PostgREST/connection broker role |
| `postgres` | Yes | Yes | Supabase PostgreSQL administrative role |
| `service_role` | No | Yes | Privileged API role; must never reach the frontend |
| `supabase_admin` | Yes | Yes | Supabase administrative role |
| `supabase_read_only_user` | Yes | Yes | MCP/read-only role |

The remote application will not use Supabase Auth in this project; PortfolioPulse
has its own JWT and password system.

## Extensions

Relevant installed extensions include:

- `pgcrypto 1.3`
- `uuid-ossp 1.1`
- `pg_stat_statements 1.11`
- `plpgsql 1.0`
- `supabase_vault 0.3.2`

Other Supabase/PostgreSQL extensions are available but not installed.

## Advisor findings

Security, performance and health checks all completed with no findings.
This result does not establish application-level readiness because the
PortfolioPulse tables do not exist yet.
