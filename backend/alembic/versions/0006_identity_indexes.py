"""Global email uniqueness and an analytics index.

Revision ID: 0006_identity_indexes
Revises: 0005_reporting_schema_alignment

Why this migration exists
-------------------------
``POST /auth/login`` identifies an account by email address alone. Before this
migration, email was unique only *within* an organisation
(``uq_user_org_email``), so two tenants could each own ``admin@example.com``.
The login query then returned an arbitrary row, which meant one tenant's user
could be silently shadowed by another tenant's user with the same address.

Revision ``0001`` builds the schema from ``Base.metadata`` rather than from
explicit DDL, so on a fresh database the indexes below already exist. Every
statement here is therefore idempotent: it upgrades existing installations
without failing on databases that were created from the current models. See
docs/ENGINEERING_DECISIONS.md (ADR-004) for the migration-history constraint.

If a database already contains case-insensitive duplicate addresses this
migration stops instead of guessing which account to keep: an operator must
resolve the conflict first.
"""

import sqlalchemy as sa
from alembic import op

revision = "0006_identity_indexes"
down_revision = "0005_reporting_schema_alignment"
branch_labels = None
depends_on = None


def _duplicate_emails(connection):
    return connection.execute(
        sa.text(
            """
            SELECT lower(email) AS normalised_email, COUNT(*) AS accounts
            FROM users
            GROUP BY lower(email)
            HAVING COUNT(*) > 1
            """
        )
    ).all()


def upgrade():
    connection = op.get_bind()

    duplicates = _duplicate_emails(connection)
    if duplicates:
        detail = ", ".join(
            f"{row.normalised_email} ({row.accounts} accounts)" for row in duplicates[:5]
        )
        raise RuntimeError(
            "Migration stopped: email addresses must be unique across all "
            f"organisations, but duplicates exist for: {detail}. "
            "Merge or rename those accounts, then retry."
        )

    # Normalise stored addresses so the functional index is meaningful and
    # logins behave consistently regardless of how the address was typed.
    connection.execute(sa.text("UPDATE users SET email = lower(email)"))

    # ``IF NOT EXISTS`` keeps this revision safe whether the objects were
    # created here or by the metadata-driven baseline in ``0001``.
    connection.execute(
        sa.text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_user_email_lower "
            "ON users (lower(email))"
        )
    )
    connection.execute(
        sa.text(
            "CREATE INDEX IF NOT EXISTS ix_report_submissions_org_status "
            "ON report_submissions (organization_id, submission_status)"
        )
    )


def downgrade():
    connection = op.get_bind()
    connection.execute(
        sa.text("DROP INDEX IF EXISTS ix_report_submissions_org_status")
    )
    connection.execute(sa.text("DROP INDEX IF EXISTS uq_user_email_lower"))
    # Email casing is intentionally not restored: the original formatting is
    # not recoverable, and lower-case addresses remain valid for login.
