"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { ApiError } from "../api/client";
import { login, register } from "../api/endpoints";
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "./session";

export interface LoginState {
  error?: string;
}

export interface RegistrationState {
  error?: string;
}

async function setSessionCookie(accessToken: string): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

/**
 * Only same-origin, relative destinations are accepted. `//evil.example` and
 * `/\evil.example` are protocol-relative and are rejected.
 */
function safeNext(value: string): string {
  if (!value.startsWith("/")) return "/dashboard";
  if (value.startsWith("//") || value.startsWith("/\\")) return "/dashboard";
  return value;
}

export async function loginAction(
  _previous: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNext(String(formData.get("next") ?? "/dashboard"));

  if (!email || !password) {
    return { error: "Enter your email and password." };
  }

  let accessToken: string;
  try {
    const tokens = await login(email, password);
    accessToken = tokens.access_token;
  } catch (error) {
    if (error instanceof ApiError) return { error: error.message };
    throw error;
  }

  await setSessionCookie(accessToken);
  redirect(next);
}

export async function registerAction(
  _previous: RegistrationState,
  formData: FormData,
): Promise<RegistrationState> {
  const organizationName = String(formData.get("organization_name") ?? "").trim();
  const fullName = String(formData.get("full_name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const passwordConfirmation = String(formData.get("password_confirmation") ?? "");

  if (!organizationName || !fullName || !email || !password) {
    return { error: "Complete all fields to create your account." };
  }
  if (password.length < 12 || password.length > 256) {
    return { error: "Use a password between 12 and 256 characters." };
  }
  if (password !== passwordConfirmation) {
    return { error: "The passwords do not match." };
  }

  let accessToken: string;
  try {
    const tokens = await register({
      organization_name: organizationName,
      full_name: fullName,
      email,
      password,
    });
    accessToken = tokens.access_token;
  } catch (error) {
    if (error instanceof ApiError) return { error: error.message };
    throw error;
  }

  await setSessionCookie(accessToken);
  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
