import { defineConfig } from "@playwright/test";

// One shell at a time: each test starts the real application with its own, empty profile.
export default defineConfig({
    testDir: "e2e",
    workers: 1,
    fullyParallel: false,
    timeout: 180_000,
    expect: { timeout: 30_000 },
    retries: 0,
    reporter: [["list"]],
    outputDir: "test-results",
});
