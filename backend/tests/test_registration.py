from app.models import AuditLog, Organization, User
from sqlalchemy import func


def registration_payload(**overrides):
    return {
        "organization_name": "Acme Portfolio",
        "full_name": "Avery Owner",
        "email": "Avery@Example.com",
        "password": "Secure-Registration-123!",
        **overrides,
    }


def test_registration_creates_admin_organization_and_session(client, db_session_factory):
    response = client.post(
        "/api/v1/auth/register",
        json=registration_payload(),
    )

    assert response.status_code == 201
    access_token = response.json()["access_token"]
    headers = {"Authorization": f"Bearer {access_token}"}

    current_user = client.get("/api/v1/auth/me", headers=headers)
    organization = client.get("/api/v1/organizations/me", headers=headers)

    assert current_user.status_code == 200
    assert current_user.json()["email"] == "avery@example.com"
    assert current_user.json()["role"] == "admin"
    assert organization.status_code == 200
    assert organization.json()["name"] == "Acme Portfolio"
    assert organization.json()["slug"].startswith("acme-portfolio-")

    with db_session_factory() as db:
        registration_event = (
            db.query(AuditLog)
            .filter(AuditLog.organization_id == organization.json()["id"])
            .one()
        )
        assert registration_event.action == "organization_registered"

    login = client.post(
        "/api/v1/auth/login",
        json={
            "email": "avery@example.com",
            "password": "Secure-Registration-123!",
        },
    )
    assert login.status_code == 200


def test_registration_duplicate_email_is_case_insensitive_and_atomic(
    client, db_session_factory
):
    with db_session_factory() as db:
        organization_count = db.query(func.count(Organization.id)).scalar()
        user_count = db.query(func.count(User.id)).scalar()
        audit_count = db.query(func.count(AuditLog.id)).scalar()

    response = client.post(
        "/api/v1/auth/register",
        json=registration_payload(email="ADMIN@EXAMPLE.COM"),
    )

    assert response.status_code == 409
    with db_session_factory() as db:
        assert db.query(func.count(Organization.id)).scalar() == organization_count
        assert db.query(func.count(User.id)).scalar() == user_count
        assert db.query(func.count(AuditLog.id)).scalar() == audit_count


def test_registration_validates_password_and_required_names(client):
    short_password = client.post(
        "/api/v1/auth/register",
        json=registration_payload(password="short"),
    )
    whitespace_name = client.post(
        "/api/v1/auth/register",
        json=registration_payload(organization_name="   "),
    )

    assert short_password.status_code == 422
    assert whitespace_name.status_code == 422
