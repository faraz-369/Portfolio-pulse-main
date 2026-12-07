import { Inbox } from "lucide-react";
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
import { listReports } from "@/lib/api/endpoints";
import { requireToken, requireUser } from "@/lib/auth/session";
import { clampOffset, parseOffset } from "@/lib/pagination";
import { formatDate, formatRelative } from "@/lib/format";

export const metadata: Metadata = { title: "Review queue" };

const PAGE_SIZE = 20;

export default async function ReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ offset?: string }>;
}) {
  await requireUser(["admin", "analyst"]);
  const token = await requireToken();
  const params = await searchParams;
  const requestedOffset = parseOffset(params.offset);
  const firstPage = await listReports(token, {
    status: "pending_review",
    limit: PAGE_SIZE,
    offset: requestedOffset,
  });
  const offset = clampOffset(requestedOffset, firstPage.total, PAGE_SIZE);
  const page =
    offset === requestedOffset
      ? firstPage
      : await listReports(token, {
          status: "pending_review",
          limit: PAGE_SIZE,
          offset,
        });
  const failed = await listReports(token, {
    status: "validation_failed",
    limit: 10,
  });
  const queue = page.items;

  return (
    <>
      <PageHeader
        title="Review queue"
        description="Submissions that passed row validation and are waiting for review. Review and decision are separate steps enforced by the API."
      />

      {queue.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="Nothing is waiting for review"
          description="New submissions appear here as soon as their rows pass validation."
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>File</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden text-right sm:table-cell">
                  Valid rows
                </TableHead>
                <TableHead className="text-right">Submitted</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {queue.map((report) => (
                <TableRow key={report.id}>
                  <TableCell className="max-w-72">
                    <Link
                      href={`/reports/${report.id}`}
                      className="block truncate font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {report.filename}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={report.status} />
                  </TableCell>
                  <TableCell className="num hidden text-right text-muted-foreground sm:table-cell">
                    {report.valid_rows}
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
          noun="submissions waiting for review"
          offset={offset}
          limit={PAGE_SIZE}
          total={page.total}
          hrefForOffset={(nextOffset) =>
            nextOffset > 0 ? `/review?offset=${nextOffset}` : "/review"
          }
        />
      ) : null}

      {failed.items.length > 0 ? (
        <section className="mt-8" aria-labelledby="failed-heading">
          <h2 id="failed-heading" className="mb-2 text-sm font-medium text-foreground">
            Recently rejected by validation
          </h2>
          <Card className="overflow-hidden p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>File</TableHead>
                  <TableHead className="text-right">Invalid rows</TableHead>
                  <TableHead className="text-right">Submitted</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {failed.items.map((report) => (
                  <TableRow key={report.id}>
                    <TableCell className="max-w-72">
                      <Link
                        href={`/reports/${report.id}`}
                        className="block truncate font-medium text-foreground hover:text-primary hover:underline"
                      >
                        {report.filename}
                      </Link>
                    </TableCell>
                    <TableCell className="num text-right text-danger">
                      {report.invalid_rows}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {formatRelative(report.submitted_at)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <div className="mt-3">
            <Button variant="ghost" size="sm" render={<Link href="/reports" />}>
              All reports
            </Button>
          </div>
        </section>
      ) : null}
    </>
  );
}
