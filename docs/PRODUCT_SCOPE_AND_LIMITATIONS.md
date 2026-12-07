# Product scope and limitations

## What PortfolioPulse is

A multi-tenant reporting workspace for a small portfolio of companies. An
administrator defines a metric template and monthly reporting periods. Companies
submit monthly CSV files. Analysts review them. Admins approve or reject.
Approved figures roll up into portfolio and per-company analytics.

## Who it is for

An analyst or operations team that currently collects monthly numbers by email
or spreadsheet and wants validation, an audit trail, and a single approved
source of truth. It is not an accounting system, a BI platform, or a
forecasting tool.

## In scope (implemented and tested)

- Multi-tenant organisations, users, and roles (admin, analyst, company
  submitter, viewer).
- Versioned reporting templates with required/optional metrics and ordering.
- Monthly reporting periods bound to a template version.
- CSV upload with deterministic row-level validation and stable error codes.
- Idempotent re-upload; correction/resubmission history.
- Review → approve/reject lifecycle with separation of duties and an event log.
- Approved-only analytics: portfolio overview, company overview, trend series.
- Audit log and processing logs.
- Demo seed for local development.

## Explicitly out of scope (does not exist)

| Capability | Status |
|---|---|
| Email delivery / notifications | Not implemented |
| Scheduled or background ingestion | Not implemented; uploads are synchronous |
| Excel or PDF import/export | Not implemented |
| Drag-and-drop mapping of arbitrary CSV columns | Not implemented |
| Forecasting, budgeting, variance analysis | Not implemented |
| External identity provider / SSO | Not implemented |
| Billing / subscriptions | Not implemented |
| Mobile application | Not implemented |
| Public API keys or webhooks | Not implemented |

## Known limitations (accept, fix, or disclose)

### Correctness and data

1. **Migration history is metadata-driven.** `0001` calls
   `Base.metadata.create_all`, so a fresh database gets today's models and the
   chain cannot faithfully upgrade a database from an older release. Fresh
   creation is proven in CI; historical upgrade is not. Fix before first
   production release (ADR-004).
2. **Period status is not enforced.** `reporting_periods.status` exists but no
   code path closes a period. Late edits to a closed month are possible.
3. **Flows vs snapshots are reported together.** Portfolio totals are
   latest-per-company; company totals sum flows across periods. The response
   labels this, but a consumer that ignores the labels can still compare
   mismatched periods.
4. **Template rebinding is manual.** Superseding a template deactivates the old
   version; existing periods keep their old `template_id`, which is correct for
   history but means a period must be recreated to use the new version.
5. **Default template resolution ignores inactive templates** (ISS-014). The UI
   passes the period's template explicitly; direct API clients must too.

### Security

6. No login rate limiting, token revocation, refresh rotation, password reset,
   or MFA (ISS-011).
7. Authorisation is hand-written per route and sampled in tests, not proven
   exhaustively.
8. No malware scanning of uploads; no CSV-injection sanitisation for exports
   (there is no export today).
9. No field-level encryption; database access implies data access.

### Operations

10. Single process; no queue, cache, or read replica.
11. No structured logging, metrics, or alerting shipped.
12. No backup/restore automation or disaster-recovery drill.
13. Migrations run on container start, which is unsafe with multiple replicas.

### Testing

14. 89% line coverage; `processing.py` is 79%. The uncovered branches are
    individual validation rules (ISS-010).
15. Concurrency is covered by one mocked race, not by a real parallel load test.
16. No browser automation for the Streamlit UI.

## Claims this project does **not** make

- It is not production-ready or security-certified.
- It has not been used by real companies; all data is synthetic.
- It has no measured performance, scale, or uptime figures.
- It has no external review or penetration test.
- Numbers from a demo do not demonstrate business impact.

## Good next steps, in order

1. Rewrite the Alembic baseline as explicit DDL; add an upgrade test from a
   frozen older schema.
2. Rate limiting and token revocation.
3. Enforce period closure (`status` → `closed` blocks uploads/approvals).
4. Table-driven tests for every validation rule.
5. Structured logging + request IDs.
6. A one-command setup that creates `.env` and the `_test` database.
