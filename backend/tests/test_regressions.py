"""Regression tests for defects found during the engineering audit.

Each test encodes the *intended* behaviour for a defect that was reproduced
against the original code. Naming convention:
``test_<area>_<defect>_<expected_behaviour>``.
"""

import csv
import io
from datetime import UTC, datetime, timedelta

import jwt
import pytest
from app.core.config import settings
from app.models import Organization, User
from app.security import hash_password
from sqlalchemy.exc import IntegrityError

COLUMNS = [
    "company_identifier",
    "reporting_year",
    "reporting_month",
    "revenue",
    "expenses",
    "customer_count",
    "new_customers",
    "employee_count",
    "cash_balance",
]


def _csv_bytes(rows, columns=None):
    columns = columns or COLUMNS
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=columns, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    return output.getvalue().encode()


def _row(identifier="ACME-1", year=2026, month=1, **overrides):
    values = {
        "company_identifier": identifier,
        "reporting_year": str(year),
        "reporting_month": str(month),
        "revenue": "100",
        "expenses": "40",
        "customer_count": "5",
        "new_customers": "1",
        "employee_count": "2",
        "cash_balance": "30",
    }
    values.update(overrides)
    return values


def login_headers(client, email="admin@example.com", password="TestPassword123!"):
    response = client.post(
        "/api/v1/auth/login", json={"email": email, "password": password}
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def upload(client, headers, content, filename="metrics.csv", data=None):
    return client.post(
        "/api/v1/reports/upload",
        headers=headers,
        data=data or {},
        files={"file": (filename, content, "text/csv")},
    )


def create_company(client, headers, identifier="ACME-1", name="Acme One"):
    return client.post(
        "/api/v1/companies",
        headers=headers,
        json={"identifier": identifier, "name": name, "industry": "SaaS"},
    )


def create_period(client, headers, year=2026, month=1, template_id=None):
    payload = {"year": year, "month": month}
    if template_id:
        payload["template_id"] = template_id
    return client.post("/api/v1/reporting-periods", headers=headers, json=payload)


def create_submitter(client, headers, company_id, email, password="CompanySubmitter123!"):
    return client.post(
        f"/api/v1/companies/{company_id}/submitters",
        headers=headers,
        json={"full_name": "Company Submitter", "email": email, "password": password},
    )


# ---------------------------------------------------------------------------
# Company identity handling
# ---------------------------------------------------------------------------


def test_company_identifier_case_collision_returns_conflict_not_server_error(client):
    headers = login_headers(client)
    first = create_company(client, headers, "CASE-1", "Case One")
    assert first.status_code == 201

    second = create_company(client, headers, "case-1", "Case One Duplicate")
    assert second.status_code == 409, second.text
    assert second.json()["detail"] == "Company identifier already exists"


def test_company_identifier_is_normalised_so_lookup_matches_the_csv(client):
    headers = login_headers(client)
    created = create_company(client, headers, "  MIXED-Case  ", "Mixed Case")
    assert created.status_code == 201
    assert created.json()["identifier"] == "MIXED-CASE"


def test_company_update_rejects_a_duplicate_identifier(client):
    headers = login_headers(client)
    create_company(client, headers, "UPD-A", "Update A")
    second = create_company(client, headers, "UPD-B", "Update B").json()

    response = client.patch(
        f"/api/v1/companies/{second['id']}",
        headers=headers,
        json={"identifier": "UPD-A", "name": "Update B", "industry": "SaaS"},
    )
    assert response.status_code == 409, response.text


# ---------------------------------------------------------------------------
# CSV ingestion correctness
# ---------------------------------------------------------------------------


def test_csv_metric_column_order_follows_the_template_not_a_fixed_list(client):
    """A template may order metrics differently from the built-in default."""
    headers = login_headers(client)
    template = client.post(
        "/api/v1/reporting-templates",
        headers=headers,
        json={
            "name": "Cash First",
            "description": "Cash balance is the primary metric",
            "metrics": [
                {
                    "metric_key": "cash_balance",
                    "label": "Cash",
                    "data_type": "decimal",
                    "unit": "currency",
                    "is_required": True,
                    "minimum_value": 0,
                    "sort_order": 0,
                },
                {
                    "metric_key": "revenue",
                    "label": "Revenue",
                    "data_type": "decimal",
                    "unit": "currency",
                    "is_required": True,
                    "minimum_value": 0,
                    "sort_order": 1,
                },
            ],
        },
    )
    assert template.status_code == 201, template.text
    template_id = template.json()["id"]
    assert create_period(client, headers, template_id=template_id).status_code == 200
    assert create_company(client, headers, "ORDER-1", "Order One").status_code == 201

    columns = [
        "company_identifier",
        "reporting_year",
        "reporting_month",
        "cash_balance",
        "revenue",
    ]
    content = _csv_bytes(
        [
            {
                "company_identifier": "ORDER-1",
                "reporting_year": "2026",
                "reporting_month": "1",
                "cash_balance": "30",
                "revenue": "100",
            }
        ],
        columns=columns,
    )
    response = upload(client, headers, content, data={"template_id": template_id})
    assert response.status_code == 200, response.text
    assert response.json()["valid_rows"] == 1


def test_csv_header_only_upload_is_rejected_as_empty(client):
    headers = login_headers(client)
    create_company(client, headers)
    create_period(client, headers)

    response = upload(client, headers, (",".join(COLUMNS) + "\n").encode())
    assert response.status_code == 422, response.text
    assert response.json()["status"] == "validation_failed"
    assert {error["rule"] for error in response.json()["errors"]} == {"empty_rows"}


def test_csv_blank_rows_only_upload_is_rejected_as_empty(client):
    headers = login_headers(client)
    create_company(client, headers)
    create_period(client, headers)

    content = (",".join(COLUMNS) + "\n" + "," * (len(COLUMNS) - 1) + "\n").encode()
    response = upload(client, headers, content)
    assert response.status_code == 422, response.text
    assert {error["rule"] for error in response.json()["errors"]} == {"empty_rows"}


def test_csv_decimal_beyond_storage_precision_is_a_validation_error(client):
    headers = login_headers(client)
    create_company(client, headers)
    create_period(client, headers)

    response = upload(
        client, headers, _csv_bytes([_row(revenue="100000000000000000000")])
    )
    assert response.status_code == 422, response.text
    assert any(error["rule"] == "out_of_range" for error in response.json()["errors"])


def test_csv_integer_beyond_storage_range_is_a_validation_error(client):
    headers = login_headers(client)
    create_company(client, headers)
    create_period(client, headers)

    response = upload(
        client,
        headers,
        _csv_bytes(
            [_row(customer_count="99999999999999999999", new_customers="1")]
        ),
    )
    assert response.status_code == 422, response.text
    assert any(error["rule"] == "out_of_range" for error in response.json()["errors"])


def test_csv_negative_metric_is_rejected_even_without_a_template_minimum(client):
    headers = login_headers(client)
    template = client.post(
        "/api/v1/reporting-templates",
        headers=headers,
        json={
            "name": "No Minimum",
            "metrics": [
                {
                    "metric_key": "revenue",
                    "label": "Revenue",
                    "data_type": "decimal",
                    "unit": "currency",
                    "is_required": True,
                    "minimum_value": None,
                    "sort_order": 0,
                }
            ],
        },
    )
    assert template.status_code == 201, template.text
    template_id = template.json()["id"]
    create_period(client, headers, template_id=template_id)
    create_company(client, headers, "NEG-1", "Negative One")

    response = upload(
        client,
        headers,
        _csv_bytes(
            [
                {
                    "company_identifier": "NEG-1",
                    "reporting_year": "2026",
                    "reporting_month": "1",
                    "revenue": "-5",
                }
            ],
            columns=[
                "company_identifier",
                "reporting_year",
                "reporting_month",
                "revenue",
            ],
        ),
        data={"template_id": template_id},
    )
    assert response.status_code == 422, response.text
    assert {error["rule"] for error in response.json()["errors"]} == {"below_minimum"}


def test_csv_header_whitespace_is_tolerated(client):
    headers = login_headers(client)
    create_company(client, headers)
    create_period(client, headers)

    padded = [f" {column}" for column in COLUMNS]
    output = io.StringIO()
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(padded)
    writer.writerow(["ACME-1", "2026", "1", "100", "40", "5", "1", "2", "30"])

    response = upload(client, headers, output.getvalue().encode())
    assert response.status_code == 200, response.text
    assert response.json()["valid_rows"] == 1


def test_csv_non_utf8_upload_reports_encoding_issue(client):
    headers = login_headers(client)
    create_company(client, headers)
    create_period(client, headers)

    response = upload(client, headers, "company_identifier\n\xff\n".encode("latin-1"))
    assert response.status_code == 422, response.text
    assert response.json()["errors"][0]["rule"] == "encoding"


def test_upload_rejects_non_csv_extension_and_oversized_payload(client):
    headers = login_headers(client)
    create_company(client, headers)
    create_period(client, headers)
    content = _csv_bytes([_row()])

    wrong_type = upload(client, headers, content, filename="metrics.txt")
    assert wrong_type.status_code == 400
    assert "csv" in wrong_type.json()["detail"].lower()

    oversized = b"a" * (settings.max_upload_bytes + 1)
    too_big = upload(client, headers, oversized)
    assert too_big.status_code == 400
    assert "maximum size" in too_big.json()["detail"].lower()


# ---------------------------------------------------------------------------
# Authentication and identity
# ---------------------------------------------------------------------------


def test_expired_token_is_rejected(client):
    headers = login_headers(client)
    user_id = client.get("/api/v1/auth/me", headers=headers).json()["id"]

    expired = jwt.encode(
        {
            "sub": user_id,
            "org": "irrelevant",
            "role": "admin",
            "exp": datetime.now(UTC) - timedelta(minutes=5),
        },
        settings.secret_key,
        algorithm="HS256",
    )
    response = client.get(
        "/api/v1/auth/me", headers={"Authorization": f"Bearer {expired}"}
    )
    assert response.status_code == 401


def test_login_is_case_insensitive_for_the_stored_email(client):
    headers = login_headers(client)
    company = create_company(client, headers, "CASE-MAIL", "Case Mail").json()
    assert (
        create_submitter(
            client, headers, company["id"], "Case.User@Example.com"
        ).status_code
        == 201
    )

    for email in ("case.user@example.com", "CASE.USER@EXAMPLE.COM"):
        response = client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "CompanySubmitter123!"},
        )
        assert response.status_code == 200, (email, response.text)


def test_database_rejects_an_email_used_by_another_organisation(
    client, db_session_factory
):
    """Email identifies one account globally, because login has no tenant input."""
    with db_session_factory() as db:
        organization = Organization(name="Second Org", slug="second-org")
        db.add(organization)
        db.flush()
        db.add(
            User(
                organization_id=organization.id,
                full_name="Second Org Admin",
                email="ADMIN@EXAMPLE.COM",
                password_hash=hash_password("SecondOrgPassword123!"),
                role="admin",
            )
        )
        with pytest.raises(IntegrityError):
            db.flush()
        db.rollback()


def test_company_submitter_email_cannot_reuse_an_existing_account(client):
    headers = login_headers(client)
    company = create_company(client, headers, "SUBMIT-X", "Submitter X").json()

    response = create_submitter(
        client, headers, company["id"], "analyst@portfoliopulse.example.com"
    )
    assert response.status_code == 409, response.text


def test_admin_can_create_a_company_submitter_bound_to_one_company(client):
    headers = login_headers(client)
    company = create_company(client, headers, "BOUND-1", "Bound One").json()

    response = create_submitter(client, headers, company["id"], "bound@example.com")
    assert response.status_code == 201, response.text
    assert response.json()["company_id"] == company["id"]

    submitter = login_headers(client, "bound@example.com", "CompanySubmitter123!")
    me = client.get("/api/v1/auth/me", headers=submitter).json()
    assert me["role"] == "company_submitter"
    assert me["company_id"] == company["id"]


# ---------------------------------------------------------------------------
# Submission lifecycle and separation of duties
# ---------------------------------------------------------------------------


def test_submitter_cannot_review_their_own_submission(client):
    headers = login_headers(client)
    create_company(client, headers)
    create_period(client, headers)
    uploaded = upload(client, headers, _csv_bytes([_row()]))
    assert uploaded.status_code == 200, uploaded.text
    submission_id = uploaded.json()["submission_id"]

    reviewed = client.post(
        f"/api/v1/reports/{submission_id}/review",
        headers=headers,
        json={"comment": "Self review"},
    )
    assert reviewed.status_code == 409, reviewed.text
    assert "uploaded" in reviewed.json()["detail"]


def test_admin_may_decide_a_submission_they_uploaded_once_someone_else_reviewed(client):
    """Only review is separated: a lone admin must still be able to approve.

    Decision authority belongs to ``admin`` alone. If the uploader were also
    barred from deciding, an organisation with one admin could never approve
    anything, which is a functional deadlock rather than a control.
    """
    admin = login_headers(client)
    create_company(client, admin)
    create_period(client, admin)
    submission_id = upload(client, admin, _csv_bytes([_row()])).json()["submission_id"]

    analyst = login_headers(
        client, "analyst@portfoliopulse.example.com", "ChangeMe123!"
    )
    assert (
        client.post(
            f"/api/v1/reports/{submission_id}/review",
            headers=analyst,
            json={"comment": "Checked"},
        ).status_code
        == 200
    )
    decision = client.post(
        f"/api/v1/reports/{submission_id}/decision",
        headers=admin,
        json={"decision": "approved", "reason": "Approved"},
    )
    assert decision.status_code == 200, decision.text


def test_complete_approved_workflow_uses_separate_actors(client):
    admin = login_headers(client)
    analyst = login_headers(
        client, "analyst@portfoliopulse.example.com", "ChangeMe123!"
    )
    create_company(client, admin)
    create_period(client, admin)
    submission_id = upload(client, admin, _csv_bytes([_row()])).json()["submission_id"]

    assert (
        client.post(
            f"/api/v1/reports/{submission_id}/review",
            headers=analyst,
            json={"comment": "Checked against source"},
        ).status_code
        == 200
    )
    decision = client.post(
        f"/api/v1/reports/{submission_id}/decision",
        headers=admin,
        json={"decision": "approved", "reason": "Accepted"},
    )
    assert decision.status_code == 200, decision.text
    overview = client.get("/api/v1/analytics/portfolio/overview", headers=admin).json()
    assert overview["total_revenue"] == "100.00"


def test_rejected_submission_never_appears_in_analytics(client):
    headers = login_headers(client)
    analyst = login_headers(
        client, "analyst@portfoliopulse.example.com", "ChangeMe123!"
    )
    create_company(client, headers)
    create_period(client, headers)
    submission_id = upload(client, headers, _csv_bytes([_row()])).json()["submission_id"]

    assert (
        client.post(
            f"/api/v1/reports/{submission_id}/review",
            headers=analyst,
            json={"comment": "Checked"},
        ).status_code
        == 200
    )
    decision = client.post(
        f"/api/v1/reports/{submission_id}/decision",
        headers=headers,
        json={"decision": "rejected", "reason": "Synthetic figures do not reconcile"},
    )
    assert decision.status_code == 200, decision.text

    overview = client.get("/api/v1/analytics/portfolio/overview", headers=headers).json()
    assert overview["total_revenue"] is None
    assert overview["total_customers"] is None


def test_duplicate_upload_race_returns_the_original_submission(client, monkeypatch):
    """A concurrent identical upload must be idempotent, not a 500."""
    headers = login_headers(client)
    create_company(client, headers)
    create_period(client, headers)
    content = _csv_bytes([_row()])

    first = upload(client, headers, content)
    assert first.status_code == 200
    first_id = first.json()["submission_id"]

    from app import processing

    original = processing._find_replay_submission
    calls = {"count": 0}

    def racing_lookup(db, organization_id, digest):
        # Simulate the window between the checksum read and the insert commit.
        calls["count"] += 1
        if calls["count"] == 1:
            return None
        return original(db, organization_id, digest)

    monkeypatch.setattr(processing, "_find_replay_submission", racing_lookup)
    replay = upload(client, headers, content)
    assert replay.status_code == 200, replay.text
    assert replay.json()["idempotent_replay"] is True
    assert replay.json()["submission_id"] == first_id


# ---------------------------------------------------------------------------
# Analytics and API consistency
# ---------------------------------------------------------------------------


def test_portfolio_analytics_are_not_available_to_company_submitters(client):
    headers = login_headers(client)
    company = create_company(client, headers, "SUB-AN", "Submitter Analytics").json()
    create_period(client, headers)
    assert create_submitter(
        client, headers, company["id"], "submitter-analytics@example.com"
    ).status_code == 201

    submitter = login_headers(
        client, "submitter-analytics@example.com", "CompanySubmitter123!"
    )
    assert (
        client.get("/api/v1/analytics/portfolio/overview", headers=submitter).status_code
        == 403
    )
    own = client.get(
        f"/api/v1/analytics/companies/{company['id']}/overview", headers=submitter
    )
    assert own.status_code == 200


def test_company_create_returns_created(client):
    headers = login_headers(client)
    response = create_company(client, headers, "CREATED-1", "Created Co")
    assert response.status_code == 201, response.text
