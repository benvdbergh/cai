// FEAT-061: the relation choice and edge draft behind the review panel's Edit form.
import { describe, expect, it } from "vitest";
import type { ReviewItem, ReviewNodeRef } from "./fixture.ts";
import {
  edgeDraftOf,
  edgeEditBody,
  isChanged,
  isValid,
  nodeRefOfHit,
  parseRelations,
  previewItem,
  relationChoice,
  swapEnds,
  withEnd,
  type CatalogRelation,
} from "./edit.ts";

const node = (id: string, type: string, extra: Partial<ReviewNodeRef> = {}): ReviewNodeRef => ({
  id,
  kind: "entity",
  layer: "core",
  type,
  domain: null,
  state: "baseline",
  title: id,
  ...extra,
});

const customer = node("CUS-1", "Customer", { title: "Nuvia" });
const product = node("PRD-1", "Product", { title: "stackfleet" });
const team = node("TM-1", "Team");
const note = node("NOTE-1", "Note", { kind: "note", title: "Nuvia" });

const relations: CatalogRelation[] = parseRelations({
  relations: [
    { type: "USES", from: ["Customer"], to: ["Product"], cardinality: "many" },
    { type: "BUYS", from: ["Customer"], to: ["Product", "Service"], cardinality: "many" },
    { type: "OWNED_BY", from: ["Product"], to: ["Team"], cardinality: "one" },
    { type: "BROKEN" },
  ],
});

const edgeItem = (from: ReviewNodeRef, to: ReviewNodeRef, type = "DESCRIBES", confidence = 0.6): ReviewItem => ({
  id: "edge:EDG-1",
  kind: "edge",
  target_id: "EDG-1",
  confidence,
  evidence: ["portfolio/Nuvia.md"],
  cross_domain: false,
  title: null,
  path: null,
  proposal: { type, from: from.id, to: to.id },
  nodes: [from, to],
});

describe("relation choice (FEAT-061)", () => {
  it("skips catalog rows without a type or ends", () => {
    expect(relations.map((r) => r.type)).toEqual(["USES", "BUYS", "OWNED_BY"]);
  });

  it("lists only relations the catalog allows between the two types", () => {
    // covers: AC-061.1
    const choice = relationChoice(relations, customer, product);
    expect(choice.allowed).toEqual(["USES", "BUYS"]);
    expect(choice.hint).toBeNull();
  });

  it("offers only DESCRIBES from a note and says why", () => {
    // covers: AC-061.2
    const choice = relationChoice(relations, note, product);
    expect(choice.allowed).toEqual(["DESCRIBES"]);
    expect(choice.hint).toContain("Nuvia is a note");
  });

  it("FEAT-071: offers a catalog relation that lists Note or Source as an end", () => {
    const withNotes = parseRelations({
      relations: [
        { type: "MENTIONED_IN", from: ["Note"], to: ["Product"], cardinality: "many" },
        { type: "MEASURES", from: ["Source"], to: ["Product"], cardinality: "many" },
      ],
    });
    const fromNote = relationChoice(withNotes, note, product);
    expect(fromNote.allowed).toEqual(["MENTIONED_IN", "DESCRIBES"]);
    expect(fromNote.hint).toBeNull();
    const source = node("SRC-1", "Source", { kind: "source", title: "Ops dashboard" });
    expect(relationChoice(withNotes, source, product).allowed).toEqual(["MEASURES"]);
    expect(relationChoice(withNotes, source, customer).hint).toBe("Ops dashboard is a source. Only relations the catalog lists for Source can use it.");
  });

  it("names relations that fit only the other way round", () => {
    const choice = relationChoice(relations, product, customer);
    expect(choice.allowed).toEqual([]);
    expect(choice.reversed).toEqual(["USES", "BUYS"]);
    expect(choice.hint).toBe("The model has no relation from Product to Customer.");
  });
});

describe("edge draft (FEAT-061)", () => {
  it("follows a new end with the relations for the new pair", () => {
    // covers: AC-061.3
    const draft = edgeDraftOf(edgeItem(note, product))!;
    const next = withEnd(draft, "from", customer, relations);
    expect(next.from.id).toBe("CUS-1");
    expect(next.type).toBe("USES");
    expect(isValid(next, relations)).toBe(true);
  });

  it("swaps the ends and keeps a relation only when it still fits", () => {
    // covers: AC-061.4
    const draft = edgeDraftOf(edgeItem(team, product, "OWNED_BY"))!;
    expect(isValid(draft, relations)).toBe(false);
    const swapped = swapEnds(draft, relations);
    expect([swapped.from.id, swapped.to.id]).toEqual(["PRD-1", "TM-1"]);
    expect(swapped.type).toBe("OWNED_BY");
    expect(isValid(swapped, relations)).toBe(true);
  });

  it("draws the edited relation, ends and confidence before save", () => {
    // covers: AC-061.5
    const item = edgeItem(note, product);
    const draft = { ...withEnd(edgeDraftOf(item)!, "from", customer, relations), confidence: 0.35 };
    const preview = previewItem(item, draft);
    expect(preview.proposal).toMatchObject({ type: "USES", from: "CUS-1", to: "PRD-1" });
    expect(preview.confidence).toBe(0.35);
    expect(preview.nodes?.map((n) => n.id)).toEqual(["NOTE-1", "PRD-1", "CUS-1"]);
    expect(preview.evidence).toEqual(item.evidence);
  });

  it("sends only the fields that changed", () => {
    const item = edgeItem(note, product);
    const start = edgeDraftOf(item)!;
    expect(isChanged(item, start)).toBe(false);
    expect(edgeEditBody(item, start)).toEqual({});
    const draft = { ...withEnd(start, "from", customer, relations), confidence: 0.55 };
    expect(isChanged(item, draft)).toBe(true);
    expect(edgeEditBody(item, draft)).toEqual({ type: "USES", from: "CUS-1", confidence: 0.55 });
  });

  it("has no draft for an edge whose ends the item does not name", () => {
    expect(edgeDraftOf({ ...edgeItem(note, product), nodes: [] })).toBeUndefined();
  });

  it("reads a search hit as a node to pick", () => {
    expect(nodeRefOfHit({ id: "CUS-1", kind: "entity", layer: "core", type: "Customer", domain: "markets", state: "baseline", title: "Nuvia" })).toEqual({
      ...customer,
      domain: "markets",
    });
    expect(nodeRefOfHit({ id: 3 })).toBeUndefined();
  });
});

describe("node draft (FEAT-061)", () => {
  it("keeps a missing confidence empty instead of 0", async () => {
    const { nodeDraftOf, nodeEditBody } = await import("./edit.ts");
    const item: ReviewItem = { id: "node:AP-2", kind: "node", target_id: "AP-2", confidence: null, evidence: [], cross_domain: false, title: "App", path: null, proposal: { type: "App", title: "App", props: {} } };
    const draft = nodeDraftOf(item)!;
    expect(draft.confidence).toBeNull();
    expect(nodeEditBody(item, { ...draft, title: "App 2" })).toEqual({ title: "App 2" });
  });
});
