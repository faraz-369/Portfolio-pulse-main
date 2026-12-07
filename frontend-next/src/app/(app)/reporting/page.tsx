import type { Metadata } from "next";

import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  listPeriods,
  listTemplates,
} from "@/lib/api/endpoints";
import { requireToken, requireUser } from "@/lib/auth/session";
import { formatPeriod } from "@/lib/format";

import { PeriodForm } from "./period-form";
import { TemplateForm } from "./template-form";

export const metadata: Metadata = { title: "Reporting setup" };

export default async function ReportingSetupPage() {
  await requireUser(["admin"]);
  const token = await requireToken();
  const [templates, periods] = await Promise.all([
    listTemplates(token),
    listPeriods(token),
  ]);
  const activeTemplates = templates.filter((template) => template.is_active);
  const templateLabels = new Map(
    templates.map((template) => [
      template.id,
      `${template.name} · v${template.version}`,
    ]),
  );

  return (
    <>
      <PageHeader
        title="Reporting setup"
        description="Create the metric contract and calendar periods used by CSV validation. New template versions never rewrite existing periods."
      />

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Create reporting template</CardTitle>
            <p className="text-xs text-muted-foreground">
              Select the metrics a CSV must contain and set their validation
              bounds. The API validates the same definitions during upload.
            </p>
          </CardHeader>
          <CardContent>
            <TemplateForm />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Register reporting period</CardTitle>
            <p className="text-xs text-muted-foreground">
              Each period is permanently linked to the active template version
              selected here.
            </p>
          </CardHeader>
          <CardContent>
            <PeriodForm
              templates={activeTemplates.map(({ id, name, version }) => ({
                id,
                name,
                version,
              }))}
            />
          </CardContent>
        </Card>
      </div>

      <section className="mt-8 space-y-4" aria-labelledby="template-heading">
        <h2 id="template-heading" className="text-lg font-semibold text-foreground">
          Template versions
        </h2>
        {templates.length === 0 ? (
          <EmptyState
            title="No reporting templates"
            description="Create a template to define the columns and validation rules for uploaded CSV files."
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {templates.map((template) => (
              <Card key={template.id}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <CardTitle>
                        {template.name} · v{template.version}
                      </CardTitle>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {template.description || "No description"}
                      </p>
                    </div>
                    <span
                      className={
                        template.is_active
                          ? "rounded-full bg-success-soft px-2 py-1 text-xs font-medium text-success"
                          : "rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground"
                      }
                    >
                      {template.is_active ? "Active" : "Archived"}
                    </span>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <ul className="grid gap-1 text-sm sm:grid-cols-2">
                    {template.metrics.map((metric) => (
                      <li
                        key={metric.metric_key}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="text-foreground">{metric.label}</span>
                        <span className="text-xs text-muted-foreground">
                          {metric.is_required ? "Required" : "Optional"}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <details className="rounded-lg border p-3">
                    <summary className="cursor-pointer text-sm font-medium text-primary">
                      Create next version
                    </summary>
                    <div className="mt-3">
                      <TemplateForm template={template} />
                    </div>
                  </details>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="mt-8" aria-labelledby="period-heading">
        <h2 id="period-heading" className="mb-3 text-lg font-semibold text-foreground">
          Reporting periods
        </h2>
        {periods.length === 0 ? (
          <EmptyState
            title="No periods registered"
            description="Add a reporting period before uploading a CSV file."
          />
        ) : (
          <Card className="overflow-hidden p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Period</TableHead>
                  <TableHead>Template version</TableHead>
                  <TableHead>Dates</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {periods.map((period) => (
                  <TableRow key={period.id}>
                    <TableCell className="font-medium text-foreground">
                      {formatPeriod(period)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {templateLabels.get(period.template_id) ?? "Unknown template"}
                    </TableCell>
                    <TableCell className="num text-muted-foreground">
                      {period.start_date} – {period.end_date}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {period.status}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
      </section>
    </>
  );
}
