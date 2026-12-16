import { describe, expect, it } from "vitest";
import type { NodeKind } from "./model.ts";
import { hoverText, isDashedEdge, KIND_RULES, legendEntries } from "./rules.ts";

const node = (kind: NodeKind, state: "baseline" | "target" = "baseline") => ({ kind, state });

describe("graph drawing rules", () => {
  // covers: AC-062.5
  it("AC-062.5 gives each kind its own shape in 2D and 3D, named with the same legend word", () => {
    const kinds: NodeKind[] = ["entity", "note", "source", "working"];

    const shapes2d = new Set(kinds.filter((kind) => kind !== "working").map((kind) => KIND_RULES[kind].shape2d));
    const shapes3d = new Set(kinds.filter((kind) => kind !== "working").map((kind) => KIND_RULES[kind].shape3d));

    expect(shapes2d.size).toBe(3);
    expect(shapes3d.size).toBe(3);
    expect(legendEntries(kinds.map((kind) => node(kind))).map((entry) => entry.text)).toEqual([
      "Round: entity",
      "Square: note or working item",
      "Diamond: source",
    ]);
  });

  // covers: AC-062.11
  it("AC-062.11 dashes a proposed edge from its status, never a weak current one", () => {
    expect(isDashedEdge({ status: "active", state: "baseline" })).toBe(false);
    expect(isDashedEdge({ status: null, state: "baseline" })).toBe(false);
    expect(isDashedEdge({ status: "proposed", state: "baseline" })).toBe(true);
    expect(isDashedEdge({ status: null, state: "target" })).toBe(true);
  });

  // covers: AC-062.20
  it("AC-062.20 names only the shapes, outlines, lines and tones a drawing uses", () => {
    const entries = legendEntries(
      [{ kind: "entity", state: "target", change: "added" }, node("entity")],
      [{ status: "active", state: "baseline", change: "removed" }],
    );

    expect(entries.map((entry) => entry.key)).toEqual(["shape:round", "outline:target", "tone:added", "tone:removed"]);
    expect(legendEntries([node("note")]).map((entry) => entry.text)).toEqual(["Square: note"]);
  });

  // covers: AC-062.12
  it("AC-062.12 hover text names the title, type label and domain", () => {
    expect(hoverText({ title: "Ticketing", typeLabel: "Application", domainTitle: "Systems" })).toBe("Ticketing · Application · Systems");
  });
});
