"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { ApiError } from "@/lib/api/client";
import { decideReport, reviewReport } from "@/lib/api/endpoints";
import { requireToken, requireUser } from "@/lib/auth/session";

const reviewSchema = z.object({
  comment: z.string().trim().max(2000),
});

const decisionSchema = z.object({
  reason: z.string().trim().max(2000),
});

export interface LifecycleActionState {
  status?: "success" | "error";
  message?: string;
  fieldErrors?: Record<string, string>;
}

export async function reviewSubmissionAction(
  submissionId: string,
  _previous: LifecycleActionState,
  formData: FormData,
): Promise<LifecycleActionState> {
  await requireUser(["admin", "analyst"]);
  const token = await requireToken();
  const parsed = reviewSchema.safeParse({
    comment: String(formData.get("comment") ?? ""),
  });
  if (!parsed.success) {
    return {
      status: "error",
      fieldErrors: { comment: parsed.error.issues[0]?.message ?? "Invalid comment." },
    };
  }

  try {
    await reviewReport(token, submissionId, parsed.data.comment || null);
  } catch (error) {
    if (error instanceof ApiError) {
      return {
        status: "error",
        message:
          error.status === 409
            ? "This submission cannot be reviewed in its current state, or it needs a different reviewer."
            : error.message,
      };
    }
    throw error;
  }

  revalidatePath(`/reports/${submissionId}`);
  revalidatePath("/review");
  return { status: "success", message: "Review recorded." };
}

export async function decideSubmissionAction(
  submissionId: string,
  decision: "approved" | "rejected",
  _previous: LifecycleActionState,
  formData: FormData,
): Promise<LifecycleActionState> {
  await requireUser(["admin"]);
  const token = await requireToken();
  const parsed = decisionSchema.safeParse({
    reason: String(formData.get("reason") ?? ""),
  });
  if (!parsed.success) {
    return {
      status: "error",
      fieldErrors: { reason: parsed.error.issues[0]?.message ?? "Invalid reason." },
    };
  }
  if (decision === "rejected" && !parsed.data.reason) {
    return {
      status: "error",
      fieldErrors: { reason: "A reason is required when rejecting a submission." },
    };
  }

  try {
    await decideReport(
      token,
      submissionId,
      decision,
      parsed.data.reason || null,
    );
  } catch (error) {
    if (error instanceof ApiError) {
      return {
        status: "error",
        message:
          error.status === 409
            ? "This submission must be reviewed before it can be decided."
            : error.message,
      };
    }
    throw error;
  }

  revalidatePath(`/reports/${submissionId}`);
  revalidatePath("/reports");
  revalidatePath("/review");
  revalidatePath("/analytics");
  revalidatePath("/activity");
  return {
    status: "success",
    message: decision === "approved" ? "Submission approved." : "Submission rejected.",
  };
}
