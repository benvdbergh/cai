import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { loadModel, type ModelLoadResult } from "./load.ts";

const FIXTURES = join(process.cwd(), "tests/fixtures");
const fixtureWorkspaces = readdirSync(FIXTURES, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== "benchmark" && existsSync(join(FIXTURES, d.name, "workspace.yaml")))
  .map((d) => d.name)
  .sort();

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A temporary workspace with the given model files (raw YAML text). */
function workspace(files: Partial<Record<"domains" | "types" | "relations" | "expectations", string>>): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-model-"));
  temps.push(dir);
  mkdirSync(join(dir, "model"));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, "model", `${name}.yaml`), text);
  return dir;
}

const DOMAINS = `
- id: org
  title: Organization
  root: vault/org
  hierarchy_relation: PART_OF
- id: systems
  root: vault/systems
`;
const TYPES = `
- name: Unit
  prefix: UN
  domain: org
  label: Unit
- name: App
  prefix: AP
  domain: systems
  label: Application
`;
const RELATIONS = `
- type: PART_OF
  from: [Unit]
  to: [Unit]
  cardinality: many
  vocabulary: composition
- type: USED_BY
  from: [App]
  to: [Unit]
  cardinality: many
  vocabulary: serving
`;

const errors = (r: ModelLoadResult) => r.findings.filter((f) => f.severity === "error");
const warnings = (r: ModelLoadResult) => r.findings.filter((f) => f.severity === "warning");

describe("model loader (FEAT-002)", () => {
  describe("fixture workspaces", () => {
    it("finds the three fixture workspaces", () => {
      expect(fixtureWorkspaces).toHaveLength(3);
    });
    for (const name of fixtureWorkspaces) {
      it(`AC-002.1: ${name} loads valid with every domain, type and relation`, () => {
        const dir = join(FIXTURES, name);
        const result = loadModel(dir);
        expect(errors(result)).toEqual([]);
        expect(result.valid).toBe(true);
        const count = (file: string) => (parseYaml(readFileSync(join(dir, "model", file), "utf8")) as unknown[]).length;
        expect(result.domains).toHaveLength(count("domains.yaml"));
        expect(result.types).toHaveLength(count("types.yaml"));
        expect(result.relations).toHaveLength(count("relations.yaml"));
      });
    }
  });

  it("AC-002.2: a workspace without a model folder is valid and empty", () => {
    const dir = mkdtempSync(join(tmpdir(), "cai-model-"));
    temps.push(dir);
    const result = loadModel(dir);
    expect(result).toMatchObject({ valid: true, domains: [], types: [], relations: [], findings: [] });
  });

  it("accepts a well-formed model with no findings", () => {
    const result = loadModel(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS }));
    expect(result.findings).toEqual([]);
    expect(result.valid).toBe(true);
  });

  describe("AC-002.3: type domain", () => {
    it("reports a type without a domain", () => {
      const result = loadModel(workspace({ domains: DOMAINS, types: "- name: Loose\n  prefix: LO\n  label: Loose\n" }));
      expect(result.valid).toBe(false);
      expect(errors(result)).toContainEqual(expect.objectContaining({ file: "types.yaml", item: "Loose", rule: "type.domain-missing" }));
    });
    it("reports a type whose domain domains.yaml does not list", () => {
      const result = loadModel(workspace({ domains: DOMAINS, types: "- name: Stray\n  prefix: ST\n  domain: finance\n  label: Stray\n" }));
      expect(result.valid).toBe(false);
      expect(errors(result)).toContainEqual(expect.objectContaining({ item: "Stray", rule: "type.domain-unknown" }));
    });
  });

  describe("AC-002.4: domain roots", () => {
    it.each([
      ["equal", "vault/a", "vault/a/"],
      ["nested", "vault/a", "vault/a/b"],
    ])("reports %s roots naming both domains", (_kind, ra, rb) => {
      const result = loadModel(workspace({ domains: `- id: one\n  root: ${ra}\n- id: two\n  root: ${rb}\n` }));
      expect(result.valid).toBe(false);
      const finding = errors(result).find((f) => f.rule === "domain.root-overlap");
      expect(finding?.message).toContain('"one"');
      expect(finding?.message).toContain('"two"');
    });
    it("does not treat a shared name prefix as nesting", () => {
      const result = loadModel(workspace({ domains: "- id: one\n  root: vault/org\n- id: two\n  root: vault/organization\n" }));
      expect(result.valid).toBe(true);
    });
  });

  describe("AC-002.5: hierarchy relation", () => {
    it("reports a hierarchy relation that is not in the catalog", () => {
      const result = loadModel(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS.replace("type: PART_OF", "type: CONTAINS") }));
      expect(result.valid).toBe(false);
      expect(errors(result)).toContainEqual(expect.objectContaining({ item: "org", rule: "domain.hierarchy-unknown" }));
      expect(errors(result).find((f) => f.rule === "domain.hierarchy-unknown")?.message).toContain("PART_OF");
    });
    it("reports a hierarchy relation that allows types outside its domain", () => {
      const result = loadModel(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS.replace("from: [Unit]\n  to: [Unit]", "from: [Unit, App]\n  to: [Unit]") }));
      expect(result.valid).toBe(false);
      const finding = errors(result).find((f) => f.rule === "domain.hierarchy-outside");
      expect(finding).toMatchObject({ item: "org" });
      expect(finding?.message).toContain("PART_OF");
      expect(finding?.message).toContain("App");
    });
  });

  describe("AC-002.6: prefixes", () => {
    it("reports two types with the same prefix", () => {
      const result = loadModel(workspace({ domains: DOMAINS, types: TYPES.replace("prefix: AP", "prefix: UN") }));
      expect(result.valid).toBe(false);
      const finding = errors(result).find((f) => f.rule === "type.prefix-duplicate");
      expect(finding).toMatchObject({ item: "App" });
      expect(finding?.message).toContain("UN");
    });
    it.each(["NOTE", "SRC", "MEM", "EDG"])("reports the reserved prefix %s", (prefix) => {
      const result = loadModel(workspace({ domains: DOMAINS, types: TYPES.replace("prefix: AP", `prefix: ${prefix}`) }));
      expect(result.valid).toBe(false);
      expect(errors(result)).toContainEqual(expect.objectContaining({ item: "App", rule: "type.prefix-reserved" }));
    });
    it("does not check the prefix format", () => {
      const result = loadModel(workspace({ domains: DOMAINS, types: TYPES.replace("prefix: AP", "prefix: app-1"), relations: RELATIONS }));
      expect(result.valid).toBe(true);
    });
  });

  describe("AC-002.7: relation catalog", () => {
    it("reports a relation that names an unknown type", () => {
      const result = loadModel(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS.replace("from: [App]", "from: [Server]") }));
      expect(result.valid).toBe(false);
      expect(errors(result)).toContainEqual(expect.objectContaining({ item: "USED_BY", rule: "relation.type-unknown" }));
    });
    it("reports a cardinality other than one or many", () => {
      const result = loadModel(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS.replace("cardinality: many\n  vocabulary: serving", "cardinality: several\n  vocabulary: serving") }));
      expect(result.valid).toBe(false);
      expect(errors(result)).toContainEqual(expect.objectContaining({ item: "USED_BY", rule: "relation.cardinality" }));
    });
    it("reports a vocabulary term outside the standard vocabulary", () => {
      const result = loadModel(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS.replace("vocabulary: serving", "vocabulary: powers") }));
      expect(result.valid).toBe(false);
      expect(errors(result)).toContainEqual(expect.objectContaining({ item: "USED_BY", rule: "relation.vocabulary-unknown" }));
    });
    it("reports a relation declared twice", () => {
      const result = loadModel(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS + RELATIONS.split("- type: USED_BY")[1]!.replace(/^/, "- type: USED_BY") }));
      expect(errors(result)).toContainEqual(expect.objectContaining({ item: "USED_BY", rule: "relation.type-duplicate" }));
    });
  });

  it("AC-002.8: a relation without a vocabulary term is valid and listed as unmapped", () => {
    const result = loadModel(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS.replace("\n  vocabulary: serving", "") }));
    expect(result.valid).toBe(true);
    expect(result.unmapped).toEqual(["USED_BY"]);
    expect(warnings(result)).toContainEqual(expect.objectContaining({ item: "USED_BY", rule: "relation.unmapped" }));
  });

  it("AC-002.9: a YAML syntax error names file and line, and other files are still checked", () => {
    const result = loadModel(
      workspace({
        domains: DOMAINS,
        types: "- name: Unit\n  prefix: UN\n  domain: org\n  label: [unclosed\n",
        relations: RELATIONS.replace("vocabulary: serving", "vocabulary: powers"),
      }),
    );
    expect(result.valid).toBe(false);
    const syntax = errors(result).find((f) => f.rule === "file.yaml-syntax");
    expect(syntax).toMatchObject({ file: "types.yaml" });
    expect(syntax?.line).toBeGreaterThan(0);
    expect(errors(result)).toContainEqual(expect.objectContaining({ file: "relations.yaml", rule: "relation.vocabulary-unknown" }));
    // Types could not be read, so relations are not reported for naming unknown types.
    expect(errors(result).some((f) => f.rule === "relation.type-unknown")).toBe(false);
  });

  it("AC-002.9: a syntax error in expectations.yaml is reported", () => {
    const result = loadModel(workspace({ expectations: "- id: x\n  rule: [\n" }));
    expect(errors(result)).toContainEqual(expect.objectContaining({ file: "expectations.yaml", rule: "file.yaml-syntax" }));
  });

  it("AC-002.10: the same files give the same findings in the same order", () => {
    const dir = workspace({
      domains: "- id: b\n  root: x\n- id: a\n  root: x/y\n  extra: 1\n",
      types: "- name: T\n  prefix: NOTE\n  domain: c\n- name: S\n  prefix: SS\n",
      relations: "- type: R\n  from: [Q]\n  to: [T]\n  cardinality: lots\n",
    });
    const first = loadModel(dir).findings;
    expect(first.length).toBeGreaterThan(4);
    expect(loadModel(dir).findings).toEqual(first);
    const keys = first.map((f) => `${f.file}|${f.item}|${f.rule}`);
    const order = ["domains.yaml", "types.yaml", "relations.yaml", "expectations.yaml"];
    const sorted = [...first].sort(
      (x, y) => order.indexOf(x.file) - order.indexOf(y.file) || x.item.localeCompare(y.item, "en") || x.rule.localeCompare(y.rule, "en"),
    );
    expect(keys).toEqual(sorted.map((f) => `${f.file}|${f.item}|${f.rule}`));
  });

  it("AC-002.11: a type without a label is valid, warned, and uses its name", () => {
    const result = loadModel(workspace({ domains: DOMAINS, types: TYPES.replace("\n  label: Application", ""), relations: RELATIONS }));
    expect(result.valid).toBe(true);
    expect(warnings(result)).toContainEqual(expect.objectContaining({ item: "App", rule: "type.label-missing" }));
    expect(result.types.find((t) => t.name === "App")?.label).toBe("App");
  });

  it("warns about unknown keys and missing overlays or methods without invalidating", () => {
    const result = loadModel(
      workspace({ domains: "- id: org\n  root: vault/org\n  colour: red\n  overlay: model/domains/org.md\n  method: no-such-method\n" }),
    );
    expect(result.valid).toBe(true);
    expect(warnings(result).map((f) => f.rule).sort()).toEqual(["domain.method-missing", "domain.overlay-missing", "entry.unknown-key"]);
  });
});

