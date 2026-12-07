import "server-only";

import type { ApiDetailItem } from "./types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly detail: unknown,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  get isForbidden(): boolean {
    return this.status === 403;
  }

  get isNotFound(): boolean {
    return this.status === 404;
  }

  get isConflict(): boolean {
    return this.status === 409;
  }

  /** CSV validation failures use 422 with a submission-shaped body. */
  get isValidationFailed(): boolean {
    return this.status === 422;
  }

  get isUnavailable(): boolean {
    return this.status === 503 || this.status === 0;
  }
}

/**
 * Resolve the server-only API URL when handling a request. Vercel service
 * bindings are available at function runtime, not during the build.
 */
export function getApiBaseUrl(): string {
  const backendUrl = process.env.BACKEND_URL;
  if (backendUrl) {
    return `${backendUrl.replace(/\/+$/, "")}/api/v1`;
  }
  if (process.env.VERCEL) {
    throw new ApiError(
      503,
      null,
      "The application server is not connected to its API. Contact support.",
    );
  }
  return (process.env.API_BASE_URL ?? "http://localhost:8000/api/v1").replace(
    /\/+$/,
    "",
  );
}

function messageFromDetail(detail: unknown, fallback: string): string {
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const parts = (detail as ApiDetailItem[])
      .map((item) => (item && typeof item.msg === "string" ? item.msg : null))
      .filter(Boolean);
    if (parts.length > 0) return parts.join("; ");
  }
  if (detail && typeof detail === "object") {
    const maybe = detail as { message?: unknown; detail?: unknown };
    if (typeof maybe.message === "string") return maybe.message;
    if (typeof maybe.detail === "string") return maybe.detail;
  }
  return fallback;
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  token?: string | null;
  signal?: AbortSignal;
  /** Defaults to no-store: every authenticated read must be fresh. */
  cache?: RequestCache;
}

interface Performed<T> {
  data: T;
  headers: Headers;
  status: number;
}

async function perform<T>(
  path: string,
  { method = "GET", body, token, signal, cache = "no-store" }: ApiRequestOptions,
): Promise<Performed<T>> {
  const url = `${getApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;

  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
      cache,
    });
  } catch {
    throw new ApiError(0, null, "Can't reach the server. Try again.");
  }

  if (response.status === 204) {
    return { data: undefined as T, headers: response.headers, status: 204 };
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }

  if (!response.ok) {
    const detail =
      payload && typeof payload === "object" && "detail" in payload
        ? (payload as { detail: unknown }).detail
        : payload;
    const message = messageFromDetail(
      detail,
      response.status === 401
        ? "Your session has expired. Sign in again."
        : response.status === 403
          ? "You don't have access to this."
          : response.status === 404
            ? "Not found."
            : response.status === 409
              ? "This conflicts with the current state."
              : response.status >= 500
                ? "The server couldn't complete that request."
                : "That request was rejected.",
    );
    throw new ApiError(response.status, detail, message);
  }

  return { data: payload as T, headers: response.headers, status: response.status };
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const { data } = await perform<T>(path, options);
  return data;
}

/**
 * List endpoints return a bare JSON array. When the backend adds
 * X-Total-Count (G4) this reads it; until then `total` is null and the UI
 * must fall back to "load more" rather than inventing a page count.
 */
export async function apiList<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<{ items: T[]; total: number | null }> {
  const { data, headers } = await perform<T[]>(path, options);
  const raw = headers.get("x-total-count");
  const parsed = raw === null ? Number.NaN : Number.parseInt(raw, 10);
  return { items: data ?? [], total: Number.isFinite(parsed) ? parsed : null };
}
