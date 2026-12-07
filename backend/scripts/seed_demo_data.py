"""Seed a synthetic demonstration tenant.

This script is development-only and idempotent: running it twice leaves the
same organisation, users, companies and reporting periods behind. It refuses
to run unless ``ENVIRONMENT=development`` *and* ``ENABLE_DEMO_SEEDING=true``
are both set, so it can never populate a production database by accident.
"""

import calendar
from datetime import date

from app.core.config import settings
from app.db.session import SessionLocal
from app.demo_accounts import DEMO_ORGANIZATION_SLUG, migrate_demo_account_emails
from app.models import Company, Organization, ReportingPeriod, User
from app.reporting_templates import ensure_default_template
from app.security import hash_password
from sqlalchemy import select

COMPANIES = [
    ("ACME-001", "Acme Cloud", "SaaS"),
    ("FIN-002", "Northstar Finance", "Fintech"),
    ("LOG-003", "SwiftRoute Logistics", "Logistics"),
    ("HLT-004", "WellSpring Digital", "Healthcare technology"),
    ("ENG-005", "Gridwise Energy", "Energy technology"),
    ("ENT-006", "Meridian Systems", "Enterprise software"),
    ("SAS-007", "Orbit Metrics", "SaaS"),
    ("FIN-008", "CedarPay", "Fintech"),
    ("LOG-009", "ParcelPilot", "Logistics"),
    ("HLT-010", "PulseCare", "Healthcare technology"),
]

DEMO_USERS = [
    ("admin", "admin@portfoliopulse.example.com", "Demo Administrator"),
    ("analyst", "analyst@portfoliopulse.example.com", "Demo Analyst"),
    ("viewer", "viewer@portfoliopulse.example.com", "Demo Viewer"),
]


def ensure_demo_seeding_allowed() -> None:
    if settings.environment != "development":
        raise RuntimeError("Demo seeding is available only in development.")
    if not settings.enable_demo_seeding:
        raise RuntimeError(
            "Demo seeding is disabled. Set ENABLE_DEMO_SEEDING=true explicitly."
        )


def seed_organisation(db) -> Organization:
    org = db.scalar(
        select(Organization).where(Organization.slug == DEMO_ORGANIZATION_SLUG)
    )
    if org is None:
        org = Organization(
            name="Demo Portfolio Organisation",
            slug=DEMO_ORGANIZATION_SLUG,
            description="Synthetic demonstration tenant",
        )
        db.add(org)
        db.flush()
    return org


def seed_users(db, org: Organization) -> None:
    for role, email, name in DEMO_USERS:
        existing = db.scalar(
            select(User).where(
                User.organization_id == org.id,
                User.email == email,
            )
        )
        if existing is None:
            db.add(
                User(
                    organization_id=org.id,
                    full_name=name,
                    email=email,
                    password_hash=hash_password(settings.demo_password),
                    role=role,
                )
            )
    db.flush()


def seed_companies(db, org: Organization) -> None:
    for identifier, name, industry in COMPANIES:
        existing = db.scalar(
            select(Company).where(
                Company.organization_id == org.id,
                Company.identifier == identifier,
            )
        )
        if existing is None:
            db.add(
                Company(
                    organization_id=org.id,
                    identifier=identifier,
                    slug=identifier.lower(),
                    name=name,
                    industry=industry,
                )
            )
    db.flush()


def seed_periods(db, org: Organization, template_id: str) -> None:
    for year in (2025, 2026):
        for month in range(1, 13):
            existing = db.scalar(
                select(ReportingPeriod).where(
                    ReportingPeriod.organization_id == org.id,
                    ReportingPeriod.year == year,
                    ReportingPeriod.month == month,
                )
            )
            if existing is not None:
                continue
            db.add(
                ReportingPeriod(
                    organization_id=org.id,
                    template_id=template_id,
                    year=year,
                    month=month,
                    start_date=date(year, month, 1),
                    end_date=date(
                        year, month, calendar.monthrange(year, month)[1]
                    ),
                )
            )
    db.flush()


def main() -> None:
    ensure_demo_seeding_allowed()
    db = SessionLocal()
    try:
        migrate_demo_account_emails(db.connection())
        org = seed_organisation(db)
        seed_users(db, org)
        template = ensure_default_template(db, org)
        seed_companies(db, org)
        seed_periods(db, org, template.id)
        db.commit()
        print("Demo organisation, users, companies and reporting periods are ready.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
