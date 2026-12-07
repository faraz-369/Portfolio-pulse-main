"""Read-only portfolio analytics.

All KPI arithmetic lives here so that it can be unit-tested without FastAPI,
without HTTP, and without an authenticated request. Routes in ``app.main`` are
thin wrappers around these functions.

Semantics (documented in docs/DATA_SEMANTICS.md):

* Flow metrics accumulate over reporting periods: revenue, expenses, new
  customers, and derived profit.
* Snapshot metrics describe a single point in time: customer count, employee
  count, and cash balance. They are never summed across periods.
* The portfolio view includes each company's *latest approved* period only, so
  portfolio totals are comparable but not guaranteed to share a period.
* A missing value stays ``None``. It is never coerced to zero, because "not
  reported" and "reported as zero" are different facts.

Only submissions with ``submission_status == "approved"`` are visible here. A
superseded, rejected, pending, or validation-failed submission can never
contribute to a KPI.
"""

from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import CompanyMetric, ReportingPeriod, ReportSubmission

DECIMAL_FIELDS = frozenset({"revenue", "expenses", "cash_balance"})
FLOW_FIELDS = frozenset({"revenue", "expenses", "new_customers"})
SNAPSHOT_FIELDS = frozenset({"customer_count", "employee_count", "cash_balance"})
METRIC_FIELDS = tuple(
    sorted(DECIMAL_FIELDS | FLOW_FIELDS | SNAPSHOT_FIELDS)
)


def sum_available(metrics: list[CompanyMetric], field: str) -> Decimal | int | None:
    """Sum the non-null values of ``field``; return None when nothing is reported.

    ``None`` must survive the aggregation: summing an empty set is ``0``, but
    "no company reported this metric" is not the same statement as "the total
    is zero".
    """
    if field not in DECIMAL_FIELDS and field not in FLOW_FIELDS | SNAPSHOT_FIELDS:
        raise ValueError(f"Unknown metric field: {field}")
    values = [getattr(metric, field) for metric in metrics]
    available = [value for value in values if value is not None]
    if not available:
        return None
    if field in DECIMAL_FIELDS:
        return sum(available, Decimal("0"))
    return sum(available)


def profit(metrics: list[CompanyMetric]) -> Decimal | None:
    """Revenue minus expenses, computed only where *both* values were reported."""
    pairs = [
        (metric.revenue, metric.expenses)
        for metric in metrics
        if metric.revenue is not None and metric.expenses is not None
    ]
    if not pairs:
        return None
    return sum((revenue - expenses for revenue, expenses in pairs), Decimal("0"))


def metric_coverage(metrics: list[CompanyMetric]) -> dict[str, int]:
    """Count how many of the supplied metrics actually report each field."""
    return {
        field: sum(getattr(metric, field) is not None for metric in metrics)
        for field in METRIC_FIELDS
    }


def decimal_or_none(value: Decimal | None) -> str | None:
    """Serialise money as a string so JSON never carries binary floats."""
    return str(value) if value is not None else None


def _approved_metric_statement(organization_id: str):
    return (
        select(CompanyMetric)
        .join(
            ReportingPeriod,
            CompanyMetric.reporting_period_id == ReportingPeriod.id,
        )
        .join(
            ReportSubmission,
            CompanyMetric.report_submission_id == ReportSubmission.id,
        )
        .where(
            CompanyMetric.organization_id == organization_id,
            ReportSubmission.submission_status == "approved",
        )
    )


def latest_approved_metrics(
    db: Session, organization_id: str
) -> list[tuple[CompanyMetric, int, int]]:
    """Return one metric row per company: the latest approved reporting period.

    Ordering is deterministic (period, then creation, then id) so repeated
    requests cannot flip which report is considered "latest". ``setdefault``
    keeps the first row seen per company, which is the newest after the
    descending sort.
    """
    rows = db.execute(
        select(CompanyMetric, ReportingPeriod.year, ReportingPeriod.month)
        .join(
            ReportingPeriod,
            CompanyMetric.reporting_period_id == ReportingPeriod.id,
        )
        .join(
            ReportSubmission,
            CompanyMetric.report_submission_id == ReportSubmission.id,
        )
        .where(
            CompanyMetric.organization_id == organization_id,
            ReportSubmission.submission_status == "approved",
        )
        .order_by(
            ReportingPeriod.year.desc(),
            ReportingPeriod.month.desc(),
            CompanyMetric.created_at.desc(),
            CompanyMetric.id,
        )
    ).all()

    latest_by_company: dict[str, tuple[CompanyMetric, int, int]] = {}
    for metric, year, month in rows:
        latest_by_company.setdefault(metric.company_id, (metric, year, month))
    return list(latest_by_company.values())


def company_approved_metrics(
    db: Session, organization_id: str, company_id: str
) -> list[CompanyMetric]:
    """All approved metric rows for one company, ordered oldest period first."""
    return list(
        db.scalars(
            _approved_metric_statement(organization_id)
            .where(CompanyMetric.company_id == company_id)
            .order_by(ReportingPeriod.year, ReportingPeriod.month, CompanyMetric.id)
        )
    )


def portfolio_summary(
    db: Session,
    organization_id: str,
    active_company_count: int,
    submitted_report_count: int,
) -> dict:
    latest = latest_approved_metrics(db, organization_id)
    metrics = [metric for metric, _, _ in latest]

    period_company_counts: dict[tuple[int, int], int] = {}
    for _, year, month in latest:
        period_company_counts[(year, month)] = (
            period_company_counts.get((year, month), 0) + 1
        )

    return {
        "active_companies": active_company_count,
        "total_companies": count_all_companies(db, organization_id),
        "reporting_basis": "latest_available_report_per_company",
        "periods_may_differ": len(period_company_counts) > 1,
        "latest_reporting_periods": [
            {"year": year, "month": month, "company_count": count}
            for (year, month), count in sorted(period_company_counts.items())
        ],
        "total_revenue": decimal_or_none(sum_available(metrics, "revenue")),
        "total_expenses": decimal_or_none(sum_available(metrics, "expenses")),
        "total_profit": decimal_or_none(profit(metrics)),
        "total_customers": sum_available(metrics, "customer_count"),
        "total_employees": sum_available(metrics, "employee_count"),
        "total_cash_balance": decimal_or_none(sum_available(metrics, "cash_balance")),
        "metric_coverage": metric_coverage(metrics),
        "submitted_reports": submitted_report_count,
    }


def company_summary(db: Session, organization_id: str, company) -> dict:
    metrics = company_approved_metrics(db, organization_id, company.id)
    if not metrics:
        return {
            "company": company.name,
            "periods": 0,
            "revenue": None,
            "expenses": None,
            "profit": None,
            "new_customers": None,
            "latest_customers": None,
            "latest_employees": None,
            "latest_cash_balance": None,
            "latest_reporting_period": None,
        }

    latest = metrics[-1]
    latest_period = db.get(ReportingPeriod, latest.reporting_period_id)
    return {
        "company": company.name,
        "periods": len(metrics),
        "revenue": decimal_or_none(sum_available(metrics, "revenue")),
        "expenses": decimal_or_none(sum_available(metrics, "expenses")),
        "profit": decimal_or_none(profit(metrics)),
        "new_customers": sum_available(metrics, "new_customers"),
        "latest_customers": latest.customer_count,
        "latest_employees": latest.employee_count,
        "latest_cash_balance": decimal_or_none(latest.cash_balance),
        "latest_reporting_period": {
            "year": latest_period.year,
            "month": latest_period.month,
        },
    }


def company_trend_series(
    db: Session, organization_id: str, company_id: str
) -> list[dict]:
    result = []
    for metric in company_approved_metrics(db, organization_id, company_id):
        period = db.get(ReportingPeriod, metric.reporting_period_id)
        result.append(
            {
                "period_id": metric.reporting_period_id,
                "year": period.year if period is not None else None,
                "month": period.month if period is not None else None,
                "revenue": decimal_or_none(metric.revenue),
                "expenses": decimal_or_none(metric.expenses),
                "profit": (
                    decimal_or_none(metric.revenue - metric.expenses)
                    if metric.revenue is not None and metric.expenses is not None
                    else None
                ),
                "customers": metric.customer_count,
            }
        )
    return result


def portfolio_trend_series(db: Session, organization_id: str) -> list[dict]:
    """Approved portfolio totals grouped by reporting period."""
    rows = db.execute(
        select(
            ReportingPeriod.year,
            ReportingPeriod.month,
            func.count(func.distinct(CompanyMetric.company_id)),
            func.sum(CompanyMetric.revenue),
            func.sum(CompanyMetric.expenses),
            func.sum(CompanyMetric.new_customers),
            func.sum(CompanyMetric.customer_count),
        )
        .join(
            ReportSubmission,
            CompanyMetric.report_submission_id == ReportSubmission.id,
        )
        .join(
            ReportingPeriod,
            CompanyMetric.reporting_period_id == ReportingPeriod.id,
        )
        .where(
            CompanyMetric.organization_id == organization_id,
            ReportSubmission.organization_id == organization_id,
            ReportSubmission.submission_status == "approved",
        )
        .group_by(ReportingPeriod.year, ReportingPeriod.month)
        .order_by(ReportingPeriod.year, ReportingPeriod.month)
    ).all()

    return [
        {
            "year": year,
            "month": month,
            "companies_reporting": companies_reporting,
            "revenue": decimal_or_none(revenue),
            "expenses": decimal_or_none(expenses),
            "profit": (
                decimal_or_none(revenue - expenses)
                if revenue is not None and expenses is not None
                else None
            ),
            "new_customers": new_customers,
            "customers": customers,
        }
        for (
            year,
            month,
            companies_reporting,
            revenue,
            expenses,
            new_customers,
            customers,
        ) in rows
    ]


def count_active_companies(db: Session, organization_id: str) -> int:
    from app.models import Company

    return (
        db.scalar(
            select(func.count(Company.id)).where(
                Company.organization_id == organization_id,
                Company.status == "active",
            )
        )
        or 0
    )


def count_all_companies(db: Session, organization_id: str) -> int:
    from app.models import Company

    return (
        db.scalar(
            select(func.count(Company.id)).where(
                Company.organization_id == organization_id,
            )
        )
        or 0
    )


def count_submitted_reports(db: Session, organization_id: str) -> int:
    return (
        db.scalar(
            select(func.count(ReportSubmission.id)).where(
                ReportSubmission.organization_id == organization_id
            )
        )
        or 0
    )
