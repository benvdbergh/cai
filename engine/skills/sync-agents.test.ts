// FEAT-031: one CAI agent skill from the agent guide. The workspace is fictional.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runSyncAgents } from "../../cli/sync-agents.ts";
import { DATA_NOT_AUTHORITY, renderCaiSkill, syncAgents } from "./sync-agents.ts";

const ROOT = process.cwd();
const METHODS = join(ROOT, "methods");
const GUIDE = readFileSync(join(METHODS, "agent-guide.md"), "utf8");
const REFERENCE = [
  "strategy-and-governance",
  "customers-and-markets",
  "portfolio",
  "processes",
  "organization",
  "data-and-information",
  "systems-and-applications",
];

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function walk(dir: string, base = ""): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walk(join(dir, entry.name), rel));
    else out.push(rel);
  }
  return out;
}

const DOMAINS = `
- id: processes
  title: Processes
  description: How work happens in this fictional firm.
  root: vault/processes
  hierarchy_relation: STEP_OF
  overlay: model/domains/processes.md
- id: organization
  title: Organization
  root: vault/organization
- id: beacons
  title: Beacons
  root: vault/beacons
  overlay: model/domains/missing.md
`;

const TYPES = `
- name: WorkStep
  prefix: WS
  domain: processes
  label: Work step
- name: Beacon
  prefix: BN
  domain: beacons
  label: Beacon
`;

const RELATIONS = `
- type: STEP_OF
  from: [WorkStep]
  to: [WorkStep]
  cardinality: many
  vocabulary: composition
`;

/** A temporary fictional workspace. The company name lives only in workspace.yaml. */
function workspace(files?: { domains?: string; types?: string; relations?: string; overlays?: boolean }): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-skills-"));
  temps.push(dir);
  mkdirSync(join(dir, "model", "domains"), { recursive: true });
  writeFileSync(join(dir, "workspace.yaml"), "name: Harborline Signals\n");
  writeFileSync(join(dir, "model", "domains.yaml"), files?.domains ?? DOMAINS);
  writeFileSync(join(dir, "model", "types.yaml"), files?.types ?? TYPES);
  writeFileSync(join(dir, "model", "relations.yaml"), files?.relations ?? RELATIONS);
  if (files?.overlays !== false) {
    writeFileSync(join(dir, "model", "domains", "processes.md"), "The delivery cycle is called Lamp Round.\n");
    writeFileSync(join(dir, "model", "domains", "organization.md"), "Crew pools use a watch bill.\n");
  }
  return dir;
}

describe("FEAT-031 CAI agent skill", () => {
  it("AC-031.7: methods/ holds one agent guide and the domain examples with the template, and names no company", () => {
    // covers: AC-031.7
    const files = walk(METHODS).filter((file) => file.endsWith(".md")).sort();
    expect(files).toEqual(["README.md", "agent-guide.md", ...[...REFERENCE, "template"].map((id) => `domains/${id}.md`)].sort());
    for (const id of REFERENCE) expect(readFileSync(join(METHODS, "domains", `${id}.md`), "utf8")).toMatch(/^Reference domain: /m);
    expect(readFileSync(join(METHODS, "domains", "template.md"), "utf8")).toContain("This method is the template for a domain the workspace invents.");
    const banned = ["kestrel", "marrowfield", "pellucid", "harborline"];
    for (const file of files) {
      const lower = readFileSync(join(METHODS, file), "utf8").toLowerCase();
      for (const word of banned) expect(lower, file).not.toContain(word);
    }
  });

  it("AC-031.8: sync writes exactly one skill with the guide, the domains with their roots, and each overlay that exists", () => {
    // covers: AC-031.8
    const dir = workspace();
    const out = join(dir, "out");
    const result = syncAgents(dir, { outDir: out });
    expect(result.errors).toEqual([]);
    expect(result.skills).toHaveLength(1);
    expect(walk(out).sort()).toEqual(["cai/SKILL.md", "manifest.json"]);
    const text = readFileSync(join(out, "cai", "SKILL.md"), "utf8");
    expect(text).toBe(result.skills[0]!.markdown);
    expect(text.startsWith("---\nname: cai\ndescription: ")).toBe(true);
    expect(text).toContain(GUIDE.trim());
    expect(text).toContain(DATA_NOT_AUTHORITY);
    expect(text).toContain("- `processes` (Processes): root `vault/processes`; overlay `model/domains/processes.md`");
    expect(text).toContain("- `organization` (Organization): root `vault/organization`; overlay `model/domains/organization.md`");
    expect(text).toContain("- `beacons` (Beacons): root `vault/beacons`\n");
    expect(text).not.toContain("missing.md");
    expect(text).not.toContain("Lamp Round");
    expect(text).not.toContain("Harborline");
    expect(text.startsWith(renderCaiSkill(GUIDE).trimEnd())).toBe(true);
  });

  it("AC-031.9: a workspace with no domains gets the skill without a domain list", () => {
    // covers: AC-031.9
    const dir = workspace({ domains: "[]\n", types: "[]\n", relations: "[]\n", overlays: false });
    const result = syncAgents(dir, { outDir: join(dir, "out") });
    expect(result.errors).toEqual([]);
    const text = result.skills[0]!.markdown;
    expect(text).toContain(GUIDE.trim());
    expect(text).toContain("The model has no domains yet.");
    expect(text).not.toMatch(/^- `[^`]+`.*: root `/m);
  });

  it("AC-031.10: a later run follows the model and the overlays, removes earlier skill files, and refuses methods/", () => {
    // covers: AC-031.10
    const before = walk(METHODS).sort();
    const dir = workspace();
    const out = join(dir, "out");
    mkdirSync(out, { recursive: true });
    for (const file of ["processes.md", "intent-router.md"]) writeFileSync(join(out, file), "# An earlier skill\n");
    writeFileSync(join(out, "notes.md"), "A file the user keeps.\n");
    writeFileSync(join(out, "manifest.json"), JSON.stringify({ files: ["processes.md", "intent-router.md", "../escape.md"] }));
    const first = syncAgents(dir, { outDir: out });
    expect(first.ok).toBe(true);
    expect(walk(out).sort()).toEqual(["cai/SKILL.md", "manifest.json", "notes.md"]);

    rmSync(join(dir, "model", "domains", "organization.md"));
    writeFileSync(join(dir, "model", "domains", "beacons.md"), "Beacons are checked at dusk.\n");
    writeFileSync(join(dir, "model", "domains.yaml"), DOMAINS.replace("  overlay: model/domains/missing.md\n", ""));
    const second = syncAgents(dir, { outDir: out });
    expect(second.errors).toEqual([]);
    const text = second.skills[0]!.markdown;
    expect(text).not.toBe(first.skills[0]!.markdown);
    expect(text).toContain("- `organization` (Organization): root `vault/organization`\n");
    expect(text).toContain("- `beacons` (Beacons): root `vault/beacons`; overlay `model/domains/beacons.md`");
    expect(readFileSync(join(out, "cai", "SKILL.md"), "utf8")).toBe(text);

    const refused = syncAgents(dir, { outDir: join(METHODS, "generated-skills") });
    expect(refused.ok).toBe(false);
    expect(refused.errors.join("\n")).toContain("methods/");
    expect(existsSync(join(METHODS, "generated-skills"))).toBe(false);
    expect(walk(METHODS).sort()).toEqual(before);
  });

  it("AC-031.5: the CLI writes the skill for a valid workspace and refuses a bad model or a bad argument", () => {
    // covers: AC-031.5
    const dir = workspace();
    const out = join(dir, "skills");
    const lines: string[] = [];
    const errors: string[] = [];
    const io = { out: (line: string) => lines.push(line), err: (line: string) => errors.push(line) };
    expect(runSyncAgents(["--workspace", dir, "--out", out], io)).toBe(0);
    expect(lines).toEqual([join(out, "cai", "SKILL.md")]);
    const bad = workspace({ types: "- name: Beacon\n  prefix: BN\n  domain: nowhere\n", overlays: false });
    const badOut = join(bad, "skills");
    const badErrors: string[] = [];
    expect(runSyncAgents(["--workspace", bad, "--out", badOut], { out: () => undefined, err: (line) => badErrors.push(line) })).toBe(1);
    expect(badErrors.join("\n")).toContain("type.domain-unknown");
    expect(existsSync(badOut)).toBe(false);
    expect(runSyncAgents(["--frob"], io)).toBe(2);
    expect(runSyncAgents(["--workspace"], io)).toBe(2);
    expect(runSyncAgents(["--help"], io)).toBe(0);
    expect(runSyncAgents(["--workspace", join(dir, "missing-folder")], io)).toBe(2);
    const quiet: string[] = [];
    expect(runSyncAgents(["--workspace", dir], { out: (line) => quiet.push(line), err: () => undefined })).toBe(0);
    expect(quiet).toEqual([join(dir, ".cai", "skills", "cai", "SKILL.md")]);
  });
});
