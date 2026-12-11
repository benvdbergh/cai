import { describe, expect, it } from "vitest";
import { FIXTURE, LEDGER_ID } from "../fixture.ts";
import { initialExplorerState, type ExplorerState } from "../state.ts";
import { draftViewpoint, type ModelHints } from "./draft.ts";

function state(change: (s: ExplorerState) => ExplorerState = (s) => s): ExplorerState {
  return change(initialExplorerState());
}

function filters(s: ExplorerState, patch: Partial<ExplorerState["filters"]>): ExplorerState {
  return { ...s, filters: { ...s.filters, ...patch } };
}

describe("draftViewpoint", () => {
  it("AC-057.1: the first-load filters draft a graph viewpoint of every domain, type and relation", () => {
    const draft = draftViewpoint({ graph: FIXTURE, state: state(), title: "Payments map", question: "" });
    expect(draft.viewpoint).toMatchObject({
      id: "payments-map",
      title: "Payments map",
      domains: FIXTURE.domains.map((d) => d.id),
      types: [],
      relations: [],
      depth: 1,
      state: "baseline",
      layer: "core+working",
      layout: "graph",
      groupBy: "none",
      origin: "user",
    });
    expect(draft.path).toBe("model/viewpoints/payments-map.yaml");
    expect(draft.yaml).toContain("layout: graph");
    expect(draft.yaml).not.toContain("question:");
    expect(draft.yaml).not.toMatch(/^measure:/m);
    expect(draft.unsaved).toEqual([]);
  });

  it("keeps the question when one is typed", () => {
    const draft = draftViewpoint({ graph: FIXTURE, state: state(), title: "Payments map", question: "  What runs payments? " });
    expect(draft.viewpoint.question).toBe("What runs payments?");
    expect(draft.yaml).toContain('question: "What runs payments?"');
  });

  it("maps domains, types, terms, state and layer from the filters", () => {
    const s = filters(state(), {
      hiddenDomains: ["markets", "strategy"],
      hiddenTypes: ["Interface", "Event", "Data object", "Data store"],
      hiddenTerms: ["influence", "association", "flow"],
      show: { target: true, working: false, notes: false, sources: false, orphans: true },
    });
    const draft = draftViewpoint({ graph: FIXTURE, state: s, title: "Ops", question: "" });
    // Data has every type off, so it is off too.
    expect(draft.viewpoint.domains).toEqual(["portfolio", "processes", "organisation", "systems"]);
    expect(draft.viewpoint.types).toEqual(
      ["Application", "Epic", "Organisation unit", "Platform", "Process", "Programme", "Project", "Role", "Team"],
    );
    expect(draft.viewpoint.relations).toEqual(
      ["DEPENDS_ON", "OWNS", "PART_OF", "PERFORMS", "READS", "REALIZES", "RESPONSIBLE_FOR", "RUNS_ON", "SERVES", "STORES", "TRIGGERS", "USES", "WRITES"],
    );
    expect(draft.viewpoint.relations).not.toContain("DESCRIBES");
    expect(draft.viewpoint.state).toBe("both");
    expect(draft.viewpoint.layer).toBe("core");
  });

  it("uses the model's type names and catalog relations when caid gives them", () => {
    const model: ModelHints = {
      typeLabels: new Map([["application", "Application"], ["platform", "Platform"], ["interface", "Interface"]]),
      terms: new Map<string, string | null>([["RUNS_ON", "serving"], ["CALLS", null], ["SUPPORTS", "influence"]]),
    };
    const s = filters(state(), {
      hiddenDomains: FIXTURE.domains.map((d) => d.id).filter((id) => id !== "systems"),
      hiddenTypes: ["Interface"],
      hiddenTerms: ["influence"],
    });
    const draft = draftViewpoint({ graph: FIXTURE, state: s, title: "Systems", question: "", model });
    expect(draft.viewpoint.types).toEqual(["application", "platform"]);
    // An unmapped catalog relation stays while `unmapped` is on.
    expect(draft.viewpoint.relations).toEqual(["CALLS", "RUNS_ON"]);
  });

  it("does not take an id that is already saved", () => {
    const draft = draftViewpoint({ graph: FIXTURE, state: state(), title: "Ops", question: "", existingIds: ["ops", "ops-2"] });
    expect(draft.viewpoint.id).toBe("ops-3");
  });

  it("AC-057.4: lists confidence, as-of date and the local start node as not saved, and saves the depth", () => {
    const s: ExplorerState = {
      ...filters(state(), { minConfidence: 0.6, asOf: "2026-01-31" }),
      scope: { mode: "local", depth: 3, centerId: LEDGER_ID },
    };
    const draft = draftViewpoint({ graph: FIXTURE, state: s, title: "Ledger", question: "" });
    expect(draft.viewpoint.depth).toBe(3);
    expect(draft.unsaved).toHaveLength(3);
    expect(draft.unsaved[0]).toMatch(/^Minimum confidence 0\.60/);
    expect(draft.unsaved[1]).toMatch(/^As-of date 2026-01-31/);
    expect(draft.unsaved[2]).toContain(`Ledger Service (${LEDGER_ID})`);
    expect(draft.yaml).not.toContain("0.6");
    expect(draft.yaml).not.toContain("2026-01-31");
    expect(draft.yaml).not.toContain(LEDGER_ID);
  });

  it("AC-057.4: lists the notes, sources and orphans switches it cannot hold", () => {
    const s = filters(state(), { show: { target: false, working: true, notes: true, sources: true, orphans: false } });
    const draft = draftViewpoint({ graph: FIXTURE, state: s, title: "All", question: "" });
    expect(draft.unsaved.map((line) => line.split(":")[0])).toEqual(["Notes shown", "Sources shown", "Nodes without links hidden"]);
  });
});
