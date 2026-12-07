# Security controls and limitations

Implemented: Argon2 password hashing, signed expiring JWTs, role dependencies, tenant-scoped record queries, PostgreSQL composite tenant foreign keys, parameterised SQLAlchemy queries, request schema validation, upload size and extension limits, no stack traces in client errors, configurable CORS, and environment-aware configuration validation. Admins configure templates, periods, companies, submitter accounts, and final report decisions; analysts can upload and review; company submitters are bound to one company; viewers cannot upload or decide reports. Company submitters can read their own unassociated failed submissions, but cannot replay or inspect another company's submission.

In production, `ENVIRONMENT=production` is required. Startup rejects missing or known-default JWT secrets, secrets that are not exactly 64 hexadecimal characters (a 32-byte key), missing or non-PostgreSQL database URLs, the local development database password, absent or non-HTTPS CORS origins, demo passwords, and demo-seeding opt-in. Configuration errors identify setting names or requirements only and do not echo secret values. The checked-in `.env.example` and Compose setup are development-only.

Demo data is not created during application startup. The seed command requires `ENVIRONMENT=development` and explicit `ENABLE_DEMO_SEEDING=true`; production configuration rejects that flag. Existing demo accounts are not recreated or given new password hashes by a repeated seed.

Additional controls added during the engineering audit:

- **Global email uniqueness.** Login resolves an account by email alone, so email is unique across the whole installation through a case-insensitive unique index (`uq_user_email_lower`). Before this, two tenants could each hold `admin@example.com` and one account could silently shadow the other.
- **Separation of duties.** A user who uploaded a submission cannot review it. Decision authority stays with `admin`, because blocking the uploader from deciding would deadlock any organisation that has only one admin (see ADR-006).
- **Idempotent replay is tenant-safe.** A byte-identical retry returns the original submission only to a caller allowed to see it; a company submitter cannot use a checksum to probe another company's upload.
- **Database outages are `503`, not `401`.** Authentication distinguishes an unavailable database from an invalid token.
- **Constraint violations are `409`, not `500`.** A global exception handler converts an unforeseen `IntegrityError` into a conflict response.

Limitations: no refresh-token rotation, MFA, password reset workflow, rate limiting, malware scanning, external penetration test or formal security audit. These checks do not make the application production-certified; deployment infrastructure, operational controls and independent security review remain necessary.
