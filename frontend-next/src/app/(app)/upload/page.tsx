import { ArrowLeft, FileWarning } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import {
  getReport,
  listCompanies,
  listPeriods,
  listTemplates,
} from "@/lib/api/endpoints";
import { requireToken, requireUser } from "@/lib/auth/session";
import { ApiError } from "@/lib/api/client";
import { notFound } from "next/navigation";

import { UploadForm } from "./upload-form";

export const metadata: Metadata = { title: "Upload report" };

export default async function UploadPage({
  searchParams,
}: {
  searchParams: Promise<{ resubmission_of?: string }>;
}) {
  await requireUser(["admin", "analyst", "company_submitter"]);
  const token = await requireToken();
  const { resubmission_of: resubmissionOf } = await searchParams;

  const [companies, periods, templates, resubmission] = await Promise.all([
    listCompanies(token, { status: "active", limit: 200 }),
    listPeriods(token),
    listTemplates(token),
    resubmissionOf
      ? getReport(token, resubmissionOf).catch((error: unknown) => {
          if (error instanceof ApiError && error.isNotFound) notFound();
          throw error;
        })
      : Promise.resolve(null),
  ]);
  const openPeriods = periods.filter((period) => period.status === "open");
  const companyOptions = companies.items;

  return (
    <div className="max-w-3xl">
      <div className="mb-3">
        <Button variant="ghost" size="sm" render={<Link href="/reports" />}>
          <ArrowLeft aria-hidden="true" />
          Reports
        </Button>
      </div>

      <PageHeader
        title="Upload report"
        description="The file is validated row by row on the server. Nothing reaches analytics until the submission is reviewed and approved."
      />

      {resubmissionOf ? (
        <p className="mb-4 rounded-lg border border-info/20 bg-info-soft px-3 py-2 text-xs text-info">
          This upload will be recorded as a resubmission of submission{" "}
          <span className="num">{resubmissionOf.slice(0, 8)}</span>.
        </p>
      ) : null}

      {companyOptions.length === 0 ? (
        <EmptyState
          icon={FileWarning}
          title="No active company"
          description="An administrator must register an active company before a report can be submitted."
        />
      ) : openPeriods.length === 0 ? (
        <EmptyState
          icon={FileWarning}
          title="No reporting period is open"
          description="An administrator must create a reporting period before a report can be validated."
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>New submission</CardTitle>
          </CardHeader>
          <CardContent className="py-2">
            <UploadForm
              companies={companyOptions}
              periods={openPeriods}
              templates={templates}
              resubmissionOf={resubmissionOf}
              initialCompanyId={resubmission?.company_id ?? ""}
              initialPeriodId={resubmission?.reporting_period_id ?? ""}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
