import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { EdgeCard } from "./EdgeCard.tsx";
import { Legend } from "./Legend.tsx";
import { nodeSubtitle, readModelLabels, toNodeView, type ChangeTone, type EdgeView, type NodeView } from "./model.ts";
import { hoverText, nodeAccessibleName } from "./rules.ts";
import { NodeCard } from "./NodeCard.tsx";

afterEach(cleanup);

const APP: NodeView = {
  id: "AP-1",
  title: "Ticketing portal",
  named: true,
  typeLabel: "Application",
  domain: "systems",
  domainTitle: "Systems and applications",
  kind: "entity",
  layer: "core",
  state: "baseline",
  status: "active",
  confidence: 0.9,
};

const EDGE: EdgeView = { id: "E1", relation: "OWNED_BY", term: "assignment", from: "AP-1", to: "TM-1", layer: "core", state: "baseline", status: "active", confidence: 0.5 };

function card(): HTMLElement {
  return document.querySelector(".cai-node-card") as HTMLElement;
}

describe("NodeCard", () => {
  // covers: AC-062.1
  it("AC-062.1 shows the title, the type label and the domain title", () => {
    render(<NodeCard node={APP} />);
    expect(card().textContent).toBe("Ticketing portalApplication · Systems and applications");
  });

  // covers: AC-062.3, AC-062.4
  it("AC-062.3 AC-062.4 shows the domain fallback and the ID when there is no title", () => {
    render(<NodeCard node={{ ...APP, id: "AP-9", title: "AP-9", named: false, domain: null, domainTitle: "No domain" }} />);
    expect(screen.getByText("AP-9").getAttribute("data-id")).toBe("true");
    expect(card().textContent).toContain("No domain");
  });

  // covers: AC-062.6
  it("AC-062.6 draws a target element with a dashed outline and says target in its name", () => {
    render(<NodeCard node={{ ...APP, state: "target" }} size="full" />);
    expect(card().getAttribute("data-target")).toBe("true");
    expect(card().getAttribute("aria-label")).toBe("Ticketing portal, Application, Systems and applications, target");
    expect(card().textContent).toContain("target");
  });

  it("gives each kind its shape", () => {
    render(
      <>
        <NodeCard node={APP} />
        <NodeCard node={{ ...APP, id: "N", kind: "note" }} />
        <NodeCard node={{ ...APP, id: "S", kind: "source" }} />
      </>,
    );
    const shapes = [...document.querySelectorAll(".cai-node-card")].map((el) => el.getAttribute("data-shape"));
    expect(shapes).toEqual(["rounded", "square", "diamond"]);
  });

  // covers: AC-062.7
  it("AC-062.7 takes no color from the node's domain or type", () => {
    const { container } = render(
      <>
        <NodeCard node={APP} />
        <NodeCard node={{ ...APP, id: "B", domain: "org", domainTitle: "Organization", typeLabel: "Team" }} />
      </>,
    );
    const [a, b] = [...container.querySelectorAll<HTMLElement>(".cai-node-card")];
    expect(a!.getAttribute("style")).toBeNull();
    expect(b!.getAttribute("style")).toBeNull();
    expect(a!.className).toBe(b!.className);
    expect(container.querySelector("[data-domain], [data-type]")).toBeNull();
  });

  // covers: AC-062.8
  it("AC-062.8 marks each change tone with a text badge as well as its color", () => {
    const tones: ChangeTone[] = ["added", "changed", "removed", "unchanged"];
    render(
      <>
        {tones.map((tone) => (
          <NodeCard key={tone} node={{ ...APP, id: tone, change: tone }} />
        ))}
      </>,
    );
    const cards = [...document.querySelectorAll(".cai-node-card")];
    expect(cards.map((el) => el.getAttribute("data-change"))).toEqual(tones);
    expect(cards.map((el) => el.querySelector(".cai-graph-badge")?.textContent)).toEqual(tones);
  });

  it("is a named button when the host makes it one", () => {
    render(<NodeCard node={APP} onActivate={() => undefined} label="Open Ticketing portal" />);
    expect(screen.getByRole("button", { name: "Open Ticketing portal" })).toBeTruthy();
  });

  it("shows a host's text badge on the card and in its accessible name", () => {
    render(
      <>
        <NodeCard node={{ ...APP, status: null, change: "unchanged", badge: "chosen" }} />
        <NodeCard node={{ ...APP, id: "F", status: null, badge: "chosen" }} size="full" />
      </>,
    );
    const [compact, full] = [...document.querySelectorAll(".cai-node-card")];
    expect(compact!.getAttribute("aria-label")).toBe("Ticketing portal, Application, Systems and applications, unchanged, chosen");
    expect([...compact!.querySelectorAll(".cai-graph-badge")].map((el) => el.textContent)).toEqual(["unchanged", "chosen"]);
    expect(full!.querySelector(".cai-graph-badge")?.textContent).toBe("chosen");
  });

  it("says if a choice card is the one picked, and says nothing when it is not a choice", () => {
    render(
      <>
        <NodeCard node={APP} onActivate={() => undefined} label="Pick A" pressed />
        <NodeCard node={APP} onActivate={() => undefined} label="Pick B" pressed={false} />
        <NodeCard node={APP} onActivate={() => undefined} label="Open C" />
      </>,
    );
    expect(screen.getByRole("button", { name: "Pick A" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Pick B" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Open C" }).getAttribute("aria-pressed")).toBeNull();
  });
});

describe("EdgeCard", () => {
  it("names the relation, the other end and the marks, and dashes a proposed line", () => {
    const team: NodeView = { ...APP, id: "TM-1", title: "Ferry operations", typeLabel: "Team", domainTitle: "Organization" };
    render(<EdgeCard edge={{ ...EDGE, status: "proposed" }} other={team} direction="out" showConfidence onActivate={() => undefined} />);
    const button = screen.getByRole("button", { name: "OWNED_BY to Ferry operations, Team, Organization, proposed, confidence 0.50" });
    expect(button.querySelector(".cai-edge-card-line")?.getAttribute("data-dashed")).toBe("true");
  });

  it("draws a weak current edge with a solid line and no confidence unless asked", () => {
    render(<EdgeCard edge={{ ...EDGE, confidence: 0.2 }} />);
    expect(document.querySelector(".cai-edge-card-line")?.getAttribute("data-dashed")).toBeNull();
    expect(document.querySelector(".cai-edge-card")?.textContent).not.toContain("0.20");
  });
});

describe("Legend", () => {
  // covers: AC-062.20
  it("AC-062.20 lists only what the drawing uses", () => {
    render(<Legend nodes={[APP, { ...APP, id: "S", kind: "source" }]} edges={[{ ...EDGE, status: "proposed" }]} />);
    const items = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(items).toEqual(["Round: entity", "Diamond: source", "Dashed line: proposed or target edge"]);
  });
});

describe("source cards (FEAT-071)", () => {
  it("shows a source's kind instead of a type and a domain", () => {
    const source: NodeView = { ...APP, id: "SRC-1", title: "Ops dashboard", kind: "source", typeLabel: "Source", domain: null, domainTitle: "No domain", sourceKind: "dashboard" };
    render(<NodeCard node={source} />);
    expect(screen.getByText("Source · dashboard")).toBeTruthy();
    expect(screen.queryByText(/No domain/)).toBeNull();
    expect(nodeSubtitle(APP)).toBe("Application · Systems and applications");
  });
});

describe("source kind on the node read itself (FEAT-071)", () => {
  it("reads the kind from props on GET /node, and names the card by it", () => {
    const view = toNodeView({ id: "SRC-1", kind: "source", layer: "core", type: "Source", title: "Ops dashboard", props: { source_kind: "dashboard" } }, readModelLabels({}));
    expect(nodeSubtitle(view)).toBe("Source · dashboard");
    expect(nodeAccessibleName(view)).toBe("Ops dashboard, Source, dashboard");
    expect(hoverText(view)).toBe("Ops dashboard · Source · dashboard");
  });
});
