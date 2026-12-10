// Saved viewpoints (FEAT-037; 03 · Viewpoint definition): validation, save, list, get and delete.
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { ModelLoadResult } from "../model/load.ts";
import { deleteViewpoint, getViewpoint, listViewpoints, saveViewpoint, validate, ViewpointError } from "./index.ts";

const MODEL = {
  valid: true,
  domains: [{ id: "systems", root: "vault/systems" }, { id: "portfolio", root: "vault/portfolio" }],
  types: [
    { name: "App", prefix: "APP", domain: "systems", label: "Application" },
    { name: "Capability", prefix: "CAP", domain: "portfolio", label: "Capability" },
  ],
  relations: [{ type: "SUPPORTED_BY", from: ["Capability"], to: ["App"], cardinality: "many" }],
  unmapped: [],
  findings: [],
} as unknown as ModelLoadResult;

const GOOD = {
  title: "Capability heatmap",
  question: "Which capabilities are thinly supported?",
  scope: { domains: ["portfolio", "systems"], types: ["Capability"], relations: ["SUPPORTED_BY"], depth: 2, state: "baseline", layer: "core", where: { status: "active" } },
  layout: "heatmap",
  group_by: "parent",
  measure: "count(SUPPORTED_BY)",
};

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function workspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-viewpoints-"));
  temps.push(dir);
  return dir;
}

describe("viewpoints (FEAT-037)", () => {
  it("accepts a viewpoint whose scope names model domains, types and relations", () => {
    expect(validate(GOOD, MODEL)).toEqual([]);
  });

  it("refuses an empty title, an unknown type, a type outside the domains and a measure on a relation out of scope", () => {
    // covers: AC-037.28
    const issues = validate({ ...GOOD, title: " ", scope: { ...GOOD.scope, domains: ["systems"], types: ["Capability", "Nope"], relations: [] }, layout: "diagram" }, MODEL);
    expect(issues).toEqual(
      expect.arrayContaining([
        "title is required.",
        "Type Nope is not in the model.",
        "Type Capability is not in the selected domains.",
        "measure counts SUPPORTED_BY, which is not in scope.relations.",
        "A diagram layout needs at least one relation in scope.relations.",
      ]),
    );
  });

  it("saves, lists, reads and deletes a viewpoint file; a rename keeps the file id", () => {
    // covers: AC-037.6
    const dir = workspace();
    const first = saveViewpoint(dir, MODEL, "capability-heatmap", GOOD, "agent");
    expect(first.created).toBe(true);
    expect(first.viewpoint.origin).toBe("agent");
    expect(readFileSync(join(dir, "model", "viewpoints", "capability-heatmap.yaml"), "utf8")).toContain("title: Capability heatmap");

    const renamed = saveViewpoint(dir, MODEL, "capability-heatmap", { ...GOOD, title: "Thin capabilities", positions: { "CAP-1": [10, 20] } }, "user");
    expect(renamed.created).toBe(false);
    expect(renamed.viewpoint.origin).toBe("agent");
    expect(getViewpoint(dir, "capability-heatmap")).toMatchObject({ id: "capability-heatmap", title: "Thin capabilities", positions: { "CAP-1": [10, 20] } });
    expect(listViewpoints(dir).map((v) => v.id)).toEqual(["capability-heatmap"]);

    expect(deleteViewpoint(dir, "capability-heatmap")).toEqual({ id: "capability-heatmap", deleted: true });
    expect(existsSync(join(dir, "model", "viewpoints", "capability-heatmap.yaml"))).toBe(false);
    expect(() => getViewpoint(dir, "capability-heatmap")).toThrow(ViewpointError);
  });

  it("refuses an invalid save and a path-like id, and writes nothing", () => {
    const dir = workspace();
    expect(() => saveViewpoint(dir, MODEL, "bad", { ...GOOD, title: "" }, "user")).toThrow(/title is required/);
    expect(() => saveViewpoint(dir, MODEL, "../escape", GOOD, "user")).toThrow(ViewpointError);
    expect(listViewpoints(dir)).toEqual([]);
  });
});
