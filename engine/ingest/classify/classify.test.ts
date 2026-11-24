// FEAT-024 domain-first classifier. Fixture model only. No vault and no company names.
import { describe, expect, it } from "vitest";
import { GraphConfigError } from "../../graph/settings.ts";
import type { ModelLoadResult } from "../../model/load.ts";
import { classifyNote, type ClassifyInput, type ClassifySettings, DEFAULT_CLASSIFY_SETTINGS, readClassifySettings } from "./index.ts";

const MODEL: ModelLoadResult = {
  valid: true,
  domains: [
    { id: "roster", title: "Roster", root: "vault/roster" },
    { id: "catalog", title: "Catalog", root: "vault/catalog" },
    { id: "fleet", title: "Fleet", root: "vault/fleet" },
  ],
  types: [
    { name: "Team", prefix: "TM", domain: "roster", label: "Team", template: "team", placement: "teams" },
    { name: "Role", prefix: "RL", domain: "roster", label: "Role", template: "role", placement: "roles" },
    { name: "Product", prefix: "PD", domain: "catalog", label: "Product", template: "product" },
    { name: "Vehicle", prefix: "VH", domain: "fleet", label: "Vehicle", template: "vehicle" },
  ],
  relations: [],
  unmapped: [],
  findings: [],
};

const EMPTY: ModelLoadResult = { valid: true, domains: [], types: [], relations: [], unmapped: [], findings: [] };

function run(over: Partial<ClassifyInput> = {}, settings?: Partial<ClassifySettings>, model: ModelLoadResult = MODEL) {
  return classifyNote({ path: "vault/inbox/note.md", text: "", frontMatter: {}, ...over }, model, settings);
}

describe("classifyNote", () => {
  it("AC-024.1: a note under a domain root proposes that domain and the type its title names", () => {
    // covers: AC-024.1
    const named = run({ path: "vault/roster/alpha.md", frontMatter: { title: "Team" } });
    expect(named.domain).toBe("roster");
    expect(named.type).toBe("Team");
    expect(named.method).toBe("folder+content");
    expect(named.state).toBe("baseline");
    expect(named.ambiguous).toBe(false);
    expect(named.unclassified).toBe(false);
    expect(named.confidence).toBe(0.6);
    expect(named.targetId).toBeNull();
    expect(named.supportingDomains).toEqual([]);
    expect(named.evidence).toContain("Domain \"roster\" scores 1.00 (folder, content).");
    expect(named.evidence).toContain("Type \"Team\" scores 0.60 (content).");
    expect(named.evidence).toContain("State is baseline.");

    const placed = run({ path: "vault/roster/teams/alpha.md", frontMatter: { title: "Alpha" } });
    expect(placed.domain).toBe("roster");
    expect(placed.type).toBe("Team");
    expect(placed.method).toBe("folder+placement");
    expect(placed.confidence).toBe(0.46);
    expect(placed.unclassified).toBe(false);
    expect(placed.evidence).toContain("Type \"Team\" scores 0.46 (placement).");
  });

  it("AC-024.2: two domains at the same score are ambiguous and propose no type", () => {
    // covers: AC-024.2
    const result = run({ frontMatter: { title: "Catalog roster" } });
    expect(result.ambiguous).toBe(true);
    expect(result.domain).toBe("catalog");
    expect(result.type).toBeNull();
    expect(result.unclassified).toBe(true);
    expect(result.confidence).toBe(0);
    expect(result.supportingDomains).toEqual([]);
    expect(result.state).toBeNull();
    expect(result.evidence).toContain("Domain \"catalog\" and domain \"roster\" are ambiguous (0.60 and 0.60).");
  });

  it("AC-024.3: a note that spans domains keeps the main domain and lists the other as supporting", () => {
    // covers: AC-024.3
    const result = run({ frontMatter: { title: "Team", summary: "Product" } });
    expect(result.domain).toBe("roster");
    expect(result.type).toBe("Team");
    expect(result.supportingDomains).toEqual(["catalog"]);
    expect(result.ambiguous).toBe(false);
    expect(result.unclassified).toBe(false);
    expect(result.confidence).toBe(0.6);
    expect(result.method).toBe("content");
    expect(result.evidence).toContain("Domain \"catalog\" is supporting.");
  });

  it("AC-024.4: planned or desired content is a target and does not replace a baseline element", () => {
    // covers: AC-024.4
    const planned = run({ frontMatter: { title: "Planned team" } });
    expect(planned.type).toBe("Team");
    expect(planned.state).toBe("target");
    expect(planned.targetId).toBeNull();
    expect(planned.evidence.join(" ")).toContain("does not replace a baseline element");
    expect(Object.keys(planned)).not.toContain("replaces");

    const desired = run({ frontMatter: { title: "Team" }, text: "The desired end is smaller." });
    expect(desired.type).toBe("Team");
    expect(desired.state).toBe("target");

    const current = run({ frontMatter: { title: "Team" }, text: "The team exists today." });
    expect(current.state).toBe("baseline");
    expect(current.domain).toBe("roster");
  });

  it("AC-024.5: below the floor no type is proposed, and a domain root stays a hint", () => {
    // covers: AC-024.5
    const weak = run({ path: "vault/inbox/loose.md", text: "A team helps." });
    expect(weak.domain).toBeNull();
    expect(weak.type).toBeNull();
    expect(weak.unclassified).toBe(true);
    expect(weak.ambiguous).toBe(false);
    expect(weak.confidence).toBe(0.2);
    expect(weak.confidence).toBeLessThan(DEFAULT_CLASSIFY_SETTINGS.floor);
    expect(weak.state).toBeNull();
    expect(weak.method).toBe("content");
    expect(weak.evidence).toContain("No domain reaches the floor 0.40.");
    expect(weak.evidence).toContain("No type reaches the floor 0.40.");

    const hint = run({ path: "vault/roster/alpha.md", frontMatter: { title: "Alpha" }, text: "No match" }, { floor: 0.9 });
    expect(hint.domain).toBe("roster");
    expect(hint.type).toBeNull();
    expect(hint.unclassified).toBe(true);
    expect(hint.confidence).toBeLessThan(0.9);
    expect(hint.evidence).toContain("Domain \"roster\" scores 0.46 (folder).");
    expect(hint.evidence).toContain("No type reaches the floor 0.90.");
  });

  it("AC-024.6: a template tag proposes the matching type and its domain", () => {
    // covers: AC-024.6
    const result = run({ frontMatter: { tags: ["product"] }, text: "No prose match" });
    expect(result.domain).toBe("catalog");
    expect(result.type).toBe("Product");
    expect(result.method).toBe("template");
    expect(result.confidence).toBe(0.74);
    expect(result.unclassified).toBe(false);
    expect(result.ambiguous).toBe(false);
    expect(result.evidence).toContain("Type \"Product\" scores 0.74 (template).");
    expect(result.evidence).toContain("The confidence is at or above confidence.trusted (0.70).");
  });

  it("AC-024.7: session context proposes a domain, and a title proposes the type", () => {
    // covers: AC-024.7
    const alone = run({ sessionPaths: ["vault/fleet/ship.md"], text: "No match" });
    expect(alone.domain).toBe("fleet");
    expect(alone.type).toBeNull();
    expect(alone.unclassified).toBe(true);
    expect(alone.confidence).toBe(0);
    expect(alone.method).toBe("session");
    expect(alone.evidence).toContain("Domain \"fleet\" scores 0.48 (session).");

    const named = run({ sessionPaths: ["vault/fleet/ship.md"], frontMatter: { title: "Vehicle" } });
    expect(named.domain).toBe("fleet");
    expect(named.type).toBe("Vehicle");
    expect(named.method).toBe("session+content");
    expect(named.confidence).toBe(0.6);
    expect(named.unclassified).toBe(false);
  });

  it("AC-024.8: the target is the matching entity id, and a close pair of text ids is ambiguous", () => {
    // covers: AC-024.8
    const declared = run({
      frontMatter: {
        entity_id: "TM-a1b2c3d4-e5f6",
        related_entity_ids: ["PD-aabbccdd-eeff"],
      },
      text: "Also see TM-bbbbbbbb-cccc.",
    });
    expect(declared.domain).toBe("roster");
    expect(declared.type).toBe("Team");
    expect(declared.targetId).toBe("TM-a1b2c3d4-e5f6");
    expect(declared.ambiguous).toBe(false);
    expect(declared.supportingDomains).toEqual(["catalog"]);
    expect(declared.method).toBe("entity-id+related-entity");
    expect(declared.evidence).toContain("Target entity is TM-a1b2c3d4-e5f6.");
    expect(declared.evidence).toContain("Related entity PD-aabbccdd-eeff supports domain \"catalog\".");

    const contested = run({
      frontMatter: { title: "Team" },
      text: "See TM-a1b2c3d4-e5f6 and TM-b1b2c3d4-e5f6.",
    });
    expect(contested.type).toBe("Team");
    expect(contested.ambiguous).toBe(true);
    expect(contested.targetId).toBe("TM-a1b2c3d4-e5f6");
    expect(contested.evidence).toContain("Target TM-a1b2c3d4-e5f6 and target TM-b1b2c3d4-e5f6 are ambiguous.");

    const unknown = run({ frontMatter: { title: "Team", entity_id: "ZZ-a1b2c3d4-e5f6" } });
    expect(unknown.type).toBe("Team");
    expect(unknown.targetId).toBeNull();
    expect(unknown.evidence).toContain("Entity id \"ZZ-a1b2c3d4-e5f6\" matches no type.");
  });

  it("AC-024.9: a model with no domain returns an unclassified note", () => {
    // covers: AC-024.9
    const result = run({ frontMatter: { title: "Team" }, text: "A team helps." }, undefined, EMPTY);
    expect(result.domain).toBeNull();
    expect(result.type).toBeNull();
    expect(result.targetId).toBeNull();
    expect(result.unclassified).toBe(true);
    expect(result.ambiguous).toBe(false);
    expect(result.confidence).toBe(0);
    expect(result.method).toBe("none");
    expect(result.state).toBeNull();
    expect(result.supportingDomains).toEqual([]);
    expect(result.evidence).toContain("The model has no domain.");
  });

  it("AC-024.10: settings use the confidence keys, and the floor and margin change the result", () => {
    // covers: AC-024.10
    expect(readClassifySettings({})).toEqual(DEFAULT_CLASSIFY_SETTINGS);
    expect(readClassifySettings({ confidence: { floor: 0.5, trusted: 0.8, ambiguity_margin: 0.05 } })).toEqual({
      floor: 0.5,
      trusted: 0.8,
      ambiguityMargin: 0.05,
    });
    expect(() => readClassifySettings({ confidence: { ambiguity_margin: 1.1 } })).toThrow(GraphConfigError);
    expect(() => readClassifySettings({ confidence: { floor: 0.9, trusted: 0.2 } })).toThrow(/above/);

    const highFloor = run({ path: "vault/roster/alpha.md", frontMatter: { title: "Team" } }, { floor: 0.8 });
    expect(highFloor.domain).toBe("roster");
    expect(highFloor.type).toBeNull();
    expect(highFloor.unclassified).toBe(true);
    expect(highFloor.confidence).toBe(0.6);
    expect(highFloor.confidence).toBeLessThan(0.8);

    const span = { frontMatter: { title: "Team", summary: "Product" } };
    expect(run(span).ambiguous).toBe(false);
    expect(run(span).supportingDomains).toEqual(["catalog"]);
    const wide = run(span, { ambiguityMargin: 0.25 });
    expect(wide.ambiguous).toBe(true);
    expect(wide.supportingDomains).toEqual([]);
    expect(wide.domain).toBe("roster");
    expect(run(span, { ambiguityMargin: 0.19 }).ambiguous).toBe(false);
  });

  it("AC-024.11: two types at the same score are ambiguous and the first name wins", () => {
    // covers: AC-024.11
    const result = run({ path: "vault/roster/note.md", frontMatter: { title: "Team role" } });
    expect(result.domain).toBe("roster");
    expect(result.type).toBe("Role");
    expect(result.ambiguous).toBe(true);
    expect(result.unclassified).toBe(false);
    expect(result.confidence).toBe(0.6);
    expect(result.evidence).toContain("Type \"Role\" and type \"Team\" are ambiguous (0.60 and 0.60).");
  });

  it("AC-024.12: the same input returns the same value and writes nothing", () => {
    // covers: AC-024.12
    const input: ClassifyInput = { path: "vault/inbox/missing.md", text: "A team helps.", frontMatter: { title: "Team" } };
    const first = classifyNote(input, MODEL);
    const second = classifyNote(input, MODEL);
    expect(second).toEqual(first);
    expect(first.confidence).toBeGreaterThanOrEqual(0);
    expect(first.confidence).toBeLessThanOrEqual(1);
    expect(Object.keys(first).sort()).toEqual(
      ["ambiguous", "confidence", "domain", "evidence", "method", "state", "supportingDomains", "targetId", "type", "unclassified"].sort(),
    );
    expect(classifyNote({ path: "vault/inbox/note.md", text: "", frontMatter: {} }, MODEL).method).toBe("none");
  });
});
