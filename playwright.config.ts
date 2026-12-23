import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100);
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${port}`;
const chromeExecutable =
  process.env.PLAYWRIGHT_CHROME_PATH ??
  (fs.existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined);
const e2eDatabaseUrl =
  process.env.DATABASE_URL ??
  "postgresql://sheepfish:sheepfish@127.0.0.1:5432/sheepfish_test";
const e2eUploadsDir =
  process.env.LOCAL_STORAGE_DIR ?? path.join(os.tmpdir(), "sheepfish-playwright-uploads");

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],
  use: {
    baseURL,
    trace: "on-first-retry",
    ...(chromeExecutable
      ? { launchOptions: { executablePath: chromeExecutable } }
      : {}),
  },
  projects: [
    {
      name: "mobile-390x844",
      use: {
        ...devices["iPhone 13"],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        defaultBrowserType: "chromium",
      },
    },
    {
      name: "desktop-1280x800",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
      },
    },
  ],
  webServer: process.env.PLAYWRIGHT_SKIP_SERVER
    ? undefined
    : {
        command: `npx next start -p ${port} -H 127.0.0.1`,
        url: `${baseURL}/api/health`,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
        env: {
          ...process.env,
          DATABASE_URL: e2eDatabaseUrl,
          STORAGE_DRIVER: "local",
          LOCAL_STORAGE_DIR: e2eUploadsDir,
          ADMIN_BOOTSTRAP_USERNAME: process.env.ADMIN_BOOTSTRAP_USERNAME ?? "admin",
          ADMIN_BOOTSTRAP_PASSWORD:
            process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "sheepfish-e2e-pass1",
          COOKIE_SECURE: "auto",
        },
      },
});
