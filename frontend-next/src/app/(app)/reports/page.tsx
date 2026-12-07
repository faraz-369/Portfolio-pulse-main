import { FileText, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { Pagination } from "@/components/shared/pagination";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  listCompanies,
  listPeriods,
  listReports,
} from "@/lib/api/endpoints";
import type { SubmissionStatus } from "@/lib/api/types";
import { requireToken, requireUser } from "@/lib/auth/session";
import { clampOffset, parseOffset } from "@/lib/pagination";
import { formatDate, formatRelative } from "@/lib/format";

export const metadata: Metadata = { title: "Reports" };

const PAGE_SIZE = 20;
const STATUSES: SubmissionStatus[] = [
  "submitted",
  "processing",
  "pending_review",
  "validation_failed",
  "approved",
  "rejected",
  "superseded",
];

type SearchParams = {
  status?: string;
  company_id?: string;
  reporting_period_id?: string;
  offset?: string;
};

function pageHref(params: SearchParams, offset: number): string {
  const search = new URLSearchParams();
  if (params.status) search.set("status", params.status);
  if (params.company_id) search.set("company_id", params.company_id);
  if (params.reporting_period_id) {
    search.set("reporting_period_id", params.reporting_period_id);
  }
  if (offset > 0) search.set("offset", String(offset));
  const encoded = search.toString();
  return encoded ? `/reports?${encoded}` : "/reports";
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await requireUser();
  const token = await requireToken();
  const params = await searchParams;
  const status: SubmissionStatus | "" =
    params.status && STATUSES.includes(params.status as SubmissionStatus)
      ? (params.status as SubmissionStatus)
      : "";
  const [companies, periods] = await Promise.all([
    listCompanies(token, { status: "", limit: 200 }),
    listPeriods(token),
  ]);
  const filters = {
    status,
    company_id: params.company_id,
    reporting_period_id: params.reporting_period_id,
    limit: PAGE_SIZE,
  };
  const requestedOffset = parseOffset(params.offset);
  const firstPage = await listReports(token, {
    ...filters,
    offset: requestedOffset,
  });
  const offset = clampOffset(requestedOffset, firstPage.total, PAGE_SIZE);
  const page =
    offset === requestedOffset
      ? firstPage
      : await listReports(token, { ...filters, offset });
  const reports = page.items;
  const companyNames = new Map(companies.items.map((company) => [company.id, company.name]));
  const periodNames = new Map(
    periods.map((period) => [
      period.id,
      `${period.year}-${String(period.month).padStart(2, "0")}`,
    ]),
  );
  const hasFilters = Boolean(
    status || params.company_id || params.reporting_period_id,
  );

  const canUpload =
    user.role === "admin" ||
    user.role === "analyst" ||
    user.role === "company_submitter";

  return (
    <>
      <PageHeader
        title="Reports"
        description={
          user.role === "company_submitter"
            ? "Your submissions, newest first."
            : "Filter submissions by workflow state, company or reporting period."
        }
        actions={
          canUpload ? (
            <Button render={<Link href="/upload" />}>
              <Upload aria-hidden="true" />
              Upload report
            </Button>
          ) : undefined
        }
      />

      <Card className="mb-4">
        <form
          method="get"
          className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4"
          aria-label="Filter reports"
        >
          <label className="space-y-1 text-xs text-muted-foreground">
            <span>Status</span>
            <select
              name="status"
              defaultValue={status}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
            >
              <option value="">All statuses</option>
              {STATUSES.map((value) => (
                <option key={value} value={value}>
                  {value.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs text-muted-foreground">
            <span>Company</span>
            <select
              name="company_id"
              defaultValue={params.company_id ?? ""}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
            >
              <option value="">All companies</option>
              {companies.items.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs text-muted-foreground">
            <span>Reporting period</span>
            <select
              name="reporting_period_id"
              defaultValue={params.reporting_period_id ?? ""}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
            >
              <option value="">All periods</option>
              {periods.map((period) => (
                <option key={period.id} value={period.id}>
                  {period.year}-{String(period.month).padStart(2, "0")}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end gap-2">
            <Button type="submit" variant="outline">
              Apply filters
            </Button>
            {hasFilters ? (
              <Button variant="ghost" render={<Link href="/reports" />}>
                Clear
              </Button>
            ) : null}
          </div>
        </form>
      </Card>

      {reports.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={hasFilters ? "No submissions match these filters" : "No submissions yet"}
          description={
            hasFilters
              ? "Try a different status, company or reporting period."
              : "Upload a CSV to create the first submission."
          }
          action={
            canUpload ? (
              <Button render={<Link href="/upload" />}>Upload report</Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>File</TableHead>
                <TableHead className="hidden md:table-cell">Company</TableHead>
                <TableHead className="hidden md:table-cell">Period</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden text-right sm:table-cell">
                  Valid rows
                </TableHead>
                <TableHead className="hidden text-right sm:table-cell">
                  Invalid rows
                </TableHead>
                <TableHead className="text-right">Submitted</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {reports.map((report) => (
                <TableRow key={report.id}>
                  <TableCell className="max-w-72">
                    <Link
                      href={`/reports/${report.id}`}
                      className="block truncate font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {report.filename}
                    </Link>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">
                    {report.company_id
                      ? companyNames.get(report.company_id) ?? "Company"
                      : "—"}
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">
                    {report.reporting_period_id
                      ? periodNames.get(report.reporting_period_id) ?? "—"
                      : "—"}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={report.status} />
                  </TableCell>
                  <TableCell className="num hidden text-right text-muted-foreground sm:table-cell">
                    {report.valid_rows}
                  </TableCell>
                  <TableCell className="num hidden text-right sm:table-cell">
                    <span
                      className={
                        report.invalid_rows > 0 ? "text-danger" : "text-muted-foreground"
                      }
                    >
                      {report.invalid_rows}
                    </span>
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground">
                    <span title={formatDate(report.submitted_at)}>
                      {formatRelative(report.submitted_at)}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {page.total !== null ? (
        <Pagination
          noun="submissions"
          offset={offset}
          limit={PAGE_SIZE}
          total={page.total}
          hrefForOffset={(nextOffset) => pageHref(params, nextOffset)}
        />
      ) : null}
    </>
  );
}
