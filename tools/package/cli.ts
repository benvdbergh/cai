// Entry of the published `cai` command. Points the engine at the package's own files
// (methods/ and the bundled CLI that `cai serve` runs), then runs the CLI.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setEngineAssetRoot, setEngineCliEntry } from "../../engine/assets.ts";

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
setEngineAssetRoot(packageRoot);
setEngineCliEntry(join(packageRoot, "dist", "cli.js"));
await import("../../cli/main.ts");
