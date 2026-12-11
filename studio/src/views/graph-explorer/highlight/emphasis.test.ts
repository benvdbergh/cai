import { describe, expect, it } from "vitest";
import { FIXTURE, GATEWAY_ID, HUB_ID, LEDGER_DB_ID, LEDGER_ID } from "../fixture.ts";
import { explorerReducer, initialExplorerState } from "../state.ts";
import { emphasis } from "./emphasis.ts";

describe("Emphasis", () => {
  it("dims nothing when nothing is selected", () => {
    expect(emphasis(FIXTURE, initialExplorerState())).toBeNull();
  });

  // covers: AC-045.16
  it("AC-045.16 makes the selected node and its direct neighbors stand out", () => {
    const shown = emphasis(FIXTURE, initialExplorerState(LEDGER_ID));
    expect(shown?.nodes.has(LEDGER_ID)).toBe(true);
    expect(shown?.nodes.has(GATEWAY_ID)).toBe(true);
    expect(shown?.nodes.has(LEDGER_DB_ID)).toBe(true);
    // Two hops away (Mobile app -> Mobile Banking App -> Payments Gateway -> Ledger) stays dimmed.
    const far = FIXTURE.nodes.find((node) => node.title === "Mobile app");
    expect(far && shown?.nodes.has(far.id)).toBe(false);
  });

  it("lets a set highlight win over the selection, and clearing returns to the selection", () => {
    const selected = initialExplorerState(LEDGER_ID);
    const set = explorerReducer(selected, {
      type: "highlight/set",
      highlight: { kind: "path", label: "Path", nodes: [LEDGER_ID, HUB_ID], edges: [] },
    });
    expect([...(emphasis(FIXTURE, set)?.nodes ?? [])]).toEqual([LEDGER_ID, HUB_ID]);
    const cleared = explorerReducer(set, { type: "highlight/clear" });
    expect(emphasis(FIXTURE, cleared)?.nodes.has(GATEWAY_ID)).toBe(true);
  });
});
