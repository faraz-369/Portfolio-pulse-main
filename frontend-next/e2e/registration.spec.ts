import { expect, test } from "@playwright/test";

test("registers an organization admin, persists the session, and allows sign-out", async ({
  page,
}) => {
  page.on("pageerror", (error) =>
    console.log("Browser page error:", error.stack ?? error.message),
  );
  page.on("console", (message) => {
    if (message.type() === "error") {
      console.log("Browser console error:", message.text());
    }
  });
  page.on("response", (response) => {
    if (response.status() >= 500) {
      console.log("Browser HTTP error:", response.status(), response.url());
    }
  });

  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const organizationName = `Registration Test ${suffix}`;
  const fullName = "Registration Owner";
  const email = `registration-${suffix}@example.com`;
  const password = "Registration-Test-Password-123!";

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
  await page.getByRole("link", { name: "Create an account" }).click();
  await page.waitForURL(/\/register/, { timeout: 30_000 });

  await page.getByLabel("Organization name").fill(organizationName);
  await page.getByLabel("Your name").fill(fullName);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();

  await page.waitForURL(/\/dashboard/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByText(organizationName).first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByText(organizationName).first()).toBeVisible();

  const userMenu = page.getByRole("button", { name: /Registration Owner/ });
  await userMenu.click();
  const signOut = page.getByRole("button", { name: "Sign out" });
  await expect(signOut).toBeVisible();
  await signOut.click();
  await page.waitForURL(/\/login/, { timeout: 30_000 });

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 30_000 });
  await expect(page.getByText(organizationName).first()).toBeVisible();
});
