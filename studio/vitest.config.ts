import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vitest/config";

const root = dirname(fileURLToPath(import.meta.url));

/** Keep engine file URLs as disk paths. Vite otherwise rewrites new URL(..., import.meta.url). */
function engineFileUrls(): Plugin {
  return {
    name: "engine-file-urls",
    enforce: "pre",
    transform(code, id) {
      const file = id.split("?")[0]?.replaceAll("\\", "/");
      if (file?.endsWith("/engine/api/client.ts") && code.includes('new URL("../../cli/main.ts", import.meta.url)')) {
        return {
          code: `import { fileURLToPath as __caiFileURLToPath } from "node:url";
import { dirname as __caiDirname, join as __caiJoin } from "node:path";
function __caiCliMain() {
  return __caiJoin(__caiDirname(__caiFileURLToPath(import.meta.url)), "../../cli/main.ts");
}
${code.replace(
  'fileURLToPath(new URL("../../cli/main.ts", import.meta.url))',
  "__caiCliMain()",
)}`,
          map: null,
        };
      }
      if (!file?.endsWith("/engine/model/load.ts") || code.includes("__caiFileUrl")) return;
      const next = code
        .replaceAll('new URL("../../schema/model/", import.meta.url)', '__caiFileUrl("../../schema/model/")')
        .replaceAll("new URL(schemaFile, SCHEMA_DIR)", "__caiJoin(SCHEMA_DIR, schemaFile)")
        .replaceAll(
          "new URL(`../../methods/domains/${d.method}.md`, import.meta.url)",
          "__caiFileUrl(`../../methods/domains/${d.method}.md`)",
        );
      if (next === code) return;
      return {
        code: `import { fileURLToPath as __caiFileURLToPath } from "node:url";
import { dirname as __caiDirname, join as __caiJoin } from "node:path";
function __caiFileUrl(relative) {
  return __caiJoin(__caiDirname(__caiFileURLToPath(import.meta.url)), relative);
}
${next}`,
        map: null,
      };
    },
  };
}

export default defineConfig({
  plugins: [engineFileUrls(), react()],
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
