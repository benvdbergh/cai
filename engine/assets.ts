// Where the engine finds the files it ships next to its code: `methods/` and `cli/main.ts`.
// From a checkout that is the repository root. A bundle that copies those files elsewhere (the
// Studio extension) says so once with `setEngineAssetRoot`, so no build step has to rewrite
// engine source.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let assetRoot: string | undefined;
let cliEntry: string | undefined;

/** Point the engine at the folder that holds its shipped files. Bundles call this once at start-up. */
export function setEngineAssetRoot(dir: string | undefined): void {
  assetRoot = dir;
}

/** The repository root, worked out from this file's place in `engine/`. */
function checkoutRoot(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "..");
}

/** The absolute path of a shipped engine file, for example `engineAsset("methods/domains")`. */
export function engineAsset(relPath: string): string {
  return join(assetRoot ?? checkoutRoot(), relPath);
}

/** Point the engine at the bundled CLI script that `cai serve` runs. The npm package sets it once at start-up. */
export function setEngineCliEntry(file: string | undefined): void {
  cliEntry = file;
}

/** The CLI script that starts caid: the bundled one when a package set it, else `cli/main.ts` in the checkout. */
export function engineCliEntry(): string {
  return cliEntry ?? engineAsset("cli/main.ts");
}
