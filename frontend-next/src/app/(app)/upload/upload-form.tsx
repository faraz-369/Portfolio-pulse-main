"use client";

import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  UploadCloud,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { ValidationErrors } from "@/components/shared/validation-errors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import type {
  Company,
  ReportingPeriod,
  ReportingTemplate,
  UploadResult,
} from "@/lib/api/types";

type Phase = "idle" | "uploading" | "done" | "error";

interface UploadState {
  phase: Phase;
  progress: number;
  message: string | null;
  result: UploadResult | null;
}

const IDLE: UploadState = { phase: "idle", progress: 0, message: null, result: null };

export function UploadForm({
  companies,
  periods,
  templates,
  resubmissionOf,
  initialCompanyId = "",
  initialPeriodId = "",
}: {
  companies: Company[];
  periods: ReportingPeriod[];
  templates: ReportingTemplate[];
  resubmissionOf?: string;
  initialCompanyId?: string;
  initialPeriodId?: string;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [companyId, setCompanyId] = useState(
    initialCompanyId || (companies.length === 1 ? companies[0].id : ""),
  );
  const [periodId, setPeriodId] = useState(
    initialPeriodId || (periods.length === 1 ? periods[0].id : ""),
  );
  const [state, setState] = useState<UploadState>(IDLE);

  const uploading = state.phase === "uploading";
  const selectedPeriod = periods.find((period) => period.id === periodId);
  const selectedTemplate = templates.find(
    (template) => template.id === selectedPeriod?.template_id,
  );

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!file) {
      setState({ ...IDLE, phase: "error", message: "Choose a CSV file to upload." });
      return;
    }
    if (!companyId) {
      setState({ ...IDLE, phase: "error", message: "Select the company this report belongs to." });
      return;
    }
    if (!selectedPeriod || !selectedTemplate) {
      setState({ ...IDLE, phase: "error", message: "Select a reporting period with a registered template." });
      return;
    }

    const body = new FormData();
    body.set("file", file);
    body.set("template_id", selectedTemplate.id);
    body.set("company_id", companyId);
    body.set("reporting_period_id", selectedPeriod.id);
    if (resubmissionOf) body.set("resubmission_of_id", resubmissionOf);

    const request = new XMLHttpRequest();
    request.open("POST", "/api/reports/upload");
    request.responseType = "json";
    request.setRequestHeader("Accept", "application/json");

    setState({ phase: "uploading", progress: 0, message: null, result: null });

    request.upload.onprogress = (progressEvent) => {
      if (!progressEvent.lengthComputable) return;
      setState((current) => ({
        ...current,
        progress: Math.round((progressEvent.loaded / progressEvent.total) * 100),
      }));
    };

    request.onload = () => {
      const payload = request.response as
        | (UploadResult & { detail?: unknown })
        | null;

      if (request.status >= 200 && request.status < 300 && payload?.submission_id) {
        setState({ phase: "done", progress: 100, message: null, result: payload });
        router.refresh();
        return;
      }

      /* 422 is a completed validation run: the submission exists and failed. */
      if (request.status === 422 && payload?.submission_id) {
        setState({ phase: "done", progress: 100, message: null, result: payload });
        router.refresh();
        return;
      }

      const detail = payload && typeof payload.detail === "string" ? payload.detail : null;
      setState({
        phase: "error",
        progress: 0,
        message:
          detail ??
          (request.status === 401
            ? "Your session has expired. Sign in again."
            : request.status === 0
              ? "The upload was interrupted. Check your connection and try again."
              : `The upload failed (HTTP ${request.status}).`),
        result: null,
      });
    };

    request.onerror = () => {
      setState({
        phase: "error",
        progress: 0,
        message: "The upload was interrupted. Check your connection and try again.",
        result: null,
      });
    };

    request.send(body);
  }

  function reset() {
    setState(IDLE);
    setFile(null);
    if (fileRef.current) fileRef.current.value = "";
    router.refresh();
  }

  if (state.phase === "done" && state.result) {
    const result = state.result;
    const failed = result.status === "validation_failed";

    return (
      <div className="space-y-4">
        <Card className={failed ? "border-danger/30" : "border-success/30"}>
          <CardHeader className="flex flex-row items-start gap-3">
            {failed ? (
              <AlertCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-danger" />
            ) : (
              <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success" />
            )}
            <div>
              <CardTitle>
                {failed ? "The file was rejected by validation" : "File accepted"}
              </CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">
                {failed
                  ? "Every row is checked before anything reaches analytics. Fix the rows below and upload again."
                  : result.status === "pending_review"
                    ? "The rows passed validation and are waiting for a second person to review them."
                    : "The rows passed validation."}
              </p>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-muted-foreground">Rows in file</dt>
                <dd className="num font-medium text-foreground">{result.total_rows}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Valid</dt>
                <dd className="num font-medium text-success">{result.valid_rows}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Invalid</dt>
                <dd className={`num font-medium ${result.invalid_rows > 0 ? "text-danger" : "text-foreground"}`}>
                  {result.invalid_rows}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Duplicates</dt>
                <dd className="num font-medium text-foreground">{result.duplicate_rows}</dd>
              </div>
            </dl>

            {result.idempotent_replay ? (
              <p className="rounded-lg border border-info/20 bg-info-soft px-3 py-2 text-xs text-info">
                This exact file was uploaded before, so the existing submission was
                returned instead of creating a duplicate.
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button render={<Link href={`/reports/${result.submission_id}`} />}>
                Open submission
              </Button>
              <Button variant="outline" onClick={reset}>
                Upload another file
              </Button>
            </div>
          </CardContent>
        </Card>

        {result.errors.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Validation errors</CardTitle>
            </CardHeader>
            <CardContent>
              <ValidationErrors errors={result.errors} />
            </CardContent>
          </Card>
        ) : null}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      {state.phase === "error" && state.message ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{state.message}</span>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="company">Company</Label>
        <select
          id="company"
          value={companyId}
          onChange={(event) => setCompanyId(event.target.value)}
          disabled={uploading || companies.length === 0}
          required
          className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
        >
          <option value="">Select a company…</option>
          {companies.map((company) => (
            <option key={company.id} value={company.id}>
              {company.name} · {company.identifier}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="reporting-period">Reporting period</Label>
        <select
          id="reporting-period"
          value={periodId}
          onChange={(event) => setPeriodId(event.target.value)}
          disabled={uploading || periods.length === 0}
          required
          className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
        >
          <option value="">Select a period…</option>
          {periods.map((period) => (
            <option key={period.id} value={period.id}>
              {period.year}-{String(period.month).padStart(2, "0")}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <p className="text-sm font-medium text-foreground">
          Reporting template version
        </p>
        <input type="hidden" name="template_id" value={selectedTemplate?.id ?? ""} />
        <div
          id="template"
          className="rounded-md border border-input bg-muted px-3 py-2 text-sm text-foreground"
          aria-live="polite"
        >
          {selectedTemplate
            ? `${selectedTemplate.name} · v${selectedTemplate.version}`
            : "Choose a reporting period to see its template version."}
        </div>
        <p className="text-xs text-muted-foreground">
          The period is permanently bound to this template version. The server
          checks both selections against the CSV rows.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="file">CSV file</Label>
        <input
          ref={fileRef}
          id="file"
          name="file"
          type="file"
          accept=".csv,text/csv"
          disabled={uploading}
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null);
            if (state.phase === "error") setState(IDLE);
          }}
          className="block w-full cursor-pointer rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-2.5 file:py-1 file:text-sm file:font-medium file:text-secondary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        />
        <p className="text-xs text-muted-foreground">
          One row per company and month. Required columns:{" "}
          <span className="num">company_identifier</span>,{" "}
          <span className="num">reporting_year</span>,{" "}
          <span className="num">reporting_month</span>, plus the template&apos;s
          metric columns. The reporting month must already be registered, or the
          row is rejected with <span className="num">period_registered</span>.
          The server enforces its own size limit.
        </p>
      </div>

      {uploading ? (
        <div className="space-y-1.5">
          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-secondary"
            role="progressbar"
            aria-valuenow={state.progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Upload progress"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width]"
              style={{ width: `${state.progress}%` }}
            />
          </div>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            Uploading… {state.progress}%
          </p>
        </div>
      ) : null}

      <div className="flex items-center gap-2">
        <Button
          type="submit"
          disabled={uploading || !file || !companyId || !selectedPeriod || !selectedTemplate}
        >
          {uploading ? (
            <Loader2 aria-hidden="true" className="animate-spin" />
          ) : (
            <UploadCloud aria-hidden="true" />
          )}
          {uploading ? "Uploading…" : "Validate and upload"}
        </Button>
        {file ? (
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <FileSpreadsheet aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate">{file.name}</span>
          </span>
        ) : null}
      </div>
    </form>
  );
}
