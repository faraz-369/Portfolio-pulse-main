"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";
import { useActionState, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ReportingTemplate, TemplateMetric } from "@/lib/api/types";

import { saveTemplateAction, type ReportingActionState } from "./actions";

const METRIC_OPTIONS: Omit<TemplateMetric, "minimum_value" | "maximum_value">[] = [
  {
    metric_key: "revenue",
    label: "Revenue",
    data_type: "decimal",
    unit: "currency",
    is_required: true,
    sort_order: 0,
  },
  {
    metric_key: "expenses",
    label: "Expenses",
    data_type: "decimal",
    unit: "currency",
    is_required: true,
    sort_order: 1,
  },
  {
    metric_key: "customer_count",
    label: "Customers",
    data_type: "integer",
    unit: "people",
    is_required: true,
    sort_order: 2,
  },
  {
    metric_key: "new_customers",
    label: "New customers",
    data_type: "integer",
    unit: "people",
    is_required: true,
    sort_order: 3,
  },
  {
    metric_key: "employee_count",
    label: "Employees",
    data_type: "integer",
    unit: "people",
    is_required: true,
    sort_order: 4,
  },
  {
    metric_key: "cash_balance",
    label: "Cash balance",
    data_type: "decimal",
    unit: "currency",
    is_required: true,
    sort_order: 5,
  },
];

const INITIAL: ReportingActionState = {};

function Message({ state }: { state: ReportingActionState }) {
  if (!state.message) return null;
  const success = state.status === "success";
  return (
    <p
      role={success ? "status" : "alert"}
      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
        success
          ? "border-success/20 bg-success-soft text-success"
          : "border-danger/20 bg-danger-soft text-danger"
      }`}
    >
      {success ? (
        <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      ) : (
        <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      )}
      {state.message}
    </p>
  );
}

export function TemplateForm({
  template,
}: {
  template?: ReportingTemplate;
}) {
  const action = useMemo(
    () => saveTemplateAction.bind(null, template?.id ?? null),
    [template?.id],
  );
  const [state, formAction, pending] = useActionState(action, INITIAL);
  const [metrics, setMetrics] = useState<TemplateMetric[]>(
    template?.metrics.length
      ? template.metrics
      : METRIC_OPTIONS.map((metric) => ({
          ...metric,
          minimum_value: 0,
          maximum_value: null,
        })),
  );

  function updateMetric(
    key: TemplateMetric["metric_key"],
    update: Partial<TemplateMetric>,
  ) {
    setMetrics((current) =>
      current.map((metric) =>
        metric.metric_key === key ? { ...metric, ...update } : metric,
      ),
    );
  }

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <Message state={state} />
      {!template ? (
        <div className="space-y-1">
          <Label htmlFor="template-name">Template name</Label>
          <Input
            id="template-name"
            name="name"
            required
            maxLength={160}
            aria-invalid={state.fieldErrors?.name ? true : undefined}
          />
          {state.fieldErrors?.name ? (
            <p role="alert" className="text-xs text-danger">
              {state.fieldErrors.name}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {template.name} · current version {template.version}. Existing
          reporting periods keep their original version.
        </p>
      )}

      <div className="space-y-1">
        <Label htmlFor={`template-description-${template?.id ?? "new"}`}>
          Description
        </Label>
        <Input
          id={`template-description-${template?.id ?? "new"}`}
          name="description"
          defaultValue={template?.description ?? ""}
          maxLength={2000}
        />
      </div>

      <input type="hidden" name="metrics_json" value={JSON.stringify(metrics)} />
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-foreground">
          Metrics and validation rules
        </legend>
        {METRIC_OPTIONS.map((option) => {
          const metric = metrics.find(
            (item) => item.metric_key === option.metric_key,
          );
          return (
            <div
              key={option.metric_key}
              className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_auto_1fr_1fr]"
            >
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(metric)}
                  disabled={pending}
                  onChange={(event) => {
                    if (event.target.checked) {
                      setMetrics((current) =>
                        [...current, {
                          ...option,
                          minimum_value: 0,
                          maximum_value: null,
                        }].sort((a, b) => a.sort_order - b.sort_order),
                      );
                    } else {
                      setMetrics((current) =>
                        current.filter(
                          (item) => item.metric_key !== option.metric_key,
                        ),
                      );
                    }
                  }}
                  aria-label={`Include ${option.label}`}
                />
                <span>{option.label}</span>
                <span className="num text-xs text-muted-foreground">
                  ({option.metric_key})
                </span>
              </label>
              {metric ? (
                <>
                  <label className="flex items-center gap-1 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={metric.is_required}
                      disabled={pending}
                      onChange={(event) =>
                        updateMetric(option.metric_key, {
                          is_required: event.target.checked,
                        })
                      }
                    />
                    Required
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground">
                    Minimum
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={metric.minimum_value ?? ""}
                      disabled={pending}
                      onChange={(event) =>
                        (() => {
                          const raw = event.target.value;
                          const value = raw === "" ? null : Number(raw);
                          if (
                            value === null ||
                            (Number.isFinite(value) && value >= 0)
                          ) {
                            updateMetric(option.metric_key, {
                              minimum_value: value,
                            });
                          }
                        })()
                      }
                      aria-label={`${option.label} minimum`}
                    />
                  </label>
                  <label className="space-y-1 text-xs text-muted-foreground">
                    Maximum
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={metric.maximum_value ?? ""}
                      disabled={pending}
                      onChange={(event) =>
                        (() => {
                          const raw = event.target.value;
                          const value = raw === "" ? null : Number(raw);
                          if (
                            value === null ||
                            (Number.isFinite(value) && value >= 0)
                          ) {
                            updateMetric(option.metric_key, {
                              maximum_value: value,
                            });
                          }
                        })()
                      }
                      aria-label={`${option.label} maximum`}
                    />
                  </label>
                </>
              ) : null}
            </div>
          );
        })}
      </fieldset>
      {state.fieldErrors?.metrics ? (
        <p role="alert" className="text-xs text-danger">
          {state.fieldErrors.metrics}
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending
          ? "Saving…"
          : template
            ? "Create new version"
            : "Create template"}
      </Button>
    </form>
  );
}
