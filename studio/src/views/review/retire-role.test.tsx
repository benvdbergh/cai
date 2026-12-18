// FEAT-072 in the review item panel: a retire and a note link's role change.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ChangeSet } from "../../graph/index.ts";
import { EditEdgeForm } from "./EditEdgeForm.tsx";
import { edgeDraftOf } from "./edit.ts";
import type { ReviewItem, ReviewNodeRef } from "./fixture.ts";
import { panelFor, type PanelContext } from "./panel.ts";

afterEach(cleanup);

const ctx: PanelContext = { trusted: 0.7, floor: 0.4, typeDomains: {}, chosenDomain: "", now: new Date("2026-12-17T12:00:00Z") };
const note: ReviewNodeRef = { id: "NOTE-1", kind: "note", layer: "core", type: "Note", domain: "systems", state: null, title: "Portal overview" };
const app: ReviewNodeRef = { id: "AP-1", kind: "entity", layer: "core", type: "App", domain: "systems", state: "baseline", title: "Customer Portal" };
const team: ReviewNodeRef = { id: "TM-1", kind: "entity", layer: "core", type: "Team", domain: "org", state: "baseline", title: "Web team" };

function item(proposal: Record<string, unknown>, original: Record<string, unknown>, nodes: ReviewNodeRef[]): ReviewItem {
  return {
    id: "edge:EDG-new",
    kind: "edge",
    target_id: "EDG-new",
    confidence: 0.8,
    evidence: ["vault/meeting.md"],
    cross_domain: false,
    title: null,
    path: null,
    proposal,
    nodes,
    original,
    previous_confidence: 0.8,
    replaces: null,
  };
}

function drawn(change: ChangeSet) {
  const title = (id: string) => change.nodes.find((node) => node.id === id)?.title ?? id;
  return change.edges.map((edge) => `${edge.id} ${title(edge.from)} ${edge.relation} ${title(edge.to)} · ${edge.change}${edge.note ? ` · ${edge.note}` : ""}`);
}

describe("retire and role change in the item panel (FEAT-072)", () => {
  it("AC-072.13: a retire draws the edge as retired with no successor, and has no edit draft", () => {
    const retire = item(
      { type: "OWNED_BY", from: "AP-1", to: "TM-1", state: "baseline", confidence: 0.8, proposes: "EDG-old", retire: true },
      { id: "EDG-old", type: "OWNED_BY", from: "AP-1", to: "TM-1", confidence: 0.8 },
      [app, team],
    );
    const panel = panelFor(retire, ctx);
    expect(panel.kindLabel).toBe("Retire edge");
    expect(panel.title).toBe("Retire Customer Portal OWNED_BY Web team");
    expect(drawn(panel.change)).toEqual(["EDG-old Customer Portal OWNED_BY Web team · removed · retired, no successor"]);
    expect(panel.change.nodes.map((n) => n.change)).toEqual(["unchanged", "unchanged"]);
    expect(panel.onAccept).toContain("No edge replaces it; its earlier versions stay");
    expect(panel.onReject).toContain("The edge stays current");
    expect(edgeDraftOf(retire)).toBeUndefined();

    const link = item(
      { type: "DESCRIBES", from: "NOTE-1", to: "AP-1", role: "supporting", proposes: "EDG-old", retire: true },
      { id: "EDG-old", type: "DESCRIBES", from: "NOTE-1", to: "AP-1", role: "supporting" },
      [note, app],
    );
    const linkPanel = panelFor(link, ctx);
    expect(linkPanel.kindLabel).toBe("Retire link");
    expect(linkPanel.onAccept).toContain("The note's front matter no longer declares Customer Portal");
  });

  it("AC-072.13: a role proposal shows the old and the new role on the same link", () => {
    const role = item(
      { type: "DESCRIBES", from: "NOTE-1", to: "AP-1", state: "baseline", confidence: 0.8, proposes: "EDG-old", role: "primary" },
      { id: "EDG-old", type: "DESCRIBES", from: "NOTE-1", to: "AP-1", confidence: 0.8, role: "supporting" },
      [note, app],
    );
    const panel = panelFor(role, ctx);
    expect(panel.kindLabel).toBe("Change role");
    expect(panel.title).toBe("Make Customer Portal a primary entity of Portal overview");
    expect(drawn(panel.change)).toEqual(["EDG-old Portal overview DESCRIBES Customer Portal · changed · role: supporting → primary"]);
    expect(panel.onAccept).toContain("The note's front matter declares Customer Portal under entity_id");
    expect(panel.onReject).toContain("The link stays supporting");

    // The edit form shows the role and offers no control for it.
    const draft = edgeDraftOf(role)!;
    expect(draft.role).toBe("primary");
    render(<EditEdgeForm draft={draft} relations={[]} onChange={() => undefined} />);
    expect(screen.getByLabelText("Role").textContent).toBe("Role: primary");
    expect(screen.queryByRole("combobox", { name: "Role" })).toBeNull();
  });
});
