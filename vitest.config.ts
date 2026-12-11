import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "vitest/config";

const EXCLUDE = ["**/node_modules/**", "tests/fixtures/**", "studio/**"];

/**
 * Test files that replace a module with `vi.mock` or `vi.doMock`. Those need a fresh module graph,
 * so they run isolated; every other file shares its worker's modules with the files before it,
 * which saves a worker start and the module imports per file.
 */
function filesThatMockModules(dir = "."): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "studio", "fixtures", ".git", ".state"].includes(entry.name) || entry.name.startsWith(".")) continue;
    const path = dir === "." ? entry.name : join(dir, entry.name).replaceAll("\\", "/");
    if (entry.isDirectory()) out.push(...filesThatMockModules(path));
    else if (entry.name.endsWith(".test.ts") && /\bvi\.(mock|doMock)\(/.test(readFileSync(path, "utf8"))) out.push(path);
  }
  return out;
}

const mocking = filesThatMockModules();

export default defineConfig({
  test: {
    // Child processes, not worker threads: LadybugDB is a native module.
    pool: "forks",
    // Most tests open a LadybugDB database. They take about 1.5 seconds on a
    // Windows CI runner but slow down several times while other test files run
    // in parallel, which went past Vitest's 5-second default. Tests with their
    // own timeout keep it. Logic tests use the in-memory store (engine/store/memory.ts).
    testTimeout: 30_000,
    hookTimeout: 30_000,
    projects: [
      {
        extends: true,
        test: {
          name: "shared",
          include: ["**/*.test.ts"],
          // The Studio has its own runner and setup (`npm run studio:test`), with the vscode stub its tests need.
          exclude: [...EXCLUDE, ...mocking],
          isolate: false,
        },
      },
      {
        extends: true,
        test: {
          name: "isolated",
          include: mocking.length > 0 ? mocking : ["no-file-mocks-modules"],
          exclude: EXCLUDE,
          isolate: true,
        },
      },
    ],
  },
});
