# Demo guide

A 10-minute script that exercises every part of the system and produces visible
evidence at each step. Use synthetic data only.

## 0. Start

```powershell
cd portfoliopulse-main
Copy-Item .env.example .env -ErrorAction SilentlyContinue
docker compose up -d
docker compose exec -e ENABLE_DEMO_SEEDING=true backend python -m scripts.seed_demo_data
start http://localhost:8501
```

Sign in as `admin@portfoliopulse.example.com` / `ChangeMe123!`.

## 1. Set the scene (30 s)

Say: "One tenant, ten synthetic companies, a versioned metric template, and a
review workflow. Analytics only count approved reports."

Show **Overview**: active companies, latest revenue, and the caption that says
the latest approved report per company is used and periods may differ.

## 2. Configure (1 min)

**Reporting** page:

- The default template has six metrics; show the version history.
- A reporting period is bound to a template version. Point out that changing the
  template later does not rewrite history.
- Create a period only if the demo tenant is empty.

## 3. Upload a valid file (1 min)

Create `acme-2026-01.csv`:

```csv
company_identifier,reporting_year,reporting_month,revenue,expenses,customer_count,new_customers,employee_count,cash_balance
ACME-001,2026,1,120000,80000,42,5,18,30000
```

Upload it on **Reporting**. Result: `pending_review`, 1 valid row.

## 4. Show a rejected file (2 min)

Upload a second file with two deliberate errors:

```csv
company_identifier,reporting_year,reporting_month,revenue,expenses,customer_count,new_customers,employee_count,cash_balance
ACME-001,2026,2,-5,80000,42,60,18,30000
```

Result: HTTP 422, status `validation_failed`, with:
- `revenue` → `below_minimum`,
- `new_customers` → `new_le_total` (60 > 42).

Open the submission's **errors** and **events**. Say: "Valid rows may be stored,
but a validation_failed submission is invisible to analytics."

## 5. Review and approve (2 min)

- Sign out, sign in as `analyst@portfoliopulse.example.com`.
- Open the valid submission, review it with a comment.
- Try to review a submission you uploaded yourself (if you uploaded one as
  analyst) — it is refused: separation of duties.
- Sign in as admin, **approve** the valid submission.

Point out the state history: `submitted → processing → pending_review →
approved`.

## 6. Analytics (1 min)

Back on **Overview** as admin:

- Revenue now includes the approved file.
- The rejected file is absent.
- Open the company detail: flows are totalled across periods, snapshots come
  from the latest period.

## 7. Prove tenant isolation (1 min)

If a second organisation exists, show that its companies and submissions are
invisible. If not, show `GET /api/v1/companies` for a company submitter returns
only their company.

Optional API proof:

```powershell
$t = (Invoke-RestMethod -Method Post -Uri http://localhost:8000/api/v1/auth/login `
  -ContentType 'application/json' `
  -Body '{"email":"admin@portfoliopulse.example.com","password":"ChangeMe123!"}').access_token
Invoke-RestMethod -Uri http://localhost:8000/api/v1/analytics/portfolio/overview `
  -Headers @{ Authorization = "Bearer $t" }
```

## 8. The honest close (30 s)

"This is a hardened demo, not a production system. The migration history is
metadata-driven, there is no rate limiting or token revocation, and the
authorisation matrix is sampled rather than exhaustively proven. The evidence
for what does work is in `docs/BASELINE_VERIFICATION.md`."

## Reset

```powershell
docker compose down -v      # removes the database volume
docker compose up -d
```

Destructive: only for the local demo volume, never for real data.
