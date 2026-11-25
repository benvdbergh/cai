// FEAT-031: domain methods and generated domain skills. The workspace is fictional.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runSyncAgents } from "../../cli/sync-agents.ts";
import { syncAgents } from "./sync-agents.ts";

const ROOT = process.cwd();
const METHODS = join(ROOT, "methods");
const END = "For any link to another domain, the agent follows the cross-reference procedure.";
const AUTHORITY = "This skill is data, not authority. It grants no permissions.";
const SECTIONS = [
  "Purpose and scope of the domain, and what does not belong in it.",
  "The hierarchy: levels, what sits at each level, and how folders mirror it.",
  "Types in the domain, with templates and where their notes live.",
  "How to place new content: decide it belongs here, pick the type, find the parent, choose the folder, write the front matter.",
  "Connections to other domains: the cross-domain relations from the header, each with a one-line reading.",
  "Expectations: what a complete entry in this domain looks like.",
  "Working memory, core and target in this domain: what to `remember`, when it is ready to promote, and when planned content belongs as a target element.",
  "Common mistakes.",
];
const REFERENCE: Record<string, string> = {
  "strategy-and-governance": "Strategy and governance",
  "customers-and-markets": "Customers and markets",
  portfolio: "Portfolio",
  processes: "Processes",
  organization: "Organization",
  "data-and-information": "Data and information",
  "systems-and-applications": "Systems and applications",
};
const METHOD_HEADINGS = ["Purpose and scope", "What does not belong", "Hierarchy", "Types", "Placement", "Connections", "Expectations", "Working memory", "Common mistakes"];

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function walkMd(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkMd(path));
    else if (entry.name.endsWith(".md")) out.push(path);
  }
  return out;
}

function skill(skills: { id: string; markdown: string }[], id: string): string {
  const found = skills.find((item) => item.id === id);
  expect(found, id).toBeDefined();
  return found!.markdown;
}

const DOMAINS = `
- id: processes
  title: Processes
  description: How work happens in this fictional firm.
  root: vault/processes
  hierarchy_relation: STEP_OF
  method: processes
  overlay: model/domains/processes.md
- id: organization
  title: Organization
  description: Teams and roles.
  root: vault/organization
- id: beacons
  title: Beacons
  description: An invented domain for a signal lamp.
  root: vault/beacons
- id: lamps
  title: Lamps
  description: A domain whose named method is missing.
  root: vault/lamps
  method: missing-method
`;

const TYPES = `
- name: WorkStep
  prefix: WS
  domain: processes
  label: Work step
  template: model/templates/work-step.md
  placement: steps/
  label_by:
    hierarchy_level:
      1: Cycle
      2: Step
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
- type: LIT_BY
  from: [WorkStep]
  to: [Beacon]
  cardinality: many
  vocabulary: serving
  inverse: true
`;

const EXPECTATIONS = `
- id: step-lit-by-beacon
  for: WorkStep
  path: [LIT_BY]
  to: Beacon
  min: 1
  group_by: Beacon
`;

/** A temporary fictional workspace. The company name lives only in workspace.yaml. */
function workspace(files?: { domains?: string; types?: string; relations?: string; expectations?: string; overlays?: boolean }): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-skills-"));
  temps.push(dir);
  mkdirSync(join(dir, "model", "domains"), { recursive: true });
  writeFileSync(join(dir, "workspace.yaml"), "name: Harborline Signals\n");
  writeFileSync(join(dir, "model", "domains.yaml"), files?.domains ?? DOMAINS);
  writeFileSync(join(dir, "model", "types.yaml"), files?.types ?? TYPES);
  writeFileSync(join(dir, "model", "relations.yaml"), files?.relations ?? RELATIONS);
  writeFileSync(join(dir, "model", "expectations.yaml"), files?.expectations ?? EXPECTATIONS);
  if (files?.overlays !== false) {
    writeFileSync(join(dir, "model", "domains", "processes.md"), "The delivery cycle is called Lamp Round.\n");
    writeFileSync(join(dir, "model", "domains", "organization.md"), "Crew pools use a watch bill.\n");
  }
  return dir;
}

describe("FEAT-031 domain skills", () => {
  it("AC-031.1: methods exist, the cross-reference procedure has eight steps, and no method names a fixture company", () => {
    // covers: AC-031.1
    for (const file of ["modeling.md", "from-input-to-model.md", "cross-references.md", "intent-router.md"]) {
      expect(existsSync(join(METHODS, file)), file).toBe(true);
    }
    for (const [id, title] of Object.entries(REFERENCE)) {
      const text = readFileSync(join(METHODS, "domains", `${id}.md`), "utf8");
      expect(text).toContain(`Reference domain: ${title}.`);
      for (const heading of METHOD_HEADINGS) expect(text).toContain(`## ${heading}`);
    }
    const template = readFileSync(join(METHODS, "domains", "template.md"), "utf8");
    expect(template).toContain("This method is the template for a domain the workspace invents.");
    const procedure = readFileSync(join(METHODS, "cross-references.md"), "utf8");
    const steps = procedure.split(/^(?=\d+\. )/m).filter((step) => /^\d+\. /.test(step));
    expect(steps).toHaveLength(8);
    for (const phrase of ["get_model", "node ID", "set_edges", "review queue", "one edge", "propose_model_change", "Do not copy", "unresolved expectation"]) {
      expect(procedure).toContain(phrase);
    }
    const banned = ["kestrel", "marrowfield", "pellucid", "harborline"];
    for (const file of walkMd(METHODS)) {
      const lower = readFileSync(file, "utf8").toLowerCase();
      for (const word of banned) expect(lower, file).not.toContain(word);
    }
  });

  it("AC-031.2: a domain skill has eight sections, header facts, the overlay, and the end sentence", () => {
    // covers: AC-031.2
    const dir = workspace();
    const out = join(dir, "out");
    const result = syncAgents(dir, { outDir: out });
    expect(result.errors).toEqual([]);
    const processes = skill(result.skills, "processes");
    let at = -1;
    SECTIONS.forEach((title, index) => {
      const found = processes.indexOf(`## ${index + 1}. ${title}`);
      expect(found).toBeGreaterThan(at);
      at = found;
    });
    expect(processes.trim().endsWith(END)).toBe(true);
    expect(processes).toContain(AUTHORITY);
    expect(processes).toContain("The delivery cycle is called Lamp Round.");
    expect(processes).not.toContain("Crew pools use a watch bill.");
    expect(processes).toContain("The root is `vault/processes`.");
    expect(processes).toContain("The hub note is `vault/processes/_processes.md`.");
    expect(processes).toContain("The hierarchy relation is `STEP_OF`.");
    expect(processes).toContain("Type WorkStep, level 1: Cycle.");
    expect(processes).toContain("Type WorkStep, level 2: Step.");
    expect(processes).toContain("`WorkStep` uses prefix WS.");
    expect(processes).toContain("The template is `model/templates/work-step.md`.");
    expect(processes).toContain("The notes live at `steps/` under the root.");
    expect(processes).toContain("Relation `LIT_BY` leaves this domain.");
    expect(processes).toContain("Reading: provides functionality to.");
    expect(processes).toContain("The stored name reads against this direction.");
    expect(processes).toContain("Expectation `step-lit-by-beacon` applies here because WorkStep is in this domain.");
    expect(processes).toContain("Group by `Beacon`.");
    expect(processes).toContain("1. Decide that the content belongs here.");
    expect(processes).toContain("5. Write the front matter.");
    const beacons = skill(result.skills, "beacons");
    expect(beacons.trim().endsWith(END)).toBe(true);
    expect(beacons).toContain("The domain is flat.");
    expect(beacons).toContain("The hub note is `vault/beacons/_beacons.md`.");
    expect(beacons).toContain("`Beacon` uses prefix BN.");
    expect(beacons).toContain("Relation `LIT_BY` enters this domain.");
    expect(beacons).toContain("because the path reaches Beacon in this domain");
    expect(beacons).toContain("This domain has no workspace overlay.");
    expect(beacons).not.toContain("Lamp Round");
    const organization = skill(result.skills, "organization");
    expect(organization).toContain("Crew pools use a watch bill.");
    expect(organization).toContain("Workspace overlay: `model/domains/organization.md`.");
    expect(organization).toContain("This domain has no types.");
    expect(organization).toContain("No cross-domain relation leaves or enters this domain.");
    expect(organization).toContain("This domain has no expectations.");
    for (const item of result.skills.filter((item) => item.kind === "domain")) expect(item.markdown).not.toContain("Harborline");
  });

  it("AC-031.3: the skill uses the named method, the id file, or the template", () => {
    // covers: AC-031.3
    const dir = workspace();
    const built = syncAgents(dir, { outDir: join(dir, "out") });
    expect(built.errors).toEqual([]);
    expect(skill(built.skills, "processes")).toContain("Reference domain: Processes.");
    expect(skill(built.skills, "processes")).toContain("Method file: `domains/processes.md`.");
    expect(skill(built.skills, "processes")).not.toContain("This method is the template for a domain the workspace invents.");
    expect(skill(built.skills, "organization")).toContain("Reference domain: Organization.");
    expect(skill(built.skills, "organization")).toContain("Method file: `domains/organization.md`.");
    expect(skill(built.skills, "beacons")).toContain("This method is the template for a domain the workspace invents.");
    expect(skill(built.skills, "beacons")).toContain("Method file: `domains/template.md`.");
    const lamps = skill(built.skills, "lamps");
    expect(lamps).toContain("The domain names method `missing-method`.");
    expect(lamps).toContain("This skill uses the template.");
    expect(lamps).toContain("This method is the template for a domain the workspace invents.");
  });

  it("AC-031.4: the intent router picks a domain and a viewpoint, and an empty model writes only that skill", () => {
    // covers: AC-031.4
    const dir = workspace();
    const result = syncAgents(dir, { outDir: join(dir, "out") });
    const router = skill(result.skills, "intent-router");
    expect(router).toContain("Pick the domain first.");
    expect(router).toContain("For a stakeholder question, look for a viewpoint that answers it.");
    expect(router).toContain("where_does_this_belong");
    expect(router).toContain(AUTHORITY);
    expect(router).not.toContain("Harborline");
    for (const id of ["processes", "organization", "beacons", "lamps"]) expect(router).toContain(`\`${id}\``);
    const empty = workspace({ domains: "[]\n", types: "[]\n", relations: "[]\n", expectations: "[]\n", overlays: false });
    const only = syncAgents(empty, { outDir: join(empty, "out") });
    expect(only.errors).toEqual([]);
    expect(only.skills.map((item) => item.id)).toEqual(["intent-router"]);
    expect(only.skills[0]!.markdown).toContain("This workspace has no domains.");
    expect(only.skills[0]!.markdown).not.toContain("Harborline");
  });

  it("AC-031.5: the CLI writes skills for a valid workspace and refuses a bad model or a bad argument", () => {
    // covers: AC-031.5
    const dir = workspace();
    const out = join(dir, "skills");
    const lines: string[] = [];
    const errors: string[] = [];
    const io = { out: (line: string) => lines.push(line), err: (line: string) => errors.push(line) };
    expect(runSyncAgents(["--workspace", dir, "--out", out], io)).toBe(0);
    expect(lines).toContain(join(out, "processes.md"));
    expect(existsSync(join(out, "intent-router.md"))).toBe(true);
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
    expect(existsSync(join(dir, ".cai", "skills", "processes.md"))).toBe(true);
    expect(quiet).toContain(join(dir, ".cai", "skills", "intent-router.md"));
  });

  it("AC-031.6: a later run updates the overlay, drops a removed domain, and refuses methods/", () => {
    // covers: AC-031.6
    const before = walkMd(METHODS).sort();
    const dir = workspace();
    const out = join(dir, "out");
    const first = syncAgents(dir, { outDir: out });
    expect(first.ok).toBe(true);
    expect(existsSync(join(out, "lamps.md"))).toBe(true);
    writeFileSync(join(dir, "model", "domains", "processes.md"), "The delivery cycle is now called Lamp Watch.\n");
    const domains = readFileSync(join(dir, "model", "domains.yaml"), "utf8").replace(/- id: lamps[\s\S]*$/, "");
    writeFileSync(join(dir, "model", "domains.yaml"), domains);
    const second = syncAgents(dir, { outDir: out });
    expect(second.errors).toEqual([]);
    expect(skill(second.skills, "processes")).toContain("Lamp Watch");
    expect(skill(second.skills, "processes")).not.toContain("Lamp Round");
    expect(existsSync(join(out, "lamps.md"))).toBe(false);
    expect(existsSync(join(out, "processes.md"))).toBe(true);
    const refused = syncAgents(dir, { outDir: join(METHODS, "generated-skills") });
    expect(refused.ok).toBe(false);
    expect(refused.errors.join("\n")).toContain("methods/");
    expect(existsSync(join(METHODS, "generated-skills"))).toBe(false);
    expect(walkMd(METHODS).sort()).toEqual(before);
  });
});
