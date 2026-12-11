import { describe, expect, it } from "vitest";
import { FIXTURE, LEDGER_ID } from "../fixture.ts";
import { PANEL_ENTRIES } from "../panel/entries.ts";
import type { ExplorerSlotProps } from "../slots.ts";
import { explorerReducer, initialExplorerState, type ExplorerAction, type ExplorerState } from "../state.ts";
import { LOCAL_VIEW_ENTRY } from "./entry.ts";

function props(state: ExplorerState, actions: ExplorerAction[]): ExplorerSlotProps {
  return { graph: FIXTURE, visible: FIXTURE, state, dispatch: (action) => actions.push(action) };
}

describe("Local view panel entry", () => {
  const node = FIXTURE.nodes.find((n) => n.id === LEDGER_ID)!;

  it("is listed in the detail panel", () => {
    expect(PANEL_ENTRIES).toContain(LOCAL_VIEW_ENTRY);
  });

  // covers: AC-055.1, AC-055.5
  it("AC-055.1 AC-055.5 switches to the node's local view and back to the whole graph", () => {
    const actions: ExplorerAction[] = [];
    let state = explorerReducer(initialExplorerState(), { type: "selection/select", id: LEDGER_ID });
    expect(LOCAL_VIEW_ENTRY.pressed?.(props(state, actions), node)).toBe(false);
    LOCAL_VIEW_ENTRY.run(props(state, actions), node);
    state = explorerReducer(state, actions[0]!);
    expect(state.scope).toMatchObject({ mode: "local", centerId: LEDGER_ID });
    expect(LOCAL_VIEW_ENTRY.pressed?.(props(state, actions), node)).toBe(true);
    LOCAL_VIEW_ENTRY.run(props(state, actions), node);
    state = explorerReducer(state, actions[1]!);
    expect(state.scope.mode).toBe("whole");
    expect(state.selection.selectedId).toBe(LEDGER_ID);
  });
});
