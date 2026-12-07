import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { ApiError } from "../api/client";
import { getMe } from "../api/endpoints";
import type { Role, User } from "../api/types";

export const SESSION_COOKIE = "pp_session";

/**
 * The token's server-side lifetime is 60 minutes by default. The cookie is
 * given the same window; there is no refresh token, so expiry means sign-in.
 */
export const SESSION_MAX_AGE_SECONDS = 60 * 60;

export async function getSessionToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? null;
}

/**
 * Resolve the signed-in user from the API, never from the token payload.
 * A 401 means "no session"; any other failure (503, network) is left to
 * propagate, because silently treating an outage as a logout is a lie.
 */
export async function getSessionUser(): Promise<User | null> {
  const token = await getSessionToken();
  if (!token) return null;

  try {
    return await getMe(token);
  } catch (error) {
    if (error instanceof ApiError && error.isUnauthorized) return null;
    throw error;
  }
}

export async function requireUser(allowed?: Role[]): Promise<User> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (allowed && !allowed.includes(user.role)) redirect("/forbidden");
  return user;
}

/** For pages that already called requireUser but also need the raw token. */
export async function requireToken(): Promise<string> {
  const token = await getSessionToken();
  if (!token) redirect("/login");
  return token;
}
