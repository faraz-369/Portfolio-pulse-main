import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { getApiBaseUrl } from "@/lib/api/client";
import { SESSION_COOKIE } from "@/lib/auth/session";

/**
 * The only browser-facing route that talks to the API directly, because a
 * Server Action cannot report upload progress. The session cookie stays
 * httpOnly; the browser sends it same-origin and this handler forwards the
 * bearer token. Nothing about the upload is re-implemented here — validation,
 * idempotency and storage all happen in FastAPI.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function problem(detail: string, status: number) {
  return NextResponse.json({ detail }, { status });
}

export async function POST(request: Request) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return problem("Your session has expired. Sign in again.", 401);

  let incoming: FormData;
  try {
    incoming = await request.formData();
  } catch {
    return problem("The upload could not be read. Try again.", 400);
  }

  const file = incoming.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return problem("Choose a CSV file to upload.", 400);
  }

  const body = new FormData();
  body.set("file", file, file.name);

  for (const key of [
    "template_id",
    "company_id",
    "reporting_period_id",
    "resubmission_of_id",
  ] as const) {
    const value = incoming.get(key);
    if (typeof value === "string" && value.length > 0) body.set(key, value);
  }

  let upstream: Response;
  const apiBaseUrl = getApiBaseUrl();
  try {
    upstream = await fetch(`${apiBaseUrl}/reports/upload`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
      body,
      cache: "no-store",
    });
  } catch {
    return problem("Can't reach the server. Try again.", 502);
  }

  /* A 422 carries the submission and its row errors, not an error envelope. */
  const payload = await upstream.text();
  return new NextResponse(payload, {
    status: upstream.status,
    headers: {
      "Content-Type":
        upstream.headers.get("content-type") ?? "application/json",
      "Cache-Control": "no-store",
    },
  });
}
