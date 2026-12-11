import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["**/*.test.ts"],
    // The Studio has its own runner and setup (`npm run studio:test`), with the vscode stub its tests need.
    exclude: ["**/node_modules/**", "tests/fixtures/**", "studio/**"],
    // Most tests open a LadybugDB database. They take about 1.5 seconds on a
    // Windows CI runner but slow down several times while other test files run
    // in parallel, which went past Vitest's 5-second default. Tests with their
    // own timeout keep it. Logic tests use the in-memory store (engine/store/memory.ts).
    //
    // Every file keeps its own worker (isolate: true). Sharing workers across files saved about
    // a second locally, but LadybugDB databases opened by earlier files in the same worker filled
    // the buffer pool on CI ("Unable to allocate memory"), so the engine suite stays isolated.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
