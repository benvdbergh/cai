import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const root = dirname(fileURLToPath(import.meta.url));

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
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
});
