// Writes the Claude Code plugin's skill from the agent guide (FEAT-076). Run `npm run gen:plugin`
// after changing methods/agent-guide.md; a test fails while plugin/skills/cai/SKILL.md is stale.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GUIDE_FILE, renderCaiSkill } from "../../engine/skills/index.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const GUIDE = join(ROOT, "methods", GUIDE_FILE);
export const OUTPUT = join(ROOT, "plugin", "skills", "cai", "SKILL.md");

/** The plugin skill: the guide with no workspace header, so the agent reads the model through get_model. */
export function generate(): string {
  return renderCaiSkill(readFileSync(GUIDE, "utf8"));
}

const entry = process.argv[1];
if (entry && fileURLToPath(import.meta.url).toLowerCase() === resolve(entry).toLowerCase()) {
  mkdirSync(dirname(OUTPUT), { recursive: true });
  writeFileSync(OUTPUT, generate(), "utf8");
  console.log(OUTPUT);
}
