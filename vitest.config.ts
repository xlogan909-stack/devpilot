import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Every folder here is its own project; no per-package config needed.
    projects: ["apps/*", "packages/*"],
  },
});
