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

/**
 * Finish the extension host bundle: ship the engine files it reads at run time (see
 * engine/assets.ts) and give the bundle the .cjs name the manifest points to.
 */
function extensionHost(): Plugin {
  return {
    name: "extension-host",
    closeBundle() {
      const outDir = resolve(studioDir, "out");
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

/** The extension ships no sample data (src/samples.ts). The preview and the tests keep it. */
const NO_SAMPLES = { __CAI_SAMPLES__: "false" };

/**
 * Fail the extension build when a fixture's sample data reaches a chunk (S-1 in the C4 review).
 * Rolldown drops a fixture only when its use sits in an `if (SAMPLES) { … }` branch: code after an
 * `if (!SAMPLES) return` stays in the chunk until the minifier, so this check reports it.
 */
function noSamples(): Plugin {
  return {
    name: "no-samples",
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        for (const [id, mod] of Object.entries(chunk.modules)) {
          const file = id.replaceAll("\\", "/");
          if (!/\/(fixture\.ts|sidebar\/sample\.ts)$/.test(file)) continue;
          const leaked = mod.renderedExports.filter((name) => /fixture|^sample/i.test(name));
          if (leaked.length > 0) this.error(`${file} ships sample data (${leaked.join(", ")}) in ${chunk.fileName}. Guard it with SAMPLES.`);
        }
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  if (mode === "webview") {
    // One ES build for the panels and the side panel: React and shared modules load once, as chunks.
    return {
      plugins: [react(), noSamples()],
      define: NO_SAMPLES,
      // The ELK.js layout worker is inlined as a blob (`?worker&inline`, D55); the policy allows only `worker-src blob:`.
      worker: { format: "iife", rolldownOptions: { output: { name: "caiLayoutWorker" } } },
      build: {
        outDir: "out/webview",
        emptyOutDir: true,
        sourcemap: false,
        cssCodeSplit: false,
        modulePreload: false,
        // The 3d-force-graph chunk (about 1.3 MB) loads lazily in the Graph explorer only, and the
        // ELK.js chunk with the inline worker (about 1.5 MB) only when a view first needs an ELK.js layout.
        chunkSizeWarningLimit: 1500,
        rolldownOptions: {
          // Fixture modules only build sample data, so an unused one is dropped whole (src/samples.ts).
          treeshake: { moduleSideEffects: (id: string) => !/[\\/]fixture\.ts$/.test(id) },
          input: {
            webview: resolve(studioDir, "src/host/webview.tsx"),
            sidebar: resolve(studioDir, "src/host/sidebar-webview.tsx"),
          },
          output: {
            format: "es",
            entryFileNames: "[name].js",
            chunkFileNames: "chunks/[name]-[hash].js",
            assetFileNames: "webview.[ext]",
            manualChunks(id) {
              if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return "react";
              return undefined;
            },
          },
        },
      },
    };
  }

  if (mode === "extension") {
    return {
      plugins: [stubCss(), extensionHost(), noSamples()],
      define: NO_SAMPLES,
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
        sourcemap: false,
        rolldownOptions: {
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
    define: { __CAI_SAMPLES__: "true" },
    server: {
      host: "127.0.0.1",
      port: 5190,
      strictPort: true,
    },
  };
});
