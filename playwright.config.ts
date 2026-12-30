import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4173/branch-predict-sim/";

export default defineConfig({
  testDir: "tests/browser",
  use: { baseURL, viewport: { width: 1440, height: 900 } },
  webServer: {
    command:
      "npm run preview -- --host 127.0.0.1 --port 4173 --strictPort --base /branch-predict-sim/",
    url: baseURL,
  },
});
