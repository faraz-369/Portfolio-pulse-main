import { expect, test } from "@playwright/test";

const ADMIN_EMAIL = "admin@phase4.example.com";
const ANALYST_EMAIL = "analyst@phase4.example.com";
const TEMP_PASSWORD = "Phase4TestPassword123!";
const SUBMITTER_EMAIL = "submitter@phase4.example.com";
const SUBMITTER_PASSWORD = "Phase4Submitter123!";
const COMPANY_IDENTIFIER = "PHASE4-001";
const COMPANY_NAME = "Phase 4 E2E Company";
const TEMPLATE_NAME = "Phase 4 Monthly";

async function signIn(
  page: import("@playwright/test").Page,
  email: string,
  password: string,
) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");
}

async function signOut(page: import("@playwright/test").Page) {
  await page.getByRole("button").filter({ hasText: "Phase 4" }).first().click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/login");
}

test("completes company setup, correction, review, approval and analytics", async ({
  page,
}) => {
  await signIn(page, ADMIN_EMAIL, TEMP_PASSWORD);

  await page.goto("/reports");
  await expect(page.getByText("No submissions yet")).toBeVisible();

  await page.goto("/companies/new");
  await page.getByLabel("Identifier").fill(COMPANY_IDENTIFIER);
  await page.getByLabel("Name", { exact: true }).fill("Phase 4 Draft");
  await page.getByLabel("Industry").fill("Software");
  await page.getByRole("button", { name: "Create company" }).click();
  await expect(page.getByRole("heading", { name: "Phase 4 Draft" })).toBeVisible();
  const companyUrl = page.url();
  const companyId = companyUrl.split("/").pop();
  expect(companyId).toBeTruthy();

  await page.getByLabel("Name", { exact: true }).fill(COMPANY_NAME);
  await page.getByRole("button", { name: "Save company" }).click();
  await expect(page.getByRole("heading", { name: COMPANY_NAME })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Company details saved");

  await page.getByLabel("Full name").fill("Phase 4 Submitter");
  await page.getByLabel("Email").last().fill(SUBMITTER_EMAIL);
  await page.getByLabel("Temporary password").fill(SUBMITTER_PASSWORD);
  await page.getByRole("button", { name: "Create submitter" }).click();
  await expect(page.getByText(/Submitter account created\./)).toBeVisible();

  await page.getByRole("link", { name: "Reporting setup" }).click();
  await page.getByLabel("Template name").fill(TEMPLATE_NAME);
  await page.getByRole("button", { name: "Create template" }).click();
  await expect(
    page.getByText("Reporting template created.", { exact: true }),
  ).toBeVisible({ timeout: 30_000 });

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  await page.getByLabel("Year").fill(String(year));
  await page.getByLabel("Month").selectOption(String(month));
  await page
    .getByLabel("Template version", { exact: true })
    .selectOption({ label: `${TEMPLATE_NAME} · v1` });
  await page.getByRole("button", { name: "Create period" }).click();
  await expect(
    page.getByText("Reporting period created.", { exact: true }),
  ).toBeVisible({ timeout: 30_000 });

  await signOut(page);
  await signIn(page, SUBMITTER_EMAIL, SUBMITTER_PASSWORD);
  await page.goto("/upload");
  await page
    .getByLabel("Company")
    .selectOption({ label: `${COMPANY_NAME} · ${COMPANY_IDENTIFIER}` });
  await page.getByLabel("Reporting period").selectOption(
    { label: `${year}-${String(month).padStart(2, "0")}` },
  );

  const columns =
    "company_identifier,reporting_year,reporting_month,revenue,expenses,customer_count,new_customers,employee_count,cash_balance";
  await page.getByLabel("CSV file").setInputFiles({
    name: "phase4-invalid.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `${columns}\n${COMPANY_IDENTIFIER},${year},${month},-10,40,10,1,2,20\n`,
    ),
  });
  await page.getByRole("button", { name: "Validate and upload" }).click();
  await expect(page.getByText("The file was rejected by validation")).toBeVisible();
  await page.getByRole("link", { name: "Open submission" }).click();
  await expect(page.getByText("Validation", { exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "revenue" })).toBeVisible();
  await page.getByRole("link", { name: "Upload correction" }).click();

  await page.getByLabel("CSV file").setInputFiles({
    name: "phase4-corrected.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `${columns}\n${COMPANY_IDENTIFIER},${year},${month},100.25,40.10,10,1,2,20\n`,
    ),
  });
  await page.getByRole("button", { name: "Validate and upload" }).click();
  await expect(page.getByText("File accepted")).toBeVisible();
  await page.getByRole("link", { name: "Open submission" }).click();
  await page.waitForURL(/\/reports\/[^/]+$/, { timeout: 30_000 });
  const submissionUrl = page.url();
  await expect(page.getByText("Pending review", { exact: true })).toBeVisible();
  await expect(page.getByText("Correction of")).toBeVisible();

  await signOut(page);
  await signIn(page, ANALYST_EMAIL, TEMP_PASSWORD);
  await page.goto("/review");
  await page.getByRole("link", { name: "phase4-corrected.csv" }).click();
  await page.getByLabel(/Review note/).fill("Checked synthetic source values.");
  await page.getByRole("button", { name: "Record review" }).click();
  await expect(page.getByText("Reviewed", { exact: true })).toBeVisible();

  await signOut(page);
  await signIn(page, ADMIN_EMAIL, TEMP_PASSWORD);
  await page.goto(submissionUrl);
  await expect(page.getByText("Administrator decision", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Approve submission" }).click();
  await expect(page.getByText("Submission approved.")).toBeVisible();
  await expect(page.getByText("approved", { exact: true })).toBeVisible();

  await page.goto("/analytics");
  await page.getByLabel("Company").selectOption({ label: COMPANY_NAME });
  await page.getByLabel("Reporting period").selectOption(
    `${year}-${String(month).padStart(2, "0")}`,
  );
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByText("$100.25").first()).toBeVisible();
  await expect(page.getByText("$60.15").first()).toBeVisible();

  await page.goto("/activity");
  await expect(page.getByRole("heading", { name: "Activity" })).toBeVisible();
  await expect(page.getByText("submission approved")).toBeVisible();

  await page.goto(`/companies/${companyId}`);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Deactivate company" }).click();
  await expect(page.getByText("Company deactivated.")).toBeVisible();
  await expect(page.getByText("Inactive", { exact: true }).first()).toBeVisible();

  await signOut(page);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});
