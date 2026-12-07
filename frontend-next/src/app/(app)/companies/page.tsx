import { Building2, Plus, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { listCompanies } from "@/lib/api/endpoints";
import { requireToken, requireUser } from "@/lib/auth/session";
import { clampOffset, parseOffset } from "@/lib/pagination";

export const metadata: Metadata = { title: "Companies" };

const PAGE_SIZE = 20;

type SearchParams = {
  search?: string;
  status?: string;
  offset?: string;
};

function pageHref(params: SearchParams, offset: number): string {
  const search = new URLSearchParams();
  if (params.search) search.set("search", params.search);
  if (params.status) search.set("status", params.status);
  if (offset > 0) search.set("offset", String(offset));
  const encoded = search.toString();
  return encoded ? `/companies?${encoded}` : "/companies";
}

export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await requireUser(["admin", "analyst", "viewer"]);
  const token = await requireToken();
  const params = await searchParams;

  const statusParam = ["active", "inactive", "all"].includes(params.status ?? "")
    ? params.status!
    : "active";
  const status = statusParam === "all" ? "" : statusParam;
  const requestedOffset = parseOffset(params.offset);
  const filters = {
    search: params.search,
    status,
    limit: PAGE_SIZE,
  };
  const firstPage = await listCompanies(token, {
    ...filters,
    offset: requestedOffset,
  });
  const offset = clampOffset(requestedOffset, firstPage.total, PAGE_SIZE);
  const page =
    offset === requestedOffset
      ? firstPage
      : await listCompanies(token, { ...filters, offset });
  const { items: companies, total } = page;

  const hasFilters = Boolean(params.search) || statusParam !== "active";

  return (
    <>
      <PageHeader
        title="Companies"
        description="The portfolio a report can be filed against. Identifiers are the key used by uploaded CSVs."
        actions={
          user.role === "admin" ? (
            <Button render={<Link href="/companies/new" />}>
              <Plus aria-hidden="true" />
              New company
            </Button>
          ) : undefined
        }
      />

      <Card className="mb-4">
        <CardContent className="py-1">
          <form
            method="get"
            className="flex flex-col gap-2 sm:flex-row sm:items-center"
            role="search"
          >
            <div className="relative flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                name="search"
                defaultValue={params.search ?? ""}
                placeholder="Search by company name"
                aria-label="Search companies by name"
                className="pl-8"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="sr-only sm:not-sr-only">Status</span>
              <select
                name="status"
                defaultValue={statusParam}
                className="h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="all">All</option>
              </select>
            </label>

            <Button type="submit" variant="outline">
              Filter
            </Button>
            {hasFilters ? (
              <Button variant="ghost" render={<Link href="/companies" />}>
                Clear
              </Button>
            ) : null}
          </form>
        </CardContent>
      </Card>

      {companies.length === 0 ? (
        <EmptyState
          icon={Building2}
          title={hasFilters ? "No companies match these filters" : "No companies yet"}
          description={
            hasFilters
              ? "Try a different search term or include inactive companies."
              : "Add the first company to start collecting monthly reports."
          }
          action={
            user.role === "admin" ? (
              <Button render={<Link href="/companies/new" />}>Add company</Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Company</TableHead>
                <TableHead>Identifier</TableHead>
                <TableHead className="hidden md:table-cell">Industry</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {companies.map((company) => (
                <TableRow key={company.id}>
                  <TableCell>
                    <Link
                      href={`/companies/${company.id}`}
                      className="font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {company.name}
                    </Link>
                  </TableCell>
                  <TableCell className="num text-muted-foreground">
                    {company.identifier}
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">
                    {company.industry}
                  </TableCell>
                  <TableCell>
                    <span
                      className={
                        company.status === "active"
                          ? "inline-flex items-center rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success"
                          : "inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground"
                      }
                    >
                      {company.status === "active" ? "Active" : "Inactive"}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {total !== null ? (
        <Pagination
          noun="companies"
          offset={offset}
          limit={PAGE_SIZE}
          total={total}
          hrefForOffset={(nextOffset) => pageHref(params, nextOffset)}
        />
      ) : null}
    </>
  );
}
