"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { ApiError } from "@/lib/api/client";
import {
  createPeriod,
  createTemplate,
  createTemplateVersion,
} from "@/lib/api/endpoints";
import { requireToken, requireUser } from "@/lib/auth/session";

const metricSchema = z
  .object({
    metric_key: z.enum([
      "revenue",
      "expenses",
      "customer_count",
      "new_customers",
      "employee_count",
      "cash_balance",
    ]),
    label: z.string().trim().min(1).max(120),
    data_type: z.enum(["decimal", "integer"]),
    unit: z.string().trim().min(1).max(40),
    is_required: z.boolean(),
    minimum_value: z.number().nonnegative().nullable(),
    maximum_value: z.number().nonnegative().nullable(),
    sort_order: z.number().int().nonnegative(),
  })
  .refine(
    (metric) =>
      metric.minimum_value === null ||
      metric.maximum_value === null ||
      metric.minimum_value <= metric.maximum_value,
    { message: "Minimum value cannot exceed maximum value." },
  );

const metricsSchema = z
  .array(metricSchema)
  .min(1, "Select at least one metric.")
  .max(6, "A template can contain at most six metrics.")
  .superRefine((metrics, context) => {
    const seen = new Set<string>();
    for (const [index, metric] of metrics.entries()) {
      if (seen.has(metric.metric_key)) {
        context.addIssue({
          code: "custom",
          path: [index, "metric_key"],
          message: "Metric keys must be unique.",
        });
      }
      seen.add(metric.metric_key);
    }
  });

const periodSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  template_id: z.string().min(1, "Choose an active template."),
});

export interface ReportingActionState {
  status?: "success" | "error";
  message?: string;
  fieldErrors?: Record<string, string>;
}

function fieldErrors(
  issues: { path: PropertyKey[]; message: string }[],
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const path = issue.path[0];
    const field = typeof path === "string" ? path : "metrics";
    if (!errors[field]) {
      errors[field] = issue.message;
    }
  }
  return errors;
}

export async function saveTemplateAction(
  templateId: string | null,
  _previous: ReportingActionState,
  formData: FormData,
): Promise<ReportingActionState> {
  await requireUser(["admin"]);
  const token = await requireToken();
  const rawMetrics = formData.get("metrics_json");
  if (typeof rawMetrics !== "string") {
    return { status: "error", message: "Select at least one metric." };
  }

  let decodedMetrics: unknown;
  try {
    decodedMetrics = JSON.parse(rawMetrics);
  } catch {
    return { status: "error", message: "Metric definitions could not be read." };
  }
  const metrics = metricsSchema.safeParse(decodedMetrics);
  if (!metrics.success) {
    return {
      status: "error",
      fieldErrors: fieldErrors(metrics.error.issues),
    };
  }

  const description = String(formData.get("description") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  if (!templateId && name.length < 2) {
    return {
      status: "error",
      fieldErrors: { name: "Use at least 2 characters." },
    };
  }
  if (!templateId && name.length > 160) {
    return {
      status: "error",
      fieldErrors: { name: "Use at most 160 characters." },
    };
  }
  if (description.length > 2000) {
    return {
      status: "error",
      fieldErrors: { description: "Use at most 2000 characters." },
    };
  }

  try {
    if (templateId) {
      await createTemplateVersion(token, templateId, {
        description: description || null,
        metrics: metrics.data,
      });
    } else {
      await createTemplate(token, {
        name,
        description: description || null,
        metrics: metrics.data,
      });
    }
  } catch (error) {
    if (error instanceof ApiError) {
      return {
        status: "error",
        message:
          error.status === 409
            ? "A template with that name already exists."
            : error.message,
      };
    }
    throw error;
  }

  revalidatePath("/reporting");
  revalidatePath("/upload");
  return {
    status: "success",
    message: templateId
      ? "A new immutable template version was created."
      : "Reporting template created.",
  };
}

export async function createPeriodAction(
  _previous: ReportingActionState,
  formData: FormData,
): Promise<ReportingActionState> {
  await requireUser(["admin"]);
  const token = await requireToken();
  const parsed = periodSchema.safeParse({
    year: formData.get("year"),
    month: formData.get("month"),
    template_id: formData.get("template_id"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      fieldErrors: fieldErrors(parsed.error.issues),
    };
  }

  try {
    await createPeriod(token, parsed.data);
  } catch (error) {
    if (error instanceof ApiError) {
      return {
        status: "error",
        message:
          error.status === 409
            ? "A reporting period already exists for that month."
            : error.message,
      };
    }
    throw error;
  }

  revalidatePath("/reporting");
  revalidatePath("/upload");
  revalidatePath("/reports");
  return { status: "success", message: "Reporting period created." };
}
