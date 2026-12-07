# Phase 2 · Stage 3 — Frontend foundation

Status: **complete and verified locally**. Nothing is deployed; no URL has been
tested. Deployment is Stage 9.

## 1. What this stage delivers

A Next.js 15 application in `frontend-next/` that:

- authenticates against the existing FastAPI API without ever putting a token
  in browser-readable storage;
- renders every route in the Stage 2 information architecture, each reading real
  API data or explicitly stating what is not built yet;
- compiles, lints and type-checks with no errors and no warnings;
- has no fake data, no placeholder numbers and no business logic that duplicates
  the backend.

It is deliberately **not** the finished product. Decisions, charts, reporting
settings and the remaining workflow UI arrive in Stages 5–7.

## 2. Architecture as built

```
Browser ──httpOnly pp_session cookie──► Next.js server ──Bearer token──► FastAPI
                                          │
                                          ├─ Server Components: reads
                                          ├─ Server Actions: mutations
                                          └─ /api/reports/upload: upload progress
```

- `frontend-next/src/lib/api/client.ts` is `server-only`. It reads
  `API_BASE_URL`, forwards a bearer token, normalises error bodies
  (`{detail: string}`, `{detail: [...]}`, raw CSV-422 payloads) and maps
  401/403/404/409/422/503 to one message vocabulary.
- `frontend-next/src/lib/auth/session.ts` resolves the user with `GET /auth/me`
  on every server render. A 401 means *no session*; a 503 propagates as an error
  instead of silently logging the user out.
- `frontend-next/src/lib/auth/actions.ts` sets the cookie:
  `httpOnly`, `SameSite=Lax`, `Secure` in production, `path=/`,
  `maxAge=3600` — the same window as the API's 60-minute token
  (`backend/app/core/config.py:17`).
- `frontend-next/src/app/api/reports/upload/route.ts` is the single route
  handler, added because a Server Action cannot report upload progress. It
  forwards the file to `POST /reports/upload` unchanged; validation, idempotency
  and storage stay in the backend.
- No `localStorage`, no `sessionStorage`, no `NEXT_PUBLIC_*` secret, no generic
  API proxy.

## 3. Files created

| Area | Files |
| --- | --- |
| Design tokens | `src/app/globals.css` (Cobalt `#2563EB`, semantic pairs, chart series, tabular numerals, reduced-motion) |
| Fonts / shell | `src/app/layout.tsx` (Inter via `next/font`, Toaster, TooltipProvider) |
| API layer | `src/lib/api/{types,client,endpoints}.ts` |
| Auth | `src/lib/auth/{session,actions}.ts` |
| Presentational | `src/lib/{format,decimal,nav}.ts` |
| Shared components | `components/shared/{page-header,empty-state,error-state,status-badge,kpi-card,value,coverage-banner,coming-in-stage,validation-errors}.tsx` |
| Layout | `components/layout/{app-shell,brand,sidebar-nav,mobile-nav,user-menu}.tsx` |
| Routes | `/` (redirect), `/login`, `/dashboard`, `/companies`, `/companies/[id]`, `/companies/new`, `/reports`, `/reports/[id]`, `/upload`, `/review`, `/analytics`, `/activity`, `/settings/account`, `/forbidden`, `not-found`, `error` |
| Route handler | `src/app/api/reports/upload/route.ts` |
| Config | `next.config.ts` (`outputFileTracingRoot`, no `X-Powered-By`), `tsconfig.json` (`target: ES2022` for BigInt), `.env.example` |

## 4. Decisions worth recording

1. **Money is formatted from strings, never numbers.** `formatMoney` groups
   digits with a regex and pads decimals; `formatPercent` is the only float
   maths and is used for coverage counts, not money.
2. **`decimal.ts` uses `BigInt` on hundredths** for the one derived money number
   the UI may show (period deltas). No binary floats in the display path.
3. **`null` is rendered as “—” with `title="Not reported"`.** It is never
   coerced to zero.
4. **Schedule/period differences are disclosed**, not hidden:
   `CoverageBanner` lists every “latest approved period” and its company count.
5. **Role checks happen twice**: the route's `requireUser([...])` redirects to
   `/forbidden`, and the API enforces the same rule. Nav filtering is cosmetic.
6. **Query strings keep explicit empty values.** `status=` means “include
   inactive companies”; only `undefined`/`null` omit a parameter.
7. **The review queue is derived from the newest 200 submissions** because
   `GET /reports` has no filters yet (G1). Filtering for display is not
   authorisation, and the IDs come from the API.

## 5. Verification executed

| Check | Command | Result |
| --- | --- | --- |
| TypeScript | `npx tsc --noEmit` | 0 errors |
| ESLint | `npx eslint .` | 0 errors, 0 warnings |
| Production build | `npx next build` | compiled, 16/16 static pages generated, all app routes dynamic |
| Session gate | `GET /dashboard` with no cookie | `307 → /login` |
| Role gate | `viewer` → `GET /upload` | `307 → /forbidden` |
| Authenticated reads | `admin` → dashboard, companies, reports, review, analytics, activity, upload, settings | all `200` with real content |
| Anonymous upload | `POST /api/reports/upload` | `401` |
| Malformed upload | `POST` without a file | `400 {"detail":"Choose a CSV file to upload."}` |
| Valid upload through the app | `POST /api/reports/upload` (ACME-001, 2026-12) | `200`, `pending_review`, 1 valid row |
| Invalid upload through the app | same route, `revenue=abc` | `422`, `validation_failed`, `invalid_type` on row 2 |
| Result page | `GET /reports/{id}` for the new submission | `200`, shows filename, company, validation section |

Uploads asserted that a reporting month must already be registered
(`period_registered`); the UI states this next to the file input.

## 6. Known gaps

- **G1 not in use yet.** `GET /reports` returns no filters, no total count and
  no company/period fields, so the Reports page cannot filter or paginate and
  the review queue filters client-side.
- **No reporting-settings UI.** Templates and periods can only be created via
  the API, so a fresh install cannot register a period from the browser.
  Planned for Stage 5.
- **No review/decision controls.** The submission page shows state history but
  cannot approve or reject. Planned for Stage 5.
- **No charts.** Stage 6, after G12 adds year/month to company trends.
- **No frontend unit/E2E tests.** Verification is type-check, lint, build and
  live HTTP checks. Vitest + Playwright are Stage 7.
- **`npm audit`**: 2 advisories (1 moderate, 1 high) reported at scaffold time,
  not yet triaged.
- **Currency is a display symbol** (`NEXT_PUBLIC_CURRENCY_SYMBOL`), not a
  modelled attribute; the UI never claims multi-currency support.

## 7. Next stage

Stage 4: implement G1–G6 + G12 in the backend as one tested commit, then wire the
BFF auth flows (`login`, `logout`, session bootstrap) against the extended
contracts. Frontend CI (`lint`, `tsc`, `build`) was added to
`.github/workflows/ci.yml` in this stage.
