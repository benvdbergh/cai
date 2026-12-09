import { cpSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const studioDir = dirname(fileURLToPath(import.meta.url));
const repoDir = resolve(studioDir, "..");

/** Drop CSS from the extension host bundle. The webview build emits that CSS. */
function stubCss(): Plugin {
  return {
    name: "stub-css",
    enforce: "pre",
    resolveId(source) {
      const file = source.split("?")[0];
      if (file?.endsWith(".css")) return "\0studio-empty-css";
      return null;
    },
    load(id) {
      if (id === "\0studio-empty-css") return "export default {};";
      return null;
    },
  };
}

function extensionHost(): Plugin {
  return {
    name: "extension-host",
    transform(code, id) {
      const normalized = id.replaceAll("\\", "/");
      if (normalized.endsWith("/engine/api/client.ts")) {
        return code.replaceAll(
          'fileURLToPath(new URL("../../cli/main.ts", import.meta.url))',
          'require("node:path").join(__dirname, "../../cli/main.ts")',
        );
      }
      if (!normalized.endsWith("/engine/model/load.ts")) {
        return null;
      }
      return code
        .replaceAll(
          'new URL("../../schema/model/", import.meta.url)',
          'new URL("./schema/model/", require("node:url").pathToFileURL(__filename))',
        )
        .replaceAll(
          "new URL(`../../methods/domains/${d.method}.md`, import.meta.url)",
          "new URL(`./methods/domains/${d.method}.md`, require('node:url').pathToFileURL(__filename))",
        );
    },
    closeBundle() {
      const outDir = resolve(studioDir, "out");
      cpSync(resolve(repoDir, "schema/model"), resolve(outDir, "schema/model"), {
        recursive: true,
      });
      cpSync(resolve(repoDir, "methods/domains"), resolve(outDir, "methods/domains"), {
        recursive: true,
      });
      const script = resolve(outDir, "extension.js");
      const packed = resolve(outDir, "extension.cjs");
      if (!existsSync(script)) {
        return;
      }
      renameSync(script, packed);
      const map = resolve(outDir, "extension.js.map");
      if (!existsSync(map)) {
        return;
      }
      renameSync(map, resolve(outDir, "extension.cjs.map"));
      const source = readFileSync(packed, "utf8").replaceAll("extension.js.map", "extension.cjs.map");
      writeFileSync(packed, source);
    },
  };
}

export default defineConfig(({ mode }) => {
  if (mode === "webview") {
    return {
      plugins: [react()],
      build: {
        outDir: "out/webview",
        emptyOutDir: true,
        sourcemap: true,
        cssCodeSplit: false,
        modulePreload: false,
        rollupOptions: {
          input: resolve(studioDir, "src/host/webview.tsx"),
          output: {
            format: "es",
            entryFileNames: "webview.js",
            chunkFileNames: "chunks/[name]-[hash].js",
            assetFileNames: "webview.[ext]",
          },
        },
      },
    };
  }

  if (mode === "sidebar") {
    return {
      plugins: [react()],
      build: {
        outDir: "out/webview",
        emptyOutDir: false,
        sourcemap: true,
        cssCodeSplit: false,
        modulePreload: false,
        rollupOptions: {
          input: resolve(studioDir, "src/host/sidebar-webview.tsx"),
          output: {
            format: "iife",
            inlineDynamicImports: true,
            entryFileNames: "sidebar.js",
            assetFileNames: "sidebar.[ext]",
          },
        },
      },
    };
  }

  if (mode === "extension") {
    return {
      plugins: [stubCss(), extensionHost()],
      build: {
        ssr: true,
        target: "node22",
        lib: {
          entry: "src/extension.ts",
          formats: ["cjs"],
          fileName: () => "extension.cjs",
        },
        outDir: "out",
        emptyOutDir: true,
        sourcemap: true,
        rollupOptions: {
          external: ["vscode"],
          output: {
            exports: "named",
          },
        },
      },
      ssr: {
        target: "node",
        noExternal: true,
      },
    };
  }

  return {
    plugins: [react()],
    server: {
      host: "127.0.0.1",
      port: 5190,
      strictPort: true,
    },
  };
});
