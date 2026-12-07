# Phase 2 — Stage 2: UX specification and design system

No frontend code exists yet. This document is the contract Stage 3 builds
against: routes, navigation, states, tokens, components, and the rules that keep
the UI honest about the data it displays.

Every data reference below names the endpoint from
`docs/PHASE2_STAGE1_INTEGRATION_MAP.md`. Anything marked **(new)** requires the
approved additive backend work (G1–G6, G12).

---

## 1. Design principles

1. **Numbers first, decoration last.** No chart, gradient or illustration unless
   it answers a question the user actually has.
2. **The backend is the truth.** The UI never recomputes totals, never filters
   approval state, never invents a figure. It formats and arranges.
3. **Say what the number means.** "Latest approved report per company, periods
   may differ" is part of the product, not a footnote.
4. **Every state is designed.** Loading, empty, partial, error, forbidden and
   stale are all normal states, not edge cases.
5. **Quiet by default.** One accent colour, restrained shadows, no animation
   that does not communicate change.

## 2. Users and jobs

| Role | Primary job | Success looks like |
|---|---|---|
| Admin | Keep the reporting system correct | Periods exist, submissions decided, exceptions visible |
| Analyst | Get clean data through review | Upload, see exactly what failed, review, hand to admin |
| Company submitter | Report the month without ambiguity | Upload once, know immediately if it was accepted |
| Viewer | Read approved figures | Find a trustworthy number in under 10 seconds |

## 3. Information architecture

### 3.1 Navigation by role

The sidebar is generated from the role returned by `GET /auth/me`. Hiding a link
is **not** authorisation: every route re-checks server-side and the API enforces
the role regardless.

| Section | Admin | Analyst | Submitter | Viewer |
|---|---|---|---|---|
| Dashboard | ✅ | ✅ | ✅ (own company) | ✅ |
| Companies | ✅ | ✅ | — | ✅ |
| Reports | ✅ | ✅ | ✅ (own) | ✅ |
| Upload | ✅ | ✅ | ✅ | — |
| Review | ✅ | ✅ | — | — |
| Analytics | ✅ | ✅ | — | ✅ |
| Activity | ✅ audit + processing | ✅ processing only | — | — |
| Settings | ✅ account, reporting, team | ✅ account | ✅ account | ✅ account |

Submitter navigation is deliberately short: **Overview, My company, Upload,
My submissions.** Four items, no dead ends.

### 3.2 Route map (App Router)

```
/                          redirect by role
/login
/dashboard
/companies
/companies/new             admin
/companies/[id]
/reports
/reports/[id]
/upload                    admin, analyst, submitter
/review                    admin, analyst
/review/[id]               admin, analyst
/analytics
/activity                  admin, analyst (tab-gated)
/settings/account
/settings/reporting        admin
/settings/team             admin
/forbidden                 403
/not-found                 404
```

Route protection lives in one place: a server-side layout that calls
`GET /auth/me` with the cookie, redirects to `/login?next=…` when it fails, and
renders the role-filtered shell. No client-side guard is trusted.

## 4. Page specifications

Each page lists **purpose**, **data**, **states**, and **failure behaviour**.
Skeletons mirror the final layout (no centred spinners).

### 4.1 `/login`

- Purpose: one job — authenticate.
- Data: `POST /auth/login` via a Server Action that sets the cookie.
- Layout: single centred card, 400 px, product name, email, password, submit.
- States: idle; submitting (button spinner, inputs disabled); invalid
  credentials (inline alert above the form, `role="alert"`, focus moved to it);
  service unavailable (503 → "Can't reach the server. Try again." with retry).
- Security: generic error text for any credential failure; no "email not found";
  `autocomplete="username"` / `current-password`; no password visibility toggle
  state persisted.
- Redirect: honours `?next=` only for same-origin relative paths.

### 4.2 `/dashboard`

Two variants chosen by role.

**Staff (admin, analyst, viewer)**

| Block | Data | Notes |
|---|---|---|
| KPI row | `GET /analytics/portfolio/overview` | Revenue, expenses, profit, customers, cash balance, active/total companies |
| Coverage banner | `periods_may_differ`, `latest_reporting_periods`, `metric_coverage` | Shown whenever more than one period is represented |
| Portfolio trend | `GET /analytics/portfolio/trends` **(new)** | One card, metric switcher |
| Pending review | `GET /reports?status=pending_review` **(new)** | Admin/analyst only; count + five most recent |
| Recent submissions | `GET /reports?limit=8` | Status, company, period, relative time |

**Submitter**

- `GET /analytics/companies/{own}/overview` — revenue, expenses, profit, latest
  customers, latest employees, latest cash balance, latest period.
- Their last five submissions (`GET /reports`), each with status and error count.
- Primary action: **Upload this month's report**.
- No portfolio totals: the endpoint returns 403 by design. The UI must not
  approximate them from the company list.

States: skeleton KPI cards + skeleton chart; empty ("No approved reports yet —
totals appear after the first approval"); error (inline card, retry, rest of the
page still renders because blocks fail independently).

### 4.3 `/companies`

- List: `GET /companies?search&industry&status&limit&offset`; filters are URL
  search params (bookmarkable, server-rendered).
- Columns: company, identifier, industry, status, latest approved period,
  actions.
- "Latest approved period" per row needs per-company data not present in the
  list response → **do not fake it**. Show it only on the detail page. The list
  shows name, identifier, industry, status.
- Pagination: `X-Total-Count` **(new)**; otherwise "Load more" with
  `limit`/`offset`.
- Empty: "No companies match these filters" + clear-filters action.
- Admin actions: create, edit, deactivate (confirm dialog naming the company).
- Submitter: redirected away from this route entirely.

### 4.4 `/companies/[id]`

- Header: name, identifier, industry, status badge, website.
- Summary: `GET /analytics/companies/{id}/overview` — flow totals and latest
  snapshot values, each labelled "Total across N approved periods" or "Latest
  period (Jan 2026)".
- Trend: `GET /analytics/companies/{id}/trends` **(new: year/month)**.
- Reporting history: `GET /reports?company_id=` **(new)**.
- Admin: add submitter dialog (`POST /companies/{id}/submitters`), edit, deactivate.
- 404 and 403 both render `/not-found`-style copy; never reveal that another
  tenant's company exists.

### 4.5 `/reports`

- Data: `GET /reports?status&company_id&reporting_period_id&limit&offset`
  **(new filters and fields)**.
- Columns: file, company, period, status, rows (valid/invalid), submitted.
- Filters: status (all seven states), company (admin/analyst/viewer), period.
- Row click → `/reports/[id]`.
- Empty: "No submissions yet" + Upload action for permitted roles.
- The list must show company and period, otherwise it is unusable — this is why
  G1 is a prerequisite, not a nicety.

### 4.6 `/reports/[id]`

Sections, in order:

1. **Summary** — filename, status badge, company, period, template version,
   submitted at, row counts. `GET /reports/{id}`.
2. **Validation** — `GET /reports/{id}/errors`, grouped by rule with counts,
   expandable rows. Zero errors → "No validation errors" (not an empty box).
3. **Submitted data** — `GET /reports/{id}/metrics` **(new)**: read-only table of
   the parsed metric values. Money right-aligned and tabular.
4. **Timeline** — `GET /reports/{id}/events`: state, actor name **(new)**, time,
   reason.
5. **Processing log** — `GET /reports/{id}/logs`, collapsed by default.
6. **Actions** — review (admin/analyst, hidden when the caller uploaded it, and
   the 409 is still handled), decide (admin, only when reviewed).

If any section fails, that section shows an error with retry; the page does not
blank out.

### 4.7 `/upload`

- Drop zone + file picker; accepts `.csv` only; displays "CSV, up to 2 MiB".
- Client pre-checks extension and size (fast feedback), server re-checks (truth).
- Optional period/template selection: when the user picks a period, pass its
  `template_id` — this avoids ISS-014's inactive-template edge.
- Progress: XHR to the BFF upload route; the bar reflects **browser → BFF**.
  After 100% the state becomes "Validating…" (indeterminate) because server-side
  validation time is not observable. Honest labelling beats a fake percentage.
- Success (200): status, valid/invalid counts, link to the report.
- Replay (`idempotent_replay: true`): "This file was already submitted on …"
  with a link to the original. Not an error.
- CSV rejection (422 with `errors[]`): render the validation table inline, keep
  the file selected, offer "Download error report" (client-generated CSV from the
  response) and "Fix and re-upload".
- 400: extension/size/template message verbatim from the server.
- Empty file: server returns 422 `empty_rows`; show it as a validation error, not
  a crash.

### 4.8 `/review` and `/review/[id]`

- Queue: `GET /reports?status=pending_review` **(new)**, oldest first (waiting
  time matters), with age column.
- Detail: same sections as `/reports/[id]` plus a sticky action bar.
- Review action: `POST /review` with optional comment; 409 → "This submission
  was already reviewed or its state changed" + refresh.
- Decision: `POST /decision`; approve needs confirmation; reject requires a
  reason (validated client-side and server-side). 409 → refresh, never retry
  blindly.
- Self-review: the button is hidden when `reviewed_by`/uploader matches the
  current user, but a direct call still returns 409 and is surfaced as an
  explanation, not a generic error.

### 4.9 `/analytics`

- Portfolio trend **(new)**, coverage by period **(new)**, company comparison
  table using `GET /companies` + per-company overview only for the selected
  company (no N+1 fan-out across the page).
- Period comparison: latest vs previous point from the trend response, computed
  with a decimal-string helper, labelled "change vs previous period".
- Explicit disclosure of flow vs snapshot and of mixed periods.

### 4.10 `/activity`

- Admin: tabs for audit log (`GET /audit-logs`) and processing log
  (`GET /processing-logs`).
- Analyst: processing tab only. The audit tab is not rendered, and the route
  returns 403 if called anyway.
- Columns: time, actor **(new)**, action/event, entity, details.
- Filters: client-side over the loaded page (backend supports only `limit`);
  documented limitation, not hidden.

### 4.11 `/settings/*`

- **Account** (all roles): change password (`POST /auth/change-password`).
  Success message states that other sessions remain valid (there is no
  revocation) — true and relevant.
- **Reporting** (admin): template list with versions and active flag; create
  template; create new version; period list; create period. No edit/close
  (unsupported — G7).
- **Team** (admin): company submitters, created from a company context. No
  general user directory until G5; after G5, a read-only user list.

## 5. Layout and responsiveness

```
┌──────────┬────────────────────────────────────────────┐
│ sidebar  │ topbar: breadcrumb · org · user menu        │
│ 240px    ├────────────────────────────────────────────┤
│          │ page header (h1, description, actions)      │
│          │ content, max-width 1440, padding 24–32      │
└──────────┴────────────────────────────────────────────┘
```

| Breakpoint | Behaviour |
|---|---|
| ≥1280 | Sidebar 240 px fixed; tables full width |
| 1024–1279 | Sidebar 240 px; content padding 24 |
| 768–1023 | Sidebar collapses to 64 px icon rail with tooltips |
| <768 | Sidebar becomes a sheet opened from the topbar; tables become stacked definition cards; filter bar becomes a sheet |

Rules:

- Page padding: 16 (mobile), 24 (tablet), 32 (desktop).
- Content max width 1440; forms max 640; dialogs 480/560.
- No horizontal scrolling for page content; wide tables scroll inside their own
  container with a visible edge shadow.
- Touch targets ≥44×44 on touch breakpoints.

## 6. Design tokens

Tailwind v4 CSS-first variables; shadcn/ui reads the same values.

### 6.1 Colour

| Token | Hex | Use |
|---|---|---|
| `--bg` | `#FFFFFF` | Page background |
| `--surface` | `#F8FAFC` | Cards, sidebar |
| `--surface-2` | `#F1F5F9` | Table header, hover |
| `--border` | `#E2E8F0` | Default border |
| `--border-strong` | `#CBD5E1` | Inputs, focus-adjacent |
| `--ink` | `#0F172A` | Primary text |
| `--ink-muted` | `#475569` | Secondary text |
| `--ink-subtle` | `#64748B` | Metadata, axis labels |
| `--accent` | `#2563EB` | Primary action, links |
| `--accent-hover` | `#1D4ED8` | Hover |
| `--accent-soft` | `#EFF6FF` | Selected nav, info surface |
| `--success` | `#15803D` | Approved, positive |
| `--warning` | `#B45309` | Pending, attention |
| `--danger` | `#B91C1C` | Rejected, destructive |
| `--info` | `#1D4ED8` | Processing, neutral info |

Contrast measured with the WCAG relative-luminance formula (not estimated):

| Pair | Ratio | AA normal text (4.5) |
|---|---|---|
| `--ink` on white | 17.85 | Pass |
| `--ink-muted` on white | 7.58 | Pass |
| `--ink-subtle` on white | 4.76 | Pass |
| `--ink-subtle` on `--surface` | 4.55 | Pass |
| `--accent` on white | 5.17 | Pass |
| white on `--accent` | 5.17 | Pass |
| `--success` on white | 5.02 | Pass |
| `--warning` on white | 5.02 | Pass |
| `--danger` on white | 6.47 | Pass |
| approved `#14532D` on `#DCFCE7` | 8.30 | Pass |
| rejected `#7F1D1D` on `#FEE2E2` | 8.20 | Pass |
| pending `#78350F` on `#FEF3C7` | 8.15 | Pass |
| processing `#1E3A8A` on `#DBEAFE` | 8.49 | Pass |
| draft `#334155` on `#E2E8F0` | 8.40 | Pass |

Borders and chart gridlines are non-text and only need 3:1 against adjacent
colours; they are used at 1 px and never as the sole carrier of meaning.

Status is always **icon + text + colour**, never colour alone (colour-vision
deficiency).

### 6.2 Typography

Inter via `next/font` (self-hosted, no layout shift). Base 14 px — data-dense,
still readable. All numerals in tables, KPIs and axes use
`font-variant-numeric: tabular-nums`.

| Token | Size / line height | Weight | Use |
|---|---|---|---|
| `text-xs` | 12 / 16 | 500 | Badges, metadata |
| `text-sm` | 13 / 20 | 400 | Table cells, secondary |
| `text-base` | 14 / 22 | 400 | Body, inputs |
| `text-md` | 16 / 24 | 500 | Section lead |
| `text-lg` | 20 / 28 | 600 | Card title, h3 |
| `text-xl` | 24 / 32 | 600 | Page section, h2 |
| `text-2xl` | 30 / 36 | 600 | Page title, h1 |
| `text-3xl` | 36 / 40 | 600 | KPI value (large screens) |

No font weight below 400, no letter-spacing tricks, no all-caps except 11 px
table section labels with 0.04em tracking.

### 6.3 Spacing and sizing

4 px base: 4, 8, 12, 16, 24, 32, 40, 48, 64.

| Element | Value |
|---|---|
| Control height | 36 (sm 32, lg 40) |
| Table row | 44 |
| Sidebar item | 36 |
| Page header gap | 24 |
| Card padding | 20 (mobile 16) |
| Section gap | 32 |

### 6.4 Radius, border, shadow

| Token | Value | Use |
|---|---|---|
| `--radius-sm` | 6 px | Inputs, buttons |
| `--radius-md` | 8 px | Cards, dialogs |
| `--radius-lg` | 12 px | Panels, chart containers |
| `--radius-pill` | 999 px | Badges, avatars |
| `--shadow-xs` | `0 1px 2px rgb(15 23 42 / .06)` | Cards |
| `--shadow-sm` | `0 1px 3px rgb(15 23 42 / .08), 0 1px 2px rgb(15 23 42 / .04)` | Dropdowns |
| `--shadow-md` | `0 8px 24px rgb(15 23 42 / .10)` | Dialogs, sheets |

One-pixel borders everywhere; shadows only for elevation that means something
(overlay layers).

### 6.5 Motion

- 120 ms for hover/press, 180 ms for overlays, `ease-out`.
- No parallax, no entrance animations on data, no bouncing.
- `prefers-reduced-motion: reduce` disables transitions and skeleton shimmer.

### 6.6 Z-index

`base 0 · sticky 10 · dropdown 20 · overlay 30 · dialog 40 · toast 50`.

## 7. Component inventory

shadcn/ui primitives, themed by the tokens above:

`Button`, `Input`, `Textarea`, `Select`, `Checkbox`, `RadioGroup`, `Switch`,
`Label`, `Form`, `Badge`, `Card`, `Table`, `Tabs`, `Dialog`, `AlertDialog`,
`DropdownMenu`, `Tooltip`, `Popover`, `Sheet`, `Skeleton`, `Separator`,
`Breadcrumb`, `Avatar`, `Sonner` (toasts), `Pagination`.

Custom components (each owns one job):

| Component | Responsibility |
|---|---|
| `AppShell` | Sidebar + topbar + content, role-aware nav |
| `PageHeader` | h1, description, actions slot |
| `KpiCard` | Label, value, unit, definition tooltip, optional delta |
| `StatusBadge` | Maps the seven submission states to icon + label + tone |
| `DataTable` | Column config, empty/loading/error slots, sticky header, numeric alignment |
| `EmptyState` | Icon, title, explanation, single primary action |
| `ErrorState` | Message, retry, request id when available |
| `PeriodLabel` | `Jan 2026` from `{year, month}` |
| `Money` | Decimal-string formatting, never float |
| `CoverageBanner` | `periods_may_differ` explanation |
| `FileDropzone` | Drag/drop, validation, progress, keyboard-operable |
| `ValidationErrors` | Grouped by rule, expandable rows |
| `EventTimeline` | State transitions with actor and reason |
| `ChartCard` | Title, subtitle, actions, chart/table toggle, empty/loading |
| `TrendChart` | Recharts line/bar with accessible table fallback |
| `ConfirmDialog` | Irreversible actions, typed reason where required |
| `RoleGate` | Renders children only for allowed roles (UX only) |

Every component that shows data accepts `value: T | null` and has a defined
`null` rendering. There is no implicit `0`.

## 8. Data presentation rules

These are product rules, not styling preferences.

1. **Money is a string.** `formatMoney("120000.00")` groups digits without
   converting to a float. Sums are never recalculated in the browser.
2. **`null` means not reported.** Render `—` with the tooltip "Not reported".
   Never `0`, never `$0`, never an empty cell.
3. **Flows vs snapshots.** Revenue, expenses, new customers and profit are
   totals across approved periods. Customers, employees and cash balance are
   point-in-time values from the latest approved period. Each KPI card carries
   its basis in the label or tooltip.
4. **Mixed periods are disclosed.** When `periods_may_differ` is true, a banner
   states that portfolio totals combine each company's latest approved report,
   and links to the period breakdown.
5. **Freshness.** "Data through Jan 2026" derives from the maximum period in
   `latest_reporting_periods`, not from the current date.
6. **Approved only.** No component computes totals from `/reports`. The
   analytics endpoints are the only source of aggregate figures.
7. **Profit is server-computed.** `total_profit` and `profit` are rendered as
   received; the UI never subtracts expenses from revenue for a headline number.
8. **Coverage is explicit.** "8 of 10 companies reported revenue" comes from
   `metric_coverage` and `active_companies`.

## 9. Chart specification

Three charts, each with a real source. No decorative charts.

### C1 — Portfolio trend (Dashboard, Analytics)

- **Question:** are revenue and expenses moving in a healthy direction across
  the portfolio?
- **Source:** `GET /analytics/portfolio/trends` **(new)**.
- **Aggregation (server):** per `(year, month)`, sum the flow metrics of
  approved submissions for that period, and count distinct companies reporting.
  No client-side aggregation.
- **Encoding:** x = period, y = money; two lines (revenue, expenses) and an
  optional profit bar. One metric switch for new customers.
- **Missing data:** a period with no approved reports is a gap, not zero. The
  line breaks (`connectNulls={false}`).
- **Empty:** fewer than two periods → EmptyState "Trends appear after two
  approved periods", with the current totals still visible.
- **Tooltip:** period, revenue, expenses, profit, companies reporting,
  "n of m companies" coverage.
- **Accessibility:** "View as table" toggle renders the identical series; the
  chart itself is `aria-hidden` with a text summary above it.

### C2 — Reporting coverage (Analytics)

- **Question:** which periods are trustworthy, and where are the gaps?
- **Source:** `GET /analytics/portfolio/trends` **(new)** —
  `companies_reporting` vs active companies.
- **Encoding:** vertical bars per period, y = company count, with a reference
  line at the active-company count.
- **Missing:** periods with zero reports are shown as zero-height bars with the
  label "no reports".
- **Empty:** no approved reports → EmptyState, no chart frame.
- **Accessibility:** table fallback; each bar has an accessible label
  ("Jan 2026: 7 of 10 companies").

### C3 — Company performance trend (Company detail)

- **Question:** how has this company's revenue and expense base moved?
- **Source:** `GET /analytics/companies/{id}/trends` **(new: year/month)**.
- **Aggregation:** already per approved period, one point per period, oldest
  first. No client maths.
- **Encoding:** lines for revenue and expenses; profit as a secondary bar,
  toggled off by default to avoid a dual-axis trap.
- **Missing:** `null` breaks the line.
- **Empty:** "No approved reports for this company yet."
- **Accessibility:** table fallback with period, revenue, expenses, profit,
  customers.

**Not built:** revenue-by-company bar charts, pie charts of "market share", or
any chart requiring per-company aggregates that no endpoint returns. Adding one
would mean inventing data.

## 10. Forms and validation

- React Hook Form + Zod, one schema per form, shared with the TypeScript types.
- Client validation mirrors the server's *shape* (required, length, email,
  password ≥12) but never replaces it. The server's 422 is authoritative.
- FastAPI 422 (`detail: [{loc, msg, type}]`) maps `loc` to the field path; a
  message that cannot be mapped is shown at form level.
- CSV 422 (`{submission_id, status, errors[]}`) is **not** a form error; it is a
  validation result and renders in the upload result panel.
- Submit buttons show a pending state and are disabled during submission; forms
  are never double-submitted.
- Errors use `aria-describedby`; the first invalid field receives focus on
  submit; error text is announced via `role="alert"`.
- Unsaved-changes guard on dialogs with text input (confirm before discard).

## 11. HTTP status → UI behaviour

| Status | Where | Behaviour |
|---|---|---|
| 401 | any fetch | Redirect to `/login?next=`; clear cookie. Never a toast loop |
| 403 | page | `/forbidden` with the role and a safe link; never retry automatically |
| 404 | detail | Not-found panel inside the shell; same copy for "not yours" and "doesn't exist" |
| 409 | review/decision | Explain the state conflict, offer refresh; no automatic retry |
| 409 | company create/update | Field-level "identifier already exists" |
| 422 | JSON form | Field errors; keep input |
| 422 | CSV upload | Validation results panel |
| 400 | upload | Message from the server (extension, size, template) |
| 503 | any | Inline "Service unavailable" with retry and a note that data was not changed |
| Network | any | "Can't reach the server" + retry; only for mutations, state that the action may not have been applied |
| 5xx | any | Generic error, retry, request id if the proxy captures one |

Errors are never swallowed: every `catch` either renders an error state or
rethrows to an error boundary.

## 12. Loading, empty and partial states

| Situation | Pattern |
|---|---|
| Page data | Skeleton matching the layout (cards, rows), `aria-busy="true"` |
| Section data | Section-level skeleton; the rest of the page stays interactive |
| Mutation | Button pending state + `aria-live` confirmation |
| Empty list | Icon, specific sentence, one action |
| Empty metric | `—` + "Not reported" tooltip |
| Partial failure | Section error card with retry; page does not blank |
| Stale/refresh | Subtle "Refreshing…" indicator, content stays readable |

Copy examples:

- Empty companies: "No companies yet. Add the first company to start collecting reports."
- Empty reports: "No submissions yet. Upload a CSV to create the first one."
- Empty review queue: "Nothing waiting for review. New uploads appear here."
- Empty analytics: "No approved reports yet. Totals appear after the first approval."

## 13. Accessibility acceptance checklist (WCAG 2.2 AA)

- One `<main>` landmark, one `<h1>` per page, logical heading order.
- Skip link to content as the first focusable element.
- Visible focus ring: 2 px `--accent`, 2 px offset, on every interactive element.
- All inputs have labels; placeholders are never labels.
- Tables use `<caption>`, `<th scope>`, and real header cells.
- Status conveyed by icon + text, not colour alone.
- Charts have a table alternative and a text summary.
- Dialogs trap focus, restore it on close, close on `Escape`, and are labelled.
- Toasts are `aria-live="polite"`; errors use `role="alert"`.
- Keyboard: all actions reachable; drag-and-drop has a file-picker equivalent.
- Contrast verified above; re-check any new pair before shipping.
- Touch targets ≥44 px; no hover-only controls.
- `prefers-reduced-motion` respected.
- Language set on `<html lang="en">`; page titles unique per route.

## 14. Copy conventions

- Sentence case for labels, titles, buttons. No exclamation marks.
- Verbs for actions: "Upload report", "Approve submission", "Add company".
- Numbers always formatted; never "a lot", never "N/A" for a missing metric.
- Periods as `Jan 2026`; timestamps as relative ("2 hours ago") with an absolute
  value in `title`.
- Errors say what happened and what to do: "This file has 3 invalid rows. Fix
  them and upload again."
- No "Oops", no humour in errors, no blame.

## 15. Performance choices

| Choice | Why |
|---|---|
| Server Components for reads | Data fetched on the server with the cookie; no token in the browser, less client JS |
| Server Actions for mutations | Cookie stays server-side; one code path for validation and redirect |
| URL search params for filters | Bookmarkable, shareable, server-rendered, no client state library |
| One route handler for upload | XHR upload progress is only measurable in the browser |
| Recharts only on chart pages | Keeps the initial bundle smaller; charts are client components |
| `next/font` for Inter | No external request, no layout shift |
| No global state library | Session comes from the server; filters from the URL; forms from RHF |

Budgets (to verify in Stage 8, not assumptions): first-load JS under 180 kB
gzipped per route, LCP under 2.5 s on a mid-tier laptop against a local API,
no layout shift from charts (fixed-height containers).

## 16. Explicit non-goals for the UI

- No dark mode in v1.
- No drag-and-drop column mapping.
- No Excel/PDF export.
- No notifications or email.
- No user CRUD beyond company submitters (until G5 is decided).
- No template editing or period closing (backend does not support it).
- No fabricated example figures in production builds; demo data comes from the
  seed script.

## 17. Stage 3 entry criteria

1. This document approved (tokens, navigation, page list).
2. Backend additions G1–G6 + G12 implemented and tested — or explicitly
   deferred, with the affected UI marked as limited.
3. Auth decision implemented as BFF (Stage 4), with the cookie contract agreed:
   `pp_session`, `httpOnly`, `Secure` in production, `SameSite=Lax`, path `/`.
4. A running API reachable from the Next.js dev server.
