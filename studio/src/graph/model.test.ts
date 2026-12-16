import { describe, expect, it } from "vitest";
import { NO_DOMAIN_LABEL, readModelLabels, toEdgeView, toNodeView } from "./model.ts";

const MODEL = {
  domains: [{ id: "systems", title: "Systems and applications" }],
  types: [{ name: "App", label: "Application" }],
  relations: [
    { type: "RUNS_ON", vocabulary: "serving" },
    { type: "MENTIONS_LOOSELY" },
  ],
  vocabulary: [{ term: "serving", reads_as: "provides functionality to" }],
};
const labels = readModelLabels(MODEL);

describe("graph view model", () => {
  // covers: AC-062.1
  it("AC-062.1 maps a node from each audited read to its title, type label and domain title", () => {
    const reads = {
      explorer: { element: "node", id: "AP-1", kind: "entity", layer: "core", type: "App", type_label: "Application", domain: "systems", state: "baseline", title: "Ticketing" },
      nodeRead: { id: "AP-1", kind: "entity", layer: "core", type: "App", type_label: "Application", domain: "systems", state: "baseline", title: "Ticketing", summary: "x" },
      reviewRef: { id: "AP-1", kind: "entity", layer: "core", type: "App", domain: "systems", state: null, title: "Ticketing" },
      domainTree: { id: "AP-1", type: "App", domain: "systems", title: "Ticketing" },
      viewpointRun: { id: "AP-1", title: "Ticketing", type: "App", type_label: null, domain: "systems", state: "baseline", layer: "core", status: "active", props: {}, in_scope: true },
    };

    const views = Object.values(reads).map((row) => toNodeView(row, labels));

    for (const view of views) {
      expect([view.title, view.typeLabel, view.domainTitle]).toEqual(["Ticketing", "Application", "Systems and applications"]);
    }
  });

  // covers: AC-062.2
  it("AC-062.2 takes the model's label when the read sends only the type name", () => {
    expect(toNodeView({ id: "AP-1", type: "App", title: "T" }, labels).typeLabel).toBe("Application");
    expect(toNodeView({ id: "XX-1", type: "Unknown", title: "T" }, labels).typeLabel).toBe("Unknown");
  });

  // covers: AC-062.3
  it("AC-062.3 falls back to the domain ID, and to No domain without one", () => {
    expect(toNodeView({ id: "A", domain: "ops", title: "T" }, labels).domainTitle).toBe("ops");
    expect(toNodeView({ id: "A", domain: null, title: "T" }, labels).domainTitle).toBe(NO_DOMAIN_LABEL);
  });

  // covers: AC-062.4
  it("AC-062.4 uses the node ID when the node has no title", () => {
    const view = toNodeView({ id: "AP-12345678-abcd", type: "App" }, labels);
    expect([view.title, view.named]).toEqual(["AP-12345678-abcd", false]);
  });

  it("names a working item, a note and a source by their kind", () => {
    expect(toNodeView({ id: "MEM-1", layer: "working", type: "" }, labels)).toMatchObject({ kind: "working", typeLabel: "Working item" });
    expect(toNodeView({ id: "NOTE-1", kind: "note", type: "" }, labels)).toMatchObject({ kind: "note", typeLabel: "Note" });
    expect(toNodeView({ id: "SRC-1", kind: "source", type: "" }, labels)).toMatchObject({ kind: "source", typeLabel: "Source" });
  });

  it("maps an edge with its vocabulary term, and none for an unmapped or engine relation", () => {
    expect(toEdgeView({ id: "E1", type: "RUNS_ON", from: "a", to: "b", status: "proposed", confidence: 0.4 }, labels)).toMatchObject({
      relation: "RUNS_ON",
      term: "serving",
      status: "proposed",
      confidence: 0.4,
    });
    expect(toEdgeView({ id: "E2", type: "MENTIONS_LOOSELY", from: "a", to: "b" }, labels).term).toBeNull();
    expect(toEdgeView({ id: "E3", type: "DESCRIBES", from: "a", to: "b" }, labels).term).toBeNull();
    expect(labels.readings.get("serving")).toBe("provides functionality to");
  });
});
