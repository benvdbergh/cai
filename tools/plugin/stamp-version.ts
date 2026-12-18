// Sets the plugin manifest's version (FEAT-076, D65). The release workflow runs it with the tag's
// version before it moves the `release` branch: `node tools/plugin/stamp-version.ts 1.2.3`.
// `main` keeps no version, so a checkout of `main` follows its commits.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const MANIFEST = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "plugin", ".claude-plugin", "plugin.json");

/** The manifest text with `version` set after the name fields. Refuses anything but major.minor.patch. */
export function stampVersion(manifest: string, version: string): string {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Version ${version} is not <major>.<minor>.<patch>.`);
  const data = JSON.parse(manifest) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (key === "version") continue;
    out[key] = value;
    if (key === "displayName" || (key === "name" && !("displayName" in data))) out.version = version;
  }
  if (!("version" in out)) out.version = version;
  return `${JSON.stringify(out, null, 2)}\n`;
}

const entry = process.argv[1];
if (entry && fileURLToPath(import.meta.url).toLowerCase() === resolve(entry).toLowerCase()) {
  const version = process.argv[2];
  if (!version) {
    console.error("Usage: node tools/plugin/stamp-version.ts <major.minor.patch>");
    process.exitCode = 2;
  } else {
    try {
      writeFileSync(MANIFEST, stampVersion(readFileSync(MANIFEST, "utf8"), version), "utf8");
      console.log(`${MANIFEST}: version ${version}`);
    } catch (error) {
      console.error((error as Error).message);
      process.exitCode = 1;
    }
  }
}
