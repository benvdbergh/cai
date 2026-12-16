import { describe, expect, it } from "vitest";
import { fixtureBundle } from "./fixture.ts";
import {
  assignments,
  dashboardKind,
  hierarchyEdges,
  nodesFromTree,
  pickDomain,
  visibleNodes,
  type DomainInfo,
  type DomainLink,
  type EntityNode,
  type RelationInfo,
} from "./model.ts";

// Names unlike any workspace's: the rules must read terms, never domain IDs or relation names.
const domain = (id: string, hierarchy: string): DomainInfo => ({ id, title: id, description: "", root: `vault/${id}`, hierarchy, overlay: "", hub: "" });
const relation = (type: string, term: string): RelationInfo => ({ type, from: [], to: [], term });
const RELATIONS = [relation("REPORTS_INTO", "composition"), relation("GROUPED_IN", "aggregation"), relation("KIND_OF", "specialization"), relation("LOOSELY_UNDER", "")];

function unit(id: string, parentId = "", otherParents?: string[]): EntityNode {
  return {
    id,
    domain: "people",
    title: id,
    type: "Unit",
    label: "Unit",
    parentId,
    ...(otherParents ? { otherParents } : {}),
    state: "baseline",
    folder: "",
    expectedFolder: "",
    body: [],
    retired: false,
  };
}

function link(partial: Partial<DomainLink>): DomainLink {
  return {
    fromId: "JB-1",
    fromTitle: "Payroll run",
    fromDomain: "work",
    relation: "HANDLED_BY",
    term: "assignment",
    toId: "UN-1",
    toTitle: "Finance",
    toDomain: "people",
    state: "baseline",
    ...partial,
  };
}

describe("dashboard view kind from the model (FEAT-066)", () => {
  it("AC-066.1 gives the hierarchy view to a composition or aggregation hierarchy, whatever the domain ID", () => {
    expect(dashboardKind(domain("people", "REPORTS_INTO"), RELATIONS)).toEqual({ kind: "hierarchy", missingRelation: false });
    expect(dashboardKind(domain("catalogue", "GROUPED_IN"), RELATIONS)).toEqual({ kind: "hierarchy", missingRelation: false });
  });

  it("AC-066.3 gives the generic dashboard with no hierarchy relation, another term, or no term", () => {
    expect(dashboardKind(domain("organization", ""), RELATIONS).kind).toBe("generic");
    expect(dashboardKind(domain("strategy", "KIND_OF"), RELATIONS).kind).toBe("generic");
    expect(dashboardKind(domain("people", "LOOSELY_UNDER"), RELATIONS).kind).toBe("generic");
  });

  it("AC-066.4 gives the generic dashboard and says so when the hierarchy relation is not in the catalog", () => {
    expect(dashboardKind(domain("people", "PART_OF_NOTHING"), RELATIONS)).toEqual({ kind: "generic", missingRelation: true });
  });

  it("AC-066.6 opens the first domain in the model's order when none is requested", () => {
    const domains = [domain("people", "REPORTS_INTO"), domain("organization", "REPORTS_INTO")];
    expect(pickDomain(domains)).toBe("people");
    expect(pickDomain(domains, "organization")).toBe("organization");
    expect(pickDomain(domains, "unknown")).toBe("people");
  });

  it("AC-066.19 the fixture's unit domain gets the hierarchy view through its relation, not its ID", () => {
    const bundle = fixtureBundle();
    const units = bundle.domains.find((item) => item.hierarchy === "REPORTS_INTO")!;
    expect(dashboardKind(units, bundle.relations).kind).toBe("hierarchy");
    expect(dashboardKind({ ...units, id: "people" }, bundle.relations).kind).toBe("hierarchy");
    expect(dashboardKind({ ...units, id: "organization", hierarchy: "" }, bundle.relations).kind).toBe("generic");
  });
});

describe("assigned items (FEAT-066)", () => {
  it("AC-066.10 lists a cross-domain item whose relation has the term assignment, under any relation name", () => {
    expect(assignments([link({})], "UN-1", "people")).toEqual([{ id: "JB-1", title: "Payroll run", domain: "work", relation: "HANDLED_BY" }]);
    // An inverse relation reads along its term: the unit is assigned to the job.
    const inverse = link({ fromId: "UN-1", fromTitle: "Finance", fromDomain: "people", toId: "JB-1", toTitle: "Payroll run", toDomain: "work", inverse: true });
    expect(assignments([inverse], "UN-1", "people").map((item) => [item.id, item.relation])).toEqual([["JB-1", "assignment"]]);
  });

  it("AC-066.11 does not list a relation named OWNED_BY that has no vocabulary term", () => {
    expect(assignments([link({ relation: "OWNED_BY", term: "" })], "UN-1", "people")).toEqual([]);
  });

  it("does not list an assignment inside the same domain", () => {
    expect(assignments([link({ fromDomain: "people" })], "UN-1", "people")).toEqual([]);
  });
});

describe("domain-tree rows and the hierarchy (FEAT-066)", () => {
  it("AC-066.15 reads each row's state, and AC-066.8 keeps both parents of a two-parent element", () => {
    const nodes = nodesFromTree(
      "people",
      [
        { id: "UN-1", title: "Finance", type: "Unit", parent_id: null, state: "baseline" },
        { id: "UN-2", title: "Payroll", type: "Unit", parent_id: "UN-1", state: "target" },
        { id: "UN-3", title: "Shared desk", type: "Unit", parent_id: "UN-1" },
        { id: "UN-3", title: "Shared desk", type: "Unit", parent_id: "UN-2" },
      ],
      [],
    );
    expect(nodes.map((node) => [node.id, node.state])).toEqual([
      ["UN-1", "baseline"],
      ["UN-2", "target"],
      ["UN-3", "baseline"],
    ]);
    expect(hierarchyEdges(nodes)).toEqual([
      { parent: "UN-1", child: "UN-2" },
      { parent: "UN-1", child: "UN-3" },
      { parent: "UN-2", child: "UN-3" },
    ]);
  });

  it("AC-066.12 hides a collapsed branch and keeps an element that another open parent shows", () => {
    const nodes = [unit("UN-1"), unit("UN-2", "UN-1"), unit("UN-3", "UN-2"), unit("UN-4"), unit("UN-5", "UN-1", ["UN-4"])];
    const ids = (folded: string[]) => visibleNodes(nodes, new Set(folded)).map((node) => node.id);
    expect(ids([])).toEqual(["UN-1", "UN-2", "UN-3", "UN-4", "UN-5"]);
    expect(ids(["UN-1"])).toEqual(["UN-1", "UN-4", "UN-5"]);
    expect(ids(["UN-1", "UN-4"])).toEqual(["UN-1", "UN-4"]);
    expect(ids(["UN-1", "UN-2"])).toEqual(["UN-1", "UN-4", "UN-5"]);
  });

  it("shows every element of a cycle, which has no top", () => {
    const nodes = [unit("UN-1", "UN-2"), unit("UN-2", "UN-1")];
    expect(visibleNodes(nodes, new Set()).map((node) => node.id)).toEqual(["UN-1", "UN-2"]);
    expect(visibleNodes(nodes, new Set(["UN-1"])).map((node) => node.id)).toEqual(["UN-1"]);
  });
});
