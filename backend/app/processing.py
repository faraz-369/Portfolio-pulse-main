"""CSV ingestion: parsing, validation, and persistence.

Design rules that this module must never break:

1. Validation is deterministic. No model, heuristic, or external service can
   decide whether a row is acceptable.
2. An invalid row is never converted into accepted metrics. Partial uploads
   stage the valid rows under a ``validation_failed`` submission, which no
   analytics query will ever read.
3. Every rejection carries a machine-readable ``rule`` and a human-readable
   ``message``, plus the row and column when those exist.
4. Persistence happens in a single transaction. A failure leaves no
   submission, no metric, and no log behind.
"""

import csv
import hashlib
import io
from datetime import UTC, datetime
from decimal import Decimal, InvalidOperation

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.lifecycle import record_submission_event, transition_submission
from app.models import (
    AuditLog,
    Company,
    CompanyMetric,
    ProcessingLog,
    ReportingPeriod,
    ReportingTemplate,
    ReportSubmission,
    User,
)

IDENTITY_COLUMNS = ["company_identifier", "reporting_year", "reporting_month"]
METRIC_KEYS = [
    "revenue",
    "expenses",
    "customer_count",
    "new_customers",
    "employee_count",
    "cash_balance",
]
REQUIRED = IDENTITY_COLUMNS + METRIC_KEYS
DECIMAL_METRICS = {"revenue", "expenses", "cash_balance"}

# Storage limits, mirroring the database column types in app/models.py.
# NUMERIC(18, 2) holds at most 16 integer digits and 2 decimal digits.
MAX_DECIMAL = Decimal("9999999999999999.99")
# SQL INTEGER is signed 32-bit.
MAX_INTEGER = 2**31 - 1

MIN_YEAR = 2000
MAX_YEAR = 2100


def checksum(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _row_count(data: bytes) -> int:
    try:
        rows = csv.reader(io.StringIO(data.decode("utf-8-sig")))
        return max(
            sum(1 for row in rows if row and any(cell.strip() for cell in row)) - 1,
            0,
        )
    except (UnicodeDecodeError, csv.Error):
        return 0


def _issue(row: int, column: str, value, rule: str, message: str) -> dict:
    return {
        "row": row,
        "column": column,
        "value": str(value)[:100],
        "rule": rule,
        "message": message,
    }


def _template_metric_order(template: ReportingTemplate) -> list[str]:
    """Metric keys in the order the template declares them.

    The upload must follow ``sort_order``, not a hard-coded list. A template
    that puts cash balance first therefore expects cash balance first; the
    previous fixed ordering silently rejected valid, template-shaped files.
    """
    ordered = sorted(
        template.metrics, key=lambda metric: (metric.sort_order, metric.metric_key)
    )
    return [metric.metric_key for metric in ordered if metric.metric_key in METRIC_KEYS]


def _parse_metric_value(raw: str, definition) -> Decimal | int:
    """Convert one CSV cell, raising ValueError with a validation rule."""
    if definition.data_type == "decimal":
        try:
            value = Decimal(raw)
        except (InvalidOperation, ArithmeticError) as exc:
            raise ValueError("invalid_type") from exc
        if not value.is_finite():
            raise ValueError("invalid_type")
        try:
            value = value.quantize(Decimal("0.01"))
        except (InvalidOperation, ArithmeticError) as exc:
            raise ValueError("out_of_range") from exc
        numeric_value = value
    else:
        try:
            value = int(raw)
        except (TypeError, ValueError) as exc:
            raise ValueError("invalid_type") from exc
        numeric_value = Decimal(value)
        if abs(value) > MAX_INTEGER:
            raise ValueError("out_of_range")

    if definition.data_type == "decimal" and abs(numeric_value) > MAX_DECIMAL:
        raise ValueError("out_of_range")

    # The domain forbids negative metrics, and the database enforces the same
    # rule. Check it here so the user gets a row-level error instead of a 500.
    minimum = definition.minimum_value
    if minimum is None or minimum < 0:
        minimum = Decimal("0")
    if numeric_value < minimum:
        raise ValueError("below_minimum")
    if definition.maximum_value is not None and numeric_value > definition.maximum_value:
        raise ValueError("above_maximum")
    return value


def _metric_error_message(rule: str, definition) -> str:
    if rule == "out_of_range":
        return (
            f"Value is outside the supported range (maximum {MAX_DECIMAL})"
            if definition.data_type == "decimal"
            else f"Value is outside the supported range (maximum {MAX_INTEGER})"
        )
    if rule == "below_minimum":
        minimum = definition.minimum_value
        return f"Must be at least {minimum if minimum is not None else 0}"
    if rule == "above_maximum":
        return f"Must be at most {definition.maximum_value}"
    return (
        "Must be a valid decimal number"
        if definition.data_type == "decimal"
        else "Must be a whole number"
    )


def parse_and_validate(
    data: bytes,
    org_id: str,
    db: Session,
    template: ReportingTemplate,
) -> tuple[list[dict], list[dict], list[dict]]:
    """Return ``(valid_rows, errors, resolved_contexts)`` for one CSV payload."""
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return (
            [],
            [
                _issue(
                    0,
                    "file",
                    "",
                    "encoding",
                    "CSV must be UTF-8 or UTF-8 with BOM",
                )
            ],
            [],
        )

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        return [], [_issue(0, "file", "", "empty", "CSV is empty")], []

    # Tolerate incidental whitespace around header names, which spreadsheet
    # exports add routinely. Values are left untouched.
    headers = [header.strip() if isinstance(header, str) else "" for header in reader.fieldnames]
    reader.fieldnames = headers

    definitions = {metric.metric_key: metric for metric in template.metrics}
    expected_metrics = _template_metric_order(template)
    required_metrics = {
        metric.metric_key for metric in template.metrics if metric.is_required
    }
    supplied_metrics = headers[len(IDENTITY_COLUMNS) :]
    header_errors = []
    if "" in headers:
        header_errors.append(
            _issue(1, "header", ",".join(headers), "blank_column", "Column names must not be blank")
        )
    if headers[: len(IDENTITY_COLUMNS)] != IDENTITY_COLUMNS:
        header_errors.append(
            _issue(
                1,
                "header",
                ",".join(headers),
                "columns",
                "The first columns must be " + ", ".join(IDENTITY_COLUMNS),
            )
        )
    if len(headers) != len(set(headers)):
        header_errors.append(
            _issue(
                1,
                "header",
                ",".join(headers),
                "duplicate_column",
                "Column names must be unique",
            )
        )
    if any(key not in expected_metrics for key in supplied_metrics):
        header_errors.append(
            _issue(
                1,
                "header",
                ",".join(headers),
                "unknown_column",
                "CSV includes metric columns not defined by the selected template",
            )
        )
    if [key for key in expected_metrics if key in supplied_metrics] != supplied_metrics:
        header_errors.append(
            _issue(
                1,
                "header",
                ",".join(headers),
                "column_order",
                "Metric columns must follow the selected template order: "
                + ", ".join(expected_metrics),
            )
        )
    missing = required_metrics - set(supplied_metrics)
    if missing:
        header_errors.append(
            _issue(
                1,
                "header",
                ",".join(headers),
                "required_columns",
                f"Required template columns are missing: {', '.join(sorted(missing))}",
            )
        )
    if header_errors:
        return [], header_errors, []

    # Company identifiers are matched case-insensitively so that a file
    # exported in lower case still resolves to the registered company.
    companies = {
        company.identifier.strip().upper(): company
        for company in db.scalars(
            select(Company).where(Company.organization_id == org_id)
        ).all()
    }
    valid, errors, seen, resolved_contexts = [], [], set(), []
    data_rows = 0
    for row_number, row in enumerate(reader, start=2):
        values = [value for value in row.values() if isinstance(value, str)]
        if not any(value.strip() for value in values) and None not in row:
            continue
        data_rows += 1
        if None in row or any(value is None for value in row.values()):
            errors.append(
                _issue(
                    row_number,
                    "row",
                    "",
                    "structure",
                    "Row has a different number of values than the header",
                )
            )
            continue

        identity = tuple((row.get(key) or "").strip() for key in IDENTITY_COLUMNS)
        if identity in seen:
            errors.append(
                _issue(
                    row_number,
                    "row",
                    identity,
                    "duplicate_row",
                    "Duplicate company/reporting-period row",
                )
            )
            continue
        seen.add(identity)

        issues = []
        company: Company | None = companies.get(identity[0].upper())
        if not company:
            issues.append(
                (
                    "company_identifier",
                    identity[0],
                    "company_exists",
                    "Company identifier is required and must be registered",
                )
            )

        try:
            year, month = int(identity[1]), int(identity[2])
            if year < MIN_YEAR or year > MAX_YEAR or not 1 <= month <= 12:
                raise ValueError
        except ValueError:
            year, month = 0, 0
            issues.append(
                (
                    "reporting_month",
                    identity[2],
                    "valid_period",
                    "Reporting year/month is invalid",
                )
            )

        metric_values = {}
        for key in supplied_metrics:
            raw = (row.get(key) or "").strip()
            definition = definitions[key]
            if not raw:
                if definition.is_required:
                    issues.append(
                        (
                            key,
                            raw,
                            "required_metric",
                            f"{definition.label} is required by this template",
                        )
                    )
                else:
                    metric_values[key] = None
                continue
            try:
                metric_values[key] = _parse_metric_value(raw, definition)
            except ValueError as exc:
                rule = str(exc) or "invalid_type"
                issues.append(
                    (key, raw, rule, _metric_error_message(rule, definition))
                )

        customers = metric_values.get("customer_count")
        new_customers = metric_values.get("new_customers")
        if (
            isinstance(customers, int)
            and isinstance(new_customers, int)
            and new_customers > customers
        ):
            issues.append(
                (
                    "new_customers",
                    str(new_customers),
                    "new_le_total",
                    "New customers cannot exceed total customers",
                )
            )

        period = None
        if company and year and month:
            period = db.scalar(
                select(ReportingPeriod).where(
                    ReportingPeriod.organization_id == org_id,
                    ReportingPeriod.year == year,
                    ReportingPeriod.month == month,
                )
            )
            if not period:
                issues.append(
                    (
                        "reporting_month",
                        str(month),
                        "period_registered",
                        "Reporting period has not been registered",
                    )
                )
            elif period.template_id != template.id:
                issues.append(
                    (
                        "reporting_month",
                        str(month),
                        "template_period_mismatch",
                        "Selected template does not match the reporting period",
                    )
                )
            else:
                resolved_contexts.append(
                    {"row": row_number, "company": company, "period": period}
                )

        if issues:
            errors.extend(
                _issue(row_number, column, value, rule, message)
                for column, value, rule, message in issues
            )
        else:
            valid.append(
                {
                    "row": row_number,
                    "company": company,
                    "period": period,
                    "metrics": metric_values,
                }
            )

    if data_rows == 0:
        return (
            [],
            [
                _issue(
                    1,
                    "file",
                    "",
                    "empty_rows",
                    "CSV contains a header but no data rows",
                )
            ],
            [],
        )
    return valid, errors, resolved_contexts


def validation_errors_for(
    db: Session, organization_id: str, submission_id: str
) -> list[dict]:
    """Return the stored validation errors for a submission in this tenant."""
    log = db.scalar(
        select(ProcessingLog).where(
            ProcessingLog.organization_id == organization_id,
            ProcessingLog.submission_id == submission_id,
            ProcessingLog.event_type == "validation_errors",
        )
    )
    return log.details_json.get("errors", []) if log and log.details_json else []


def _find_replay_submission(
    db: Session, organization_id: str, digest: str
) -> ReportSubmission | None:
    return db.scalar(
        select(ReportSubmission).where(
            ReportSubmission.organization_id == organization_id,
            ReportSubmission.file_checksum == digest,
        )
    )


def _replay(
    db: Session, submission: ReportSubmission, user: User
) -> tuple[ReportSubmission, list[dict], bool]:
    """Return an existing submission for a byte-identical retry.

    A company submitter may only see a replay of their own company's report or
    of an unassociated report they uploaded themselves. Anyone else in the
    organisation gets an opaque error, so the checksum cannot be used to probe
    for the existence of another company's file.
    """
    if (
        user.role == "company_submitter"
        and submission.company_id != user.company_id
        and submission.submitted_by != user.id
    ):
        raise ValueError("This file checksum is already associated with another submission")
    return (
        submission,
        validation_errors_for(db, user.organization_id, submission.id),
        True,
    )


def ingest(
    data: bytes,
    filename: str,
    user: User,
    db: Session,
    max_bytes: int,
    template_id: str | None = None,
    resubmission_of_id: str | None = None,
    selected_company_id: str | None = None,
    selected_period_id: str | None = None,
) -> tuple[ReportSubmission, list[dict], bool]:
    if len(data) > max_bytes:
        raise ValueError("Upload exceeds configured maximum size")
    if not filename.lower().endswith(".csv"):
        raise ValueError("Only .csv files are accepted")

    organization_id = user.organization_id
    digest = checksum(data)
    existing = _find_replay_submission(db, organization_id, digest)
    if existing is not None:
        return _replay(db, existing, user)

    if template_id:
        template = db.scalar(
            select(ReportingTemplate)
            .options(selectinload(ReportingTemplate.metrics))
            .where(
                ReportingTemplate.id == template_id,
                ReportingTemplate.organization_id == organization_id,
            )
        )
    else:
        active_templates = db.scalars(
            select(ReportingTemplate)
            .options(selectinload(ReportingTemplate.metrics))
            .where(
                ReportingTemplate.organization_id == organization_id,
                ReportingTemplate.is_active.is_(True),
            )
            .order_by(ReportingTemplate.version.desc())
        ).all()
        if len(active_templates) > 1:
            raise ValueError("Select a reporting template for this upload")
        template = active_templates[0] if active_templates else None
    if template is None:
        raise ValueError("A reporting template is required before uploading")

    if bool(selected_company_id) != bool(selected_period_id):
        raise ValueError("Select both a company and reporting period")

    selected_company = None
    selected_period = None
    if selected_company_id and selected_period_id:
        selected_company = db.scalar(
            select(Company).where(
                Company.id == selected_company_id,
                Company.organization_id == organization_id,
                Company.status == "active",
            )
        )
        if (
            selected_company is None
            or (
                user.role == "company_submitter"
                and selected_company.id != user.company_id
            )
        ):
            raise ValueError("Selected company is unavailable")

        selected_period = db.scalar(
            select(ReportingPeriod).where(
                ReportingPeriod.id == selected_period_id,
                ReportingPeriod.organization_id == organization_id,
                ReportingPeriod.status == "open",
            )
        )
        if selected_period is None:
            raise ValueError("Selected reporting period is unavailable")
        if selected_period.template_id != template.id:
            raise ValueError(
                "Selected reporting period does not use this reporting template"
            )

    parent = None
    if resubmission_of_id:
        parent = db.scalar(
            select(ReportSubmission).where(
                ReportSubmission.id == resubmission_of_id,
                ReportSubmission.organization_id == organization_id,
            )
        )
        if not parent:
            raise ValueError("Resubmission source not found in this organisation")
        if parent.submission_status not in {
            "validation_failed",
            "rejected",
            "approved",
            "superseded",
        }:
            raise ValueError("Submission is not eligible for a corrected resubmission")

    submission = ReportSubmission(
        organization_id=organization_id,
        template_id=template.id,
        original_filename=filename[:255],
        file_checksum=digest,
        file_size=len(data),
        submission_status="submitted",
        submitted_by=user.id,
        resubmission_of_id=parent.id if parent else None,
        total_rows=_row_count(data),
    )
    try:
        db.add(submission)
        db.flush()
        record_submission_event(db, submission, user, None, "submitted")
        transition_submission(db, submission, user, "processing")
        valid, errors, resolved_contexts = parse_and_validate(
            data, organization_id, db, template
        )
        if selected_company is not None and selected_period is not None:
            mismatched_contexts = [
                row
                for row in resolved_contexts
                if row["company"].id != selected_company.id
                or row["period"].id != selected_period.id
            ]
            for row in mismatched_contexts:
                if row["company"].id != selected_company.id:
                    errors.append(
                        _issue(
                            row["row"],
                            "company_identifier",
                            row["company"].identifier,
                            "selected_company_mismatch",
                            "CSV company does not match the selected company",
                        )
                    )
                if row["period"].id != selected_period.id:
                    errors.append(
                        _issue(
                            row["row"],
                            "reporting_month",
                            str(row["period"].month),
                            "selected_period_mismatch",
                            "CSV reporting period does not match the selected period",
                        )
                    )
            mismatched_rows = {row["row"] for row in mismatched_contexts}
            valid = [row for row in valid if row["row"] not in mismatched_rows]
            resolved_contexts = [
                row for row in resolved_contexts if row["row"] not in mismatched_rows
            ]

        if user.role == "company_submitter":
            company_mismatch = [
                row
                for row in resolved_contexts
                if row["company"].id != user.company_id
            ]
            if company_mismatch:
                errors.extend(
                    _issue(
                        row["row"],
                        "company_identifier",
                        row["company"].identifier,
                        "company_access",
                        "Company submitters may upload reports only for their own company",
                    )
                    for row in company_mismatch
                )
                mismatch_rows = {row["row"] for row in company_mismatch}
                valid = [row for row in valid if row["row"] not in mismatch_rows]
                resolved_contexts = [
                    row
                    for row in resolved_contexts
                    if row["row"] not in mismatch_rows
                ]

        contexts = {
            (row["company"].id, row["period"].id) for row in resolved_contexts
        }
        if len(contexts) > 1:
            errors.append(
                _issue(
                    0,
                    "file",
                    "",
                    "single_company_period",
                    "A submission must contain one company and one reporting period",
                )
            )
            valid = []
            resolved_contexts = []
            contexts = set()

        if parent and contexts:
            company_id, period_id = next(iter(contexts))
            if (
                parent.company_id is not None
                and parent.company_id != company_id
            ) or (
                parent.reporting_period_id is not None
                and parent.reporting_period_id != period_id
            ):
                errors.append(
                    _issue(
                        0,
                        "file",
                        "",
                        "resubmission_context",
                        "A corrected submission must use the original company and period",
                    )
                )
                valid = []
                resolved_contexts = []
                contexts = set()

        if len(contexts) == 1:
            company_id, period_id = next(iter(contexts))
            submission.company_id = company_id
            submission.reporting_period_id = period_id
            db.flush()
        for row in valid:
            values = row["metrics"]
            db.add(
                CompanyMetric(
                    organization_id=organization_id,
                    company_id=row["company"].id,
                    reporting_period_id=row["period"].id,
                    report_submission_id=submission.id,
                    revenue=values.get("revenue"),
                    expenses=values.get("expenses"),
                    customer_count=values.get("customer_count"),
                    new_customers=values.get("new_customers"),
                    employee_count=values.get("employee_count"),
                    cash_balance=values.get("cash_balance"),
                )
            )

        submission.valid_rows = len(valid)
        invalid_row_numbers = {
            error["row"] for error in errors if error.get("row", 0) >= 2
        }
        submission.invalid_rows = len(invalid_row_numbers)
        if errors and not invalid_row_numbers:
            submission.invalid_rows = submission.total_rows
        submission.duplicate_rows = sum(
            error["rule"] in {"duplicate_row", "period_already_reported"}
            for error in errors
        )
        submission.processed_at = datetime.now(UTC)
        submission.error_summary = (
            f"{len(errors)} validation issue(s)" if errors else None
        )
        final_state = "validation_failed" if errors else "pending_review"
        transition_submission(
            db,
            submission,
            user,
            final_state,
            "Validation errors recorded" if errors else "Validation passed",
        )
        db.add(
            ProcessingLog(
                organization_id=organization_id,
                submission_id=submission.id,
                event_type="ingestion_failed" if errors else "ingestion_completed",
                severity="error" if errors else "info",
                message=(
                    "CSV validation failed; accepted rows remain unapproved"
                    if errors
                    else "CSV processing completed and is awaiting review"
                ),
                details_json={
                    "accepted": len(valid),
                    "errors": len(errors),
                    "total_rows": submission.total_rows,
                },
            )
        )
        db.add(
            ProcessingLog(
                organization_id=organization_id,
                submission_id=submission.id,
                event_type="validation_errors",
                severity="warning" if errors else "info",
                message="Validation results recorded",
                details_json={"errors": errors},
            )
        )
        db.add(
            AuditLog(
                organization_id=organization_id,
                user_id=user.id,
                action="report_submitted",
                entity_type="report_submission",
                entity_id=submission.id,
                details_json={
                    "template_id": template.id,
                    "resubmission_of_id": submission.resubmission_of_id,
                    "filename": submission.original_filename,
                },
            )
        )
        db.commit()
        db.refresh(submission)
        return submission, errors, False
    except IntegrityError:
        # Two identical uploads can both pass the checksum lookup and then race
        # to insert. The unique constraint decides the winner; the loser is
        # treated as an idempotent replay instead of surfacing a 500.
        db.rollback()
        existing = _find_replay_submission(db, organization_id, digest)
        if existing is not None:
            return _replay(db, existing, user)
        raise ValueError(
            "The upload conflicted with another request. Please retry."
        ) from None
    except Exception:
        db.rollback()
        raise
