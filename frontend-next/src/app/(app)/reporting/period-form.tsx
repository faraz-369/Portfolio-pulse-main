"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";
import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { ReportingTemplate } from "@/lib/api/types";

import { createPeriodAction, type ReportingActionState } from "./actions";

const INITIAL: ReportingActionState = {};

export function PeriodForm({
  templates,
}: {
  templates: Pick<ReportingTemplate, "id" | "name" | "version">[];
}) {
  const [state, formAction, pending] = useActionState(
    createPeriodAction,
    INITIAL,
  );

  return (
    <form action={formAction} className="space-y-3" noValidate>
      {state.message ? (
        <p
          role={state.status === "success" ? "status" : "alert"}
          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
            state.status === "success"
              ? "border-success/20 bg-success-soft text-success"
              : "border-danger/20 bg-danger-soft text-danger"
          }`}
        >
          {state.status === "success" ? (
            <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          ) : (
            <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          )}
          {state.message}
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1 text-xs text-muted-foreground">
          <Label htmlFor="period-year">Year</Label>
          <input
            id="period-year"
            name="year"
            type="number"
            min="2000"
            max="2100"
            defaultValue={new Date().getFullYear()}
            required
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
          />
        </div>
        <div className="space-y-1 text-xs text-muted-foreground">
          <Label htmlFor="period-month">Month</Label>
          <select
            id="period-month"
            name="month"
            defaultValue={String(new Date().getMonth() + 1)}
            required
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
          >
            {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
              <option key={month} value={month}>
                {String(month).padStart(2, "0")}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1 text-xs text-muted-foreground">
          <Label htmlFor="period-template">Template version</Label>
          <select
            id="period-template"
            name="template_id"
            required
            disabled={templates.length === 0 || pending}
            defaultValue={templates.length === 1 ? templates[0].id : ""}
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground disabled:opacity-60"
          >
            <option value="">Select a template…</option>
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name} · v{template.version}
              </option>
            ))}
          </select>
        </div>
      </div>
      {state.fieldErrors?.year || state.fieldErrors?.month ? (
        <p role="alert" className="text-xs text-danger">
          Enter a year from 2000 to 2100 and a month from 1 to 12.
        </p>
      ) : null}
      {state.fieldErrors?.template_id ? (
        <p role="alert" className="text-xs text-danger">
          {state.fieldErrors.template_id}
        </p>
      ) : null}
      {templates.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Create an active template before registering a reporting period.
        </p>
      ) : (
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create period"}
        </Button>
      )}
    </form>
  );
}
