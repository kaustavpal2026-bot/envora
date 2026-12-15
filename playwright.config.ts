import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.ENVORA_BASE_URL ?? "http://127.0.0.1:3777";
export default defineConfig({
  testDir: "./tests/e2e",
  workers: 2,
  use: {
    baseURL,
    trace: "retain-on-failure",
    launchOptions: process.env.ENVORA_BROWSER_PATH ? { executablePath: process.env.ENVORA_BROWSER_PATH } : undefined,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.ENVORA_BASE_URL ? undefined : {
    command: "npm run start -- --hostname 127.0.0.1 --port 3777",
    url: baseURL,
    reuseExistingServer: false,
  },
});
