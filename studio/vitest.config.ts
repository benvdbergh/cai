import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const root = dirname(fileURLToPath(import.meta.url));

/**
 * Test files that replace a module with `vi.mock` or `vi.doMock`. Those need a fresh module graph,
 * so they run isolated; every other file shares its worker's modules and jsdom set-up with the
 * files before it, which saves most of the per-file environment cost.
 */
function filesThatMockModules(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...filesThatMockModules(path));
    else if (/\.test\.tsx?$/.test(entry.name) && /\bvi\.(mock|doMock)\(/.test(readFileSync(join(root, path), "utf8"))) out.push(path);
  }
  return out;
}

const mocking = filesThatMockModules("src");
const TESTS = ["src/**/*.test.ts", "src/**/*.test.tsx"];

export default defineConfig({
  plugins: [react()],
  define: { __CAI_SAMPLES__: "true" },
  resolve: {
    alias: {
      vscode: resolve(root, "src/test/vscode-stub.ts").replaceAll("\\", "/"),
    },
  },
  server: {
    fs: {
      allow: [root, resolve(root, "..")],
    },
  },
  test: {
    environment: "jsdom",
    projects: [
      { extends: true, test: { name: "shared", include: TESTS, exclude: mocking, isolate: false } },
      { extends: true, test: { name: "isolated", include: mocking.length > 0 ? mocking : ["no-file-mocks-modules"], isolate: true } },
    ],
  },
});
