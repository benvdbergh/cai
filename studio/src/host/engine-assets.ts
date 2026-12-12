// The packaged extension carries the engine files it needs (methods/domains) in `out/`.
// Point the engine there; from a checkout without a build the engine finds them itself.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { setEngineAssetRoot } from "../../../engine/assets.ts";

export function pointEngineAtBundle(extensionPath: string): void {
  const out = join(extensionPath, "out");
  if (existsSync(join(out, "methods"))) setEngineAssetRoot(out);
}
