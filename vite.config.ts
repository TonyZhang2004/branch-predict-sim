import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "./",
  build: { license: { fileName: "licenses.txt" } },
  plugins: [react()],
  test: { include: ["tests/**/*.test.ts"] },
});
