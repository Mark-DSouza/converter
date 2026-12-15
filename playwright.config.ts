import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;
// The same variable and "/" default as BASE in vite.config.ts: change both
// together. The e2e specs take the base path from baseURL, not from here.
const BASE_PATH = process.env.BASE_PATH || "/";
const BASE_URL = `http://localhost:${PORT}${BASE_PATH}`;

const phone = devices["Pixel 7"];
const desktop = devices["Desktop Chrome"];

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // No retries: a flaky test must fail the run, never pass on a second try and deploy.
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    // Screenshots capture the static background frame and no micro-animations, so
    // they stay repeatable; it also checks the reduced-motion look visually.
    reducedMotion: "reduce",
  },
  // Visual baselines are only valid when produced inside the pinned
  // Playwright Docker image (scripts/e2e-docker.sh locally, the same image
  // in CI), so there is exactly one platform and no platform suffix.
  expect: {
    toHaveScreenshot: { stylePath: "e2e/screenshot.css" },
  },
  snapshotPathTemplate: "{testDir}/__screenshots__/{testFilePath}/{arg}-{projectName}{ext}",
  projects: [
    { name: "phone-light", use: { ...phone, colorScheme: "light" } },
    { name: "phone-dark", use: { ...phone, colorScheme: "dark" } },
    { name: "desktop-light", use: { ...desktop, colorScheme: "light" } },
    { name: "desktop-dark", use: { ...desktop, colorScheme: "dark" } },
  ],
  webServer: {
    // Tests run against the production build (`npm run build` first), not the dev server.
    command: "npm run preview",
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
  },
});
