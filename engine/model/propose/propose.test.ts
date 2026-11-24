import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { stringify } from "yaml";
import { loadModel, normalizeRoot } from "../load.ts";
import { ProposalError, PROPOSAL_ORDER, proposeFromContent, parseProposalRequest } from "./index.ts";

const FIXTURES = join(process.cwd(), "tests/fixtures");
const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function workspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-propose-"));
  temps.push(dir);
  mkdirSync(join(dir, "vault"), { recursive: true });
  writeFileSync(join(dir, "workspace.yaml"), "name: sample\nconnectors:\n  vault:\n    root: vault\nfolders:\n  inbox: TO BE SORTED\n");
  return dir;
}

function note(dir: string, rel: string, front: Record<string, unknown>, body = ""): void {
  const path = join(dir, "vault", rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `---\n${stringify(front)}---\n\n${body}`);
}

function modelText(dir: string): Record<string, string> {
  const model = join(dir, "model");
  const out: Record<string, string> = {};
  try {
    for (const name of readdirSync(model)) {
      const path = join(model, name);
      if (statSync(path).isFile()) out[name] = readFileSync(path, "utf8");
    }
  } catch {
    return out;
  }
  return out;
}

function writeModel(dir: string, name: string, text: string): void {
  mkdirSync(join(dir, "model"), { recursive: true });
  writeFileSync(join(dir, "model", name), text);
}

const fixtureNames = readdirSync(FIXTURES, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== "benchmark" && existsSync(join(FIXTURES, entry.name, "workspace.yaml")))
  .map((entry) => entry.name)
  .sort();

describe("model proposal (FEAT-022)", () => {
  it("AC-022.1: proposal order is domains, types, relations, then expectations, and model files stay unchanged", () => {
    // covers: AC-022.1
    const dir = workspace();
    note(dir, "units/a.md", { title: "One", note_kind: "entity", status: "active", summary: "One", entity_id: "UN-1" }, "# One\n");
    note(dir, "units/b.md", { title: "Two", note_kind: "entity", status: "active", summary: "Two", entity_id: "UN-2", related_entity_ids: ["GV-1"] }, "# Two\n");
    note(dir, "gear/a.md", { title: "Gear", note_kind: "entity", status: "active", summary: "Gear", entity_id: "GV-1" }, "# Gear\n");
    note(dir, "gear/b.md", { title: "Gear two", note_kind: "entity", status: "active", summary: "Gear two", entity_id: "GV-2" }, "# Gear two\n");
    writeModel(dir, "domains.yaml", "- id: units\n  title: Units\n  root: vault/units\n");
    const before = modelText(dir);
    const proposal = proposeFromContent(dir, parseProposalRequest({}));
    const keys = Object.keys(proposal);
    expect(proposal.order).toEqual([...PROPOSAL_ORDER]);
    expect(keys.indexOf("domains")).toBeLessThan(keys.indexOf("types"));
    expect(keys.indexOf("types")).toBeLessThan(keys.indexOf("relations"));
    expect(keys.indexOf("relations")).toBeLessThan(keys.indexOf("expectations"));
    expect(modelText(dir)).toEqual(before);
  });

  it("AC-022.2: each fixture model keeps its domains, marks hierarchy relations, and lists cross-domain relations", () => {
    // covers: AC-022.2
    expect(fixtureNames.length).toBeGreaterThan(0);
    for (const name of fixtureNames) {
      const dir = join(FIXTURES, name);
      const before = modelText(dir);
      const model = loadModel(dir);
      const proposal = proposeFromContent(dir, parseProposalRequest({}));
      expect(modelText(dir)).toEqual(before);
      for (const domain of model.domains) {
        const proposed = proposal.domains.find((item) => item.id === domain.id);
        expect(proposed?.root).toBe(normalizeRoot(domain.root));
        if (domain.hierarchy_relation) {
          expect(proposed?.hierarchy_relation).toBe(domain.hierarchy_relation);
          const relation = proposal.relations.find((item) => item.type === domain.hierarchy_relation);
          expect(relation?.hierarchy).toBe(true);
          expect(relation?.hierarchy_domain).toBe(domain.id);
        }
      }
      const typeDomain = new Map(proposal.types.map((type) => [type.name, type.domain]));
      for (const relation of proposal.relations) {
        const used = new Set([...relation.from, ...relation.to].map((typeName) => typeDomain.get(typeName)).filter((id) => id !== undefined));
        expect(relation.cross_domain).toBe(used.size > 1);
      }
      const cross = proposal.relations.filter((relation) => relation.cross_domain);
      expect(cross.length).toBeGreaterThan(0);
      expect(proposal.order).toEqual([...PROPOSAL_ORDER]);
    }
  });

  it("AC-022.3: two notes outside every domain add one domain, and the inbox adds none", () => {
    // covers: AC-022.3
    const dir = workspace();
    note(dir, "loose/a.md", { title: "A", note_kind: "entity", status: "active", summary: "A", entity_id: "NX-1" }, "# A\n");
    note(dir, "loose/b.md", { title: "B", note_kind: "entity", status: "active", summary: "B", entity_id: "NX-2" }, "# B\n");
    note(dir, "TO BE SORTED/c.md", { title: "C", note_kind: "entity", status: "active", summary: "C", entity_id: "QQ-1" }, "# C\n");
    note(dir, "TO BE SORTED/d.md", { title: "D", note_kind: "entity", status: "active", summary: "D", entity_id: "QQ-2" }, "# D\n");
    const proposal = proposeFromContent(dir, parseProposalRequest({}));
    expect(proposal.domains.map((domain) => domain.id)).toEqual(["loose"]);
    expect(proposal.types.map((type) => type.prefix)).toEqual(["NX"]);
    expect(proposal.types[0]?.domain).toBe("loose");
  });

  it("AC-022.4: two notes with a new prefix add one type, and one note adds none", () => {
    // covers: AC-022.4
    const dir = workspace();
    writeModel(dir, "domains.yaml", "- id: units\n  title: Units\n  root: vault/units\n");
    note(dir, "units/a.md", { title: "A", note_kind: "entity", status: "active", summary: "A", entity_id: "ZZ-1" }, "# A\n");
    note(dir, "units/b.md", { title: "B", note_kind: "entity", status: "active", summary: "B", entity_id: "ZZ-2" }, "# B\n");
    note(dir, "units/c.md", { title: "C", note_kind: "entity", status: "active", summary: "C", entity_id: "QQ-1" }, "# C\n");
    const proposal = proposeFromContent(dir, parseProposalRequest({}));
    expect(proposal.domains.map((domain) => domain.id)).toEqual(["units"]);
    expect(proposal.types.map((type) => type.prefix)).toEqual(["ZZ"]);
    expect(proposal.types[0]).toMatchObject({ action: "add", domain: "units", prefix: "ZZ" });
  });

  it("AC-022.5: a hub note names the hierarchy relation and the term is composition", () => {
    // covers: AC-022.5
    const dir = workspace();
    note(dir, "units/_units.md", { title: "Units", note_kind: "hub", status: "active", summary: "Units drill down through PART_OF." }, "# Units\n");
    note(dir, "units/a.md", { title: "A", note_kind: "entity", status: "active", summary: "A", entity_id: "UN-1" }, "# A\n");
    note(dir, "units/b.md", { title: "B", note_kind: "entity", status: "active", summary: "B", entity_id: "UN-2" }, "# B\n");
    const proposal = proposeFromContent(dir, parseProposalRequest({}));
    expect(proposal.domains[0]?.hierarchy_relation).toBe("PART_OF");
    const relation = proposal.relations.find((item) => item.type === "PART_OF");
    expect(relation).toMatchObject({ vocabulary: "composition", hierarchy: true, hierarchy_domain: "units", cross_domain: false });
    expect(relation?.from).toEqual(relation?.to);
  });

  it("AC-022.6: notes that cite another domain add one cross-domain relation and one expectation; a missing term is refused", () => {
    // covers: AC-022.6
    const dir = workspace();
    note(dir, "units/a.md", { title: "A", note_kind: "entity", status: "active", summary: "A", entity_id: "UN-1", related_entity_ids: ["GV-1"] }, "# A\n");
    note(dir, "units/b.md", { title: "B", note_kind: "entity", status: "active", summary: "B", entity_id: "UN-2", related_entity_ids: ["GV-2"] }, "# B\n");
    note(dir, "gear/a.md", { title: "Gear", note_kind: "entity", status: "active", summary: "Gear", entity_id: "GV-1" }, "# Gear\n");
    note(dir, "gear/b.md", { title: "Gear two", note_kind: "entity", status: "active", summary: "Gear two", entity_id: "GV-2" }, "# Gear two\n");
    const before = modelText(dir);
    const proposal = proposeFromContent(dir, parseProposalRequest({}));
    const cross = proposal.relations.filter((relation) => relation.cross_domain);
    expect(cross).toHaveLength(1);
    expect(cross[0]?.vocabulary).toBe("association");
    expect(proposal.expectations).toHaveLength(1);
    expect(proposal.expectations[0]?.path).toEqual([cross[0]?.type]);
    expect(proposal.order.indexOf("relations")).toBeLessThan(proposal.order.indexOf("expectations"));
    expect(() =>
      parseProposalRequest({
        relation: { type: "LINKS", from: ["Units"], to: ["Gear"], cardinality: "one" },
      }),
    ).toThrow(ProposalError);
    expect(modelText(dir)).toEqual(before);
  });

  it("AC-022.10: the same notes produce the same proposal sections", () => {
    // covers: AC-022.10
    const dir = workspace();
    note(dir, "units/_units.md", { title: "Units", note_kind: "hub", status: "active", summary: "Units drill down through PART_OF." }, "# Units\n");
    note(dir, "units/a.md", { title: "A", note_kind: "entity", status: "active", summary: "A", entity_id: "UN-1", related_entity_ids: ["GV-1"] }, "# A\n");
    note(dir, "units/b.md", { title: "B", note_kind: "entity", status: "active", summary: "B", entity_id: "UN-2", related_entity_ids: ["GV-2"] }, "# B\n");
    note(dir, "gear/a.md", { title: "Gear", note_kind: "entity", status: "active", summary: "Gear", entity_id: "GV-1" }, "# Gear\n");
    note(dir, "gear/b.md", { title: "Gear two", note_kind: "entity", status: "active", summary: "Gear two", entity_id: "GV-2" }, "# Gear two\n");
    const first = proposeFromContent(dir, parseProposalRequest({}));
    const second = proposeFromContent(dir, parseProposalRequest({}));
    expect(second).toEqual(first);
  });
});
