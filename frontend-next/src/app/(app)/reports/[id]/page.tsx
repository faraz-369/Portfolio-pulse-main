import { ArrowLeft, FileWarning, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Count, Money } from "@/components/shared/value";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { StatusBadge } from "@/components/shared/status-badge";
import { ValidationErrors } from "@/components/shared/validation-errors";
import { ApiError } from "@/lib/api/client";
import {
  getCompany,
  getReport,
  getReportErrors,
  getReportEvents,
  getReportLogs,
  getReportMetrics,
  listPeriods,
  listTemplates,
} from "@/lib/api/endpoints";
import { requireToken, requireUser } from "@/lib/auth/session";
import { clampOffset, parseOffset } from "@/lib/pagination";
import { formatDateTime, formatPeriod } from "@/lib/format";

import { DecisionControls, ReviewControl } from "./lifecycle-controls";

export const metadata: Metadata = { title: "Submission" };

function actorLabel(actorName: string | null, actorId: string | null): string {
  return actorName ?? (actorId ? `User ${actorId.slice(0, 8)}` : "System");
}

export default async function ReportDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ errors_offset?: string }>;
}) {
  const user = await requireUser();
  const token = await requireToken();
  const [{ id }, query] = await Promise.all([params, searchParams]);

  let report;
  try {
    report = await getReport(token, id);
  } catch (error) {
    if (error instanceof ApiError && error.isNotFound) notFound();
    throw error;
  }

  const requestedErrorsOffset = parseOffset(query.errors_offset);
  const [
    errorsResult,
    eventsResult,
    logsResult,
    metricsResult,
    periodsResult,
    templatesResult,
  ] =
    await Promise.allSettled([
      getReportErrors(token, id, 50, requestedErrorsOffset),
      getReportEvents(token, id),
      getReportLogs(token, id),
      getReportMetrics(token, id),
      listPeriods(token),
      listTemplates(token),
    ]);

  const errorsPage =
    errorsResult.status === "fulfilled" ? errorsResult.value : null;
  const errorsOffset = clampOffset(
    requestedErrorsOffset,
    errorsPage?.total ?? null,
    50,
  );
  const errorsResultAtOffset =
    errorsPage && errorsOffset !== requestedErrorsOffset
      ? await getReportErrors(token, id, 50, errorsOffset)
      : errorsPage;
  const errors = errorsResultAtOffset?.items ?? null;
  const events = eventsResult.status === "fulfilled" ? eventsResult.value : null;
  const logs = logsResult.status === "fulfilled" ? logsResult.value : null;
  const metrics =
    metricsResult.status === "fulfilled" ? metricsResult.value : null;
  const periods =
    periodsResult.status === "fulfilled" ? periodsResult.value : [];
  const templates =
    templatesResult.status === "fulfilled" ? templatesResult.value : [];

  const period = report.reporting_period_id
    ? periods.find((item) => item.id === report.reporting_period_id) ?? null
    : null;
  const template = report.template_id
    ? templates.find((item) => item.id === report.template_id) ?? null
    : null;
  const periodLabel = report.reporting_period_id
    ? periodsResult.status === "fulfilled"
      ? period
        ? formatPeriod(period)
        : "Reporting period not found"
      : "Reporting period details could not be loaded"
    : "—";
  const templateLabel = report.template_id
    ? templatesResult.status === "fulfilled"
      ? template
        ? `${template.name} · v${template.version}`
        : "Reporting template not found"
      : "Reporting template details could not be loaded"
    : "—";

  let companyName: string | null = null;
  if (report.company_id) {
    try {
      companyName = (await getCompany(token, report.company_id)).name;
    } catch (error) {
      if (error instanceof ApiError && error.isNotFound) {
        companyName = "Company no longer available";
      } else {
        throw error;
      }
    }
  }

  const canUpload =
    user.role === "admin" ||
    user.role === "analyst" ||
    user.role === "company_submitter";
  const canReview =
    (user.role === "admin" || user.role === "analyst") &&
    report.status === "pending_review" &&
    report.reviewed_at === null;
  const canDecide =
    user.role === "admin" &&
    report.status === "pending_review" &&
    report.reviewed_at !== null;
  const canResubmit =
    canUpload &&
    ["validation_failed", "rejected", "approved", "superseded"].includes(
      report.status,
    );

  return (
    <>
      <div className="mb-3">
        <Button variant="ghost" size="sm" render={<Link href="/reports" />}>
          <ArrowLeft aria-hidden="true" />
          Reports
        </Button>
      </div>

      <PageHeader
        title={report.filename}
        description="Row counts, validation results and the state history recorded for this file."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={report.status} className="px-2.5 py-1" />
            {canResubmit ? (
              <Button
                size="sm"
                render={
                  <Link href={`/upload?resubmission_of=${report.id}`} />
                }
              >
                <Upload aria-hidden="true" />
                Upload correction
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[1fr_1.2fr]">
        <Card>
          <CardHeader>
            <CardTitle>Summary</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Company</dt>
              <dd className="text-foreground">
                {report.company_id ? (
                  <Link
                    href={`/companies/${report.company_id}`}
                    className="text-primary hover:underline"
                  >
                    {companyName ?? "View company"}
                  </Link>
                ) : (
                  "Not associated"
                )}
              </dd>

              <dt className="text-muted-foreground">Period</dt>
              <dd className="text-foreground">{periodLabel}</dd>

              <dt className="text-muted-foreground">Template</dt>
              <dd className="text-foreground">{templateLabel}</dd>

              <dt className="text-muted-foreground">Rows</dt>
              <dd className="num text-foreground">
                {report.total_rows} total · {report.valid_rows} valid ·{" "}
                <span className={report.invalid_rows > 0 ? "text-danger" : ""}>
                  {report.invalid_rows} invalid
                </span>
                {report.duplicate_rows > 0
                  ? ` · ${report.duplicate_rows} duplicate`
                  : ""}
              </dd>

              <dt className="text-muted-foreground">Submitted by</dt>
              <dd className="text-foreground">
                {report.submitted_by_name ?? "Unknown user"}
              </dd>

              <dt className="text-muted-foreground">Submitted</dt>
              <dd className="text-foreground">
                {formatDateTime(report.submitted_at)}
              </dd>

              <dt className="text-muted-foreground">Reviewed</dt>
              <dd className="text-foreground">
                {report.reviewed_at
                  ? `${report.reviewed_by_name ?? "Reviewer"} · ${formatDateTime(report.reviewed_at)}`
                  : "Not yet"}
              </dd>

              <dt className="text-muted-foreground">Decided</dt>
              <dd className="text-foreground">
                {report.decided_at
                  ? `${report.decided_by_name ?? "Administrator"} · ${formatDateTime(report.decided_at)}`
                  : "Not yet"}
              </dd>
            </dl>

            {report.decision_reason ? (
              <div className="mt-4 rounded-lg border bg-muted px-3 py-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Decision reason
                </p>
                <p className="mt-1 text-sm text-foreground">
                  {report.decision_reason}
                </p>
              </div>
            ) : null}

            {report.error_summary ? (
              <p className="mt-4 text-xs text-muted-foreground">
                {report.error_summary}
              </p>
            ) : null}
            {report.resubmission_of_id ? (
              <p className="mt-4 text-xs text-muted-foreground">
                Correction of{" "}
                <Link
                  href={`/reports/${report.resubmission_of_id}`}
                  className="text-primary hover:underline"
                >
                  submission {report.resubmission_of_id.slice(0, 8)}
                </Link>
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Accepted metric rows</CardTitle>
          </CardHeader>
          <CardContent>
            {metrics === null ? (
              <p role="alert" className="text-sm text-danger">
                Metric values could not be loaded.
              </p>
            ) : metrics.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No accepted metric rows were stored for this submission.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Metric</TableHead>
                      <TableHead className="text-right">Value</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {metrics.flatMap((metric) => [
                      {
                        key: `${metric.company_id}-revenue`,
                        label: "Revenue",
                        value: <Money value={metric.revenue} />,
                      },
                      {
                        key: `${metric.company_id}-expenses`,
                        label: "Expenses",
                        value: <Money value={metric.expenses} />,
                      },
                      {
                        key: `${metric.company_id}-customers`,
                        label: "Customers",
                        value: <Count value={metric.customer_count} />,
                      },
                      {
                        key: `${metric.company_id}-new-customers`,
                        label: "New customers",
                        value: <Count value={metric.new_customers} />,
                      },
                      {
                        key: `${metric.company_id}-employees`,
                        label: "Employees",
                        value: <Count value={metric.employee_count} />,
                      },
                      {
                        key: `${metric.company_id}-cash-balance`,
                        label: "Cash balance",
                        value: <Money value={metric.cash_balance} />,
                      },
                    ]).map((row) => (
                      <TableRow key={row.key}>
                        <TableCell>{row.label}</TableCell>
                        <TableCell className="text-right">{row.value}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Validation</CardTitle>
          </CardHeader>
          <CardContent>
            {errors === null ? (
              <p className="text-sm text-danger">
                Validation errors could not be loaded.
              </p>
            ) : errors.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No validation errors were recorded for this submission.
              </p>
            ) : (
              <ValidationErrors errors={errors} />
            )}
          </CardContent>
        </Card>
        {errorsResultAtOffset?.total !== null &&
        errorsResultAtOffset?.total !== undefined ? (
          <Pagination
            noun="validation errors"
            offset={errorsOffset}
            limit={50}
            total={errorsResultAtOffset.total}
            hrefForOffset={(nextOffset) =>
              nextOffset > 0
                ? `/reports/${id}?errors_offset=${nextOffset}`
                : `/reports/${id}`
            }
          />
        ) : null}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>State history</CardTitle>
          </CardHeader>
          <CardContent>
            {events === null ? (
              <p className="text-sm text-danger">History could not be loaded.</p>
            ) : events.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No events recorded.
              </p>
            ) : (
              <ol className="relative space-y-4 border-l pl-4">
                {events.map((event) => (
                  <li key={event.id} className="relative">
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 -left-[21px] size-2 rounded-full bg-primary"
                    />
                    <p className="text-sm text-foreground">
                      <span className="font-medium">
                        {event.new_state.replace(/_/g, " ")}
                      </span>
                      {event.previous_state ? (
                        <span className="text-muted-foreground">
                          {" "}
                          from {event.previous_state.replace(/_/g, " ")}
                        </span>
                      ) : null}
                    </p>
                    {event.reason ? (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {event.reason}
                      </p>
                    ) : null}
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {actorLabel(event.actor_name, event.actor_id)} ·{" "}
                      {formatDateTime(event.created_at)}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Processing log</CardTitle>
          </CardHeader>
          <CardContent>
            {logs === null ? (
              <p className="text-sm text-danger">Logs could not be loaded.</p>
            ) : logs.length === 0 ? (
              <p className="text-sm text-muted-foreground">No log entries.</p>
            ) : (
              <ul className="space-y-2">
                {logs.map((log) => (
                  <li key={log.id} className="rounded-lg border px-3 py-2">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-medium text-foreground">
                        {log.event_type.replace(/_/g, " ")}
                      </p>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(log.created_at)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {log.message}
                    </p>
                    {log.details_json &&
                    Object.keys(log.details_json).length > 0 ? (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs text-primary">
                          Details
                        </summary>
                        <pre className="mt-1 overflow-x-auto rounded bg-muted p-2 text-[11px] text-muted-foreground">
                          {JSON.stringify(log.details_json, null, 2)}
                        </pre>
                      </details>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {canReview ? (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>Review this submission</CardTitle>
            <p className="text-xs text-muted-foreground">
              A reviewer cannot review their own upload. An administrator makes
              the separate approval or rejection decision after review.
            </p>
          </CardHeader>
          <CardContent>
            {report.submitted_by === user.id ? (
              <p className="text-sm text-muted-foreground">
                You uploaded this submission. Ask another analyst or
                administrator to review it.
              </p>
            ) : (
              <ReviewControl submissionId={report.id} />
            )}
          </CardContent>
        </Card>
      ) : null}

      {canDecide ? (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>Administrator decision</CardTitle>
            <p className="text-xs text-muted-foreground">
              This submission has been reviewed. Rejection requires a reason.
            </p>
          </CardHeader>
          <CardContent>
            <DecisionControls submissionId={report.id} role={user.role} />
          </CardContent>
        </Card>
      ) : null}

      {errors !== null && errors.length > 0 ? (
        <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
          <FileWarning aria-hidden="true" className="size-3.5" />
          Valid rows from this file are stored but never included in analytics
          unless the submission is approved.
        </p>
      ) : null}
    </>
  );
}
