import { defineConfig } from "@playwright/test";

const database = process.env.TEST_DATABASE_URL;
const baseURL = "http://localhost:3100";
if (!database) throw new Error("Set TEST_DATABASE_URL to a disposable migrated PostgreSQL database.");

export default defineConfig({
  testDir: "./e2e",
  timeout: 45_000,
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.CHROME_EXECUTABLE },
  },
  webServer: {
    command: "npm start -- --hostname 127.0.0.1 --port 3100",
    url: baseURL,
    env: { DATABASE_URL: database, APP_ORIGIN: baseURL, NEXT_TELEMETRY_DISABLED: "1" },
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
