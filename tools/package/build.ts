// Builds the npm package's `dist/` (D52): `cai` and `cai-mcp` bundled as ES modules, with the
// package's dependencies (LadybugDB's native module among them) and Node's built-ins kept external.
// Run with `npm run build:package`; `npm pack` and the release workflow run it through `prepack`.
import { readFileSync, rmSync } from "node:fs";
import { builtinModules } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "rolldown";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { dependencies?: Record<string, string> };
const deps = Object.keys(pkg.dependencies ?? {});
const builtins = new Set([...builtinModules, ...builtinModules.map((m) => `node:${m}`)]);
const external = (id: string): boolean => builtins.has(id) || id.startsWith("node:") || deps.some((d) => id === d || id.startsWith(`${d}/`));

const outDir = join(root, "dist");
rmSync(outDir, { recursive: true, force: true });

await build({
  input: {
    cli: join(root, "tools/package/cli.ts"),
    mcp: join(root, "tools/package/mcp.ts"),
  },
  platform: "node",
  external,
  output: {
    dir: outDir,
    format: "es",
    entryFileNames: "[name].js",
    chunkFileNames: "chunks/[name]-[hash].js",
    banner: (chunk) => (chunk.isEntry ? "#!/usr/bin/env node" : ""),
  },
});
console.log(`Built ${outDir}`);
