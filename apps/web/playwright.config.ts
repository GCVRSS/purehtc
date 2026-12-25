import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const root = path.resolve(__dirname, "../..");

// Usa o banco pure_test e portas próprias: não mexe nos dados de desenvolvimento.
export default defineConfig({
  testDir: "./e2e",
  outputDir: "../../.local/e2e",
  fullyParallel: true,
  workers: 3,
  timeout: 30_000,
  use: { baseURL: "http://localhost:3001", channel: "chrome", trace: "retain-on-failure" },
  projects: [{ name: "chrome", use: { ...devices["Desktop Chrome"], channel: "chrome" } }],
  webServer: [
    {
      command: "node scripts/e2e-api.mjs",
      cwd: root,
      url: "http://127.0.0.1:8001/api/v1/health",
    },
    {
      command: "node node_modules/next/dist/bin/next start --port 3001",
      cwd: __dirname,
      url: "http://localhost:3001/entrar",
      env: { API_URL: "http://127.0.0.1:8001/api/v1" },
    },
  ],
});
