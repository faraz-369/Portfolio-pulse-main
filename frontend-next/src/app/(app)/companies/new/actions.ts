"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { ApiError } from "@/lib/api/client";
import { createCompany } from "@/lib/api/endpoints";
import { requireToken, requireUser } from "@/lib/auth/session";

const schema = z.object({
  identifier: z
    .string()
    .trim()
    .min(2, "Use at least 2 characters.")
    .max(50, "Use at most 50 characters."),
  name: z
    .string()
    .trim()
    .min(2, "Use at least 2 characters.")
    .max(160, "Use at most 160 characters."),
  industry: z
    .string()
    .trim()
    .min(2, "Use at least 2 characters.")
    .max(100, "Use at most 100 characters."),
  description: z.string().trim().max(2000, "Use at most 2000 characters."),
  website: z.string().trim().max(255, "Use at most 255 characters."),
});

export interface CreateCompanyState {
  error?: string;
  fieldErrors?: Record<string, string>;
}

export async function createCompanyAction(
  _previous: CreateCompanyState,
  formData: FormData,
): Promise<CreateCompanyState> {
  await requireUser(["admin"]);
  const token = await requireToken();

  const parsed = schema.safeParse({
    identifier: String(formData.get("identifier") ?? ""),
    name: String(formData.get("name") ?? ""),
    industry: String(formData.get("industry") ?? ""),
    description: String(formData.get("description") ?? ""),
    website: String(formData.get("website") ?? ""),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (typeof key === "string" && !fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return { fieldErrors };
  }

  let company;
  try {
    company = await createCompany(token, {
      identifier: parsed.data.identifier,
      name: parsed.data.name,
      industry: parsed.data.industry,
      description: parsed.data.description || null,
      website: parsed.data.website || null,
    });
  } catch (error) {
    if (error instanceof ApiError) {
      return {
        error:
          error.status === 409
            ? "That identifier is already used in your organisation."
            : error.message,
      };
    }
    throw error;
  }

  redirect(`/companies/${company.id}`);
}
