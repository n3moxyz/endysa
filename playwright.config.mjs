import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:5398";
export default defineConfig({
  testDir: "tests/browser",
  timeout: 90_000,
  workers: 1,
  use: {
    baseURL,
    channel: process.env.ENDYSA_BROWSER || "chrome",
    reducedMotion: "reduce",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "touch",
      testMatch: "**/wardrobe.spec.mjs",
      use: {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
    {
      name: "mirror",
      testMatch: "**/render.spec.mjs",
      use: { viewport: { width: 1440, height: 920 } },
    },
  ],
  webServer: {
    command: "npm start",
    // Browser tests stub catalogue responses and must never incur API charges.
    env: { ENDYSA_PORT: "5398", OPENAI_API_KEY: "" },
    url: baseURL,
  },
});
