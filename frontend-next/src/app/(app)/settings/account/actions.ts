"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { ApiError } from "@/lib/api/client";
import { changePassword } from "@/lib/api/endpoints";
import { requireToken, requireUser } from "@/lib/auth/session";

const schema = z
  .object({
    current_password: z.string().min(1, "Enter your current password."),
    new_password: z
      .string()
      .min(12, "Use at least 12 characters.")
      .max(256, "Use at most 256 characters."),
    confirm_password: z.string().min(1, "Repeat the new password."),
  })
  .refine((data) => data.new_password === data.confirm_password, {
    message: "The two new passwords don’t match.",
    path: ["confirm_password"],
  })
  .refine((data) => data.new_password !== data.current_password, {
    message: "Choose a password you haven’t used here before.",
    path: ["new_password"],
  });

export interface PasswordState {
  status?: "success" | "error";
  message?: string;
  fieldErrors?: Record<string, string>;
}

export async function changePasswordAction(
  _previous: PasswordState,
  formData: FormData,
): Promise<PasswordState> {
  await requireUser();
  const token = await requireToken();

  const parsed = schema.safeParse({
    current_password: String(formData.get("current_password") ?? ""),
    new_password: String(formData.get("new_password") ?? ""),
    confirm_password: String(formData.get("confirm_password") ?? ""),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (typeof key === "string" && !fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return { status: "error", fieldErrors };
  }

  try {
    await changePassword(
      token,
      parsed.data.current_password,
      parsed.data.new_password,
    );
  } catch (error) {
    if (error instanceof ApiError) {
      return {
        status: "error",
        message:
          error.status === 400
            ? "That current password is incorrect."
            : error.message,
      };
    }
    throw error;
  }

  revalidatePath("/settings/account");
  return {
    status: "success",
    message: "Password changed. Your session stays signed in.",
  };
}
