# Remediation roadmap

Phases are ordered by risk reduced per unit of effort. Status reflects
2026-12-07.

## P0 — Stop the bleeding (complete)

| Item | Why first | Status |
|---|---|---|
| Make `ruff check .` pass | CI was red on every push; a red build hides real regressions | Done |
| Fix stale verification claims | The project's own evidence document was false | Done |
| Correct the production secret rule | Docs and code disagreed on a security control | Done |
| Global email uniqueness (ISS-004) | Cross-tenant account shadowing is a login-integrity bug | Done (migration `0006`) |
| Separation of duties (ISS-003) | Self-certification defeats the review workflow | Done |
| 500s → correct 4xx (ISS-005, ISS-007, ISS-008) | Server errors on user input erode trust and hide causes | Done |
| Replay disclosure (ISS-006) | Cross-company information leak | Done |
| Empty CSV accepted (ISS-009) | A "reviewable" submission with no data | Done |

## P1 — Make the evidence trustworthy (complete)

| Item | Status |
|---|---|
| Regression test per defect (`test_regressions.py`) | Done — 24 tests |
| PostgreSQL integration tests actually run in CI | Done — service container + env var |
| Fresh-database migration gate in CI | Done — `alembic upgrade head` + `alembic check` |
| Baseline verification document with commands and results | Done |
| Issue register with severity and status | Done |
| Security review with threat model | Done |

## P2 — Before any production exposure

| Item | Effort | Notes |
|---|---|---|
| Rewrite the Alembic baseline as explicit DDL and test an upgrade from a frozen older schema (ADR-004) | L | The largest remaining correctness risk |
| Login rate limiting at the edge | S | Cheapest account-security win |
| Token revocation via `token_version` | M | Invalidate on password change |
| Password reset flow | M | Single-use expiring tokens |
| Enforce reporting-period closure (`status = closed`) | M | Currently decorative |
| Table-driven tests for every validation rule | M | `processing.py` 79% → target 92% |
| `pip-audit` in CI + dependency pinning | S | Supply chain |
| Structured logging with request IDs | M | Operability |

## P3 — Product and scale

| Item | Notes |
|---|---|
| Async ingestion behind a queue | Only when file size or concurrency demands it |
| Pre-aggregated analytics tables | Only after measuring |
| Excel export with CSV-injection escaping | Product decision |
| SSO / OIDC | Enterprise requirement |
| Notification outbox (email/Slack) | Never send mail in the request path |

## What was deliberately *not* done

- **No rewrite of `0001`.** It cannot be validated against a real historical
  database from this workspace; doing it blind would be worse than documenting
  the constraint and adding a CI gate (ADR-004).
- **No new dependency.** Every fix uses the existing stack.
- **No LLM anywhere in the request path.** Validation, arithmetic,
  authorisation, lifecycle and idempotency are deterministic by requirement.
- **No production deployment.** No host, domain, or managed secret store was
  provided, and claiming one would be fabrication.
