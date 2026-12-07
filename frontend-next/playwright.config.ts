import { existsSync } from "node:fs";
import path from "node:path";

import { defineConfig } from "@playwright/test";

const frontendRoot = __dirname;
const repositoryRoot = path.resolve(frontendRoot, "..");
const backendScript = path.join(frontendRoot, "e2e", "start_test_api.py");
const venvPython =
  process.platform === "win32"
    ? path.join(repositoryRoot, ".venv", "Scripts", "python.exe")
    : path.join(repositoryRoot, ".venv", "bin", "python");
const python = process.env.PORTFOLIOPULSE_PYTHON ??
  (existsSync(venvPython) ? venvPython : "python");
const quote = (value: string) => `"${value}"`;
const frontendCommand =
  process.env.PORTFOLIOPULSE_E2E_PRODUCTION_FRONTEND === "true"
    ? "npm run start -- --hostname 127.0.0.1 --port 3100"
    : "npm run dev -- --hostname 127.0.0.1 --port 3100";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  globalTimeout: 240_000,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: `${quote(python)} ${quote(backendScript)}`,
      url: "http://127.0.0.1:8101/health",
      env: {
        PP_E2E_API_PORT: "8101",
        PP_E2E_API_LOG_LEVEL: process.env.PP_E2E_API_LOG_LEVEL ?? "error",
        PYTHONUNBUFFERED: "1",
      },
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: frontendCommand,
      cwd: frontendRoot,
      url: "http://127.0.0.1:3100/login",
      env: {
        API_BASE_URL: "http://127.0.0.1:8101/api/v1",
        NEXT_TELEMETRY_DISABLED: "1",
        PORT: "3100",
      },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
