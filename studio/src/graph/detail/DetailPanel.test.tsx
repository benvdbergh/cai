import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CaidError, installCaidBridge, resetCaidBridge, type CaidCall } from "../../caid/browser.ts";
import { formatConfidence } from "../EdgeCard.tsx";
import { readModelLabels } from "../model.ts";
import { fromNodeRead, noteToOpen } from "./data.ts";
import {
  COPY_ID_LABEL,
  DetailPanel,
  EVIDENCE_NOT_AVAILABLE,
  NO_ID_YET,
  NO_NOTE,
  NO_SOURCE,
  NOT_IN_GRAPH,
  OPEN_IN_EXPLORER_LABEL,
  OPEN_NOTE_LABEL,
  PICK_NOTE,
  PROPOSED_PANEL_LABEL,
  UNMAPPED,
} from "./DetailPanel.tsx";
import { NodeDetailPanel } from "./NodeDetailPanel.tsx";

/** jsdom has no layout: the panel's neighborhood snippet (React Flow) needs these to mount. */
class NoResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
class IdentityMatrix {
  m22 = 1;
  constructor(_transform?: string) {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoResizeObserver);
  vi.stubGlobal("DOMMatrixReadOnly", IdentityMatrix);
});
afterEach(() => {
  cleanup();
  resetCaidBridge();
  vi.unstubAllGlobals();
});

const MODEL = {
  domains: [
    { id: "systems", title: "Systems and applications" },
    { id: "org", title: "Organization" },
  ],
  types: [
    { name: "App", label: "Application" },
    { name: "Team", label: "Team" },
    { name: "Platform", label: "Platform" },
  ],
  relations: [
    { type: "OWNED_BY", vocabulary: "assignment" },
    { type: "RUNS_ON", vocabulary: "serving" },
    { type: "TALKS_TO" },
  ],
  vocabulary: [
    { term: "assignment", reads_as: "is responsible for" },
    { term: "serving", reads_as: "provides functionality to" },
  ],
};

const ref = (id: string, title: string, type: string, domain: string, extra: Record<string, unknown> = {}) => ({
  id,
  kind: "entity",
  layer: "core",
  type,
  type_label: null,
  title,
  domain,
  state: "baseline",
  ...extra,
});

const NODES: Record<string, unknown> = {
  "AP-1": {
    node: { id: "AP-1", kind: "entity", layer: "core", type: "App", type_label: "Application", domain: "systems", state: "target", title: "Ticketing portal", summary: "Sells ferry tickets online.", confidence: 0.8, status: "deprecated", evidence: ["vault/a.md", "vault/b.md"] },
    notes: [
      { id: "NOTE-2", title: "Ops notes", path: "vault/systems/ops.md", role: null },
      { id: "NOTE-1", title: "Ticketing portal", path: "vault/systems/ticketing.md", role: "primary" },
    ],
    sources: [{ id: "SRC-1", title: "Wiki", source_kind: "confluence_page", locator: "https://wiki.example/p/1", direction: "linked" }],
    edges: [
      { id: "E-1", type: "OWNED_BY", direction: "out", layer: "core", state: "baseline", confidence: 0.9, flagged: false, status: "active", evidence: ["vault/systems/ticketing.md"], valid_from: "2026-03-01T10:00:00.000Z", node: ref("TM-1", "Ferry operations", "Team", "org") },
      { id: "E-2", type: "RUNS_ON", direction: "out", layer: "core", state: "baseline", confidence: 0.4, flagged: true, status: "proposed", evidence: [], valid_from: null, node: ref("PL-1", "Cloud", "Platform", "systems", { type_label: "Cloud platform" }) },
      { id: "E-3", type: "TALKS_TO", direction: "in", layer: "core", state: "baseline", confidence: 0.7, flagged: false, status: "active", node: ref("XX-1", "Legacy box", "Gadget", "systems") },
    ],
  },
  "TM-1": {
    node: { id: "TM-1", kind: "entity", layer: "core", type: "Team", type_label: null, domain: "org", state: "baseline", title: "Ferry operations", summary: null, confidence: 1, status: "active", evidence: [] },
    notes: [],
    sources: [],
    edges: [{ id: "E-1", type: "OWNED_BY", direction: "in", layer: "core", state: "baseline", confidence: 0.9, flagged: false, status: "active", evidence: [], valid_from: null, node: ref("AP-1", "Ticketing portal", "App", "systems") }],
  },
};

function caid(nodes: Record<string, unknown> = NODES): CaidCall & ReturnType<typeof vi.fn> {
  return vi.fn(async (_method: string, path: string) => {
    if (path === "/model") return MODEL;
    const id = decodeURIComponent(path.replace(/^\/node\//, "").split("?")[0]!);
    const body = nodes[id];
    if (!body) throw new CaidError(404, `There is no node ${id}.`);
    return body;
  }) as CaidCall & ReturnType<typeof vi.fn>;
}

async function open(id = "AP-1", props: Partial<Parameters<typeof NodeDetailPanel>[0]> = {}) {
  const call = props.call ?? caid();
  render(<NodeDetailPanel nodeId={id} call={call} onClose={() => undefined} {...props} />);
  await screen.findByRole("heading", { level: 2 });
  // Let the panel's mount effects and the snippet's layout settle before the test clicks.
  await act(async () => undefined);
  return call;
}

function panel(): HTMLElement {
  return screen.getByRole("complementary");
}

function edgeRow(title: string): HTMLElement {
  return within(panel()).getAllByRole("button").find((b) => b.classList.contains("cai-edge-card") && b.textContent?.includes(title))!;
}

describe("Shared detail panel", () => {
  // covers: AC-063.1
  it("AC-063.1 shows the title, type label, domain, summary, edges, notes and sources", async () => {
    await open();
    const text = panel().textContent ?? "";
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Ticketing portal");
    expect(text).toContain("Application · Systems and applications");
    expect(text).toContain("Sells ferry tickets online.");
    expect(within(panel()).getByText("Outgoing · OWNED_BY")).toBeTruthy();
    expect(within(panel()).getByText("Incoming · TALKS_TO")).toBeTruthy();
    expect(text).toContain("vault/systems/ticketing.md");
    expect(text).toContain("https://wiki.example/p/1");
    expect(within(panel()).getByText("Evidence").nextElementSibling?.textContent).toBe("2 items");
  });

  // covers: AC-063.2
  it("AC-063.2 says target and the deprecated status in text", async () => {
    await open();
    const marks = [...panel().querySelectorAll(".cai-detail-title .cai-graph-badge")].map((el) => el.textContent);
    expect(marks).toEqual(["target", "deprecated"]);
  });

  // covers: AC-063.3, AC-063.4
  it("AC-063.3 AC-063.4 moves to the linked node, tells the host, and Back returns", async () => {
    const onNavigate = vi.fn();
    await open("AP-1", { onNavigate });

    fireEvent.click(edgeRow("Ferry operations"));

    expect(await screen.findByRole("heading", { level: 2, name: "Ferry operations" })).toBeTruthy();
    expect(onNavigate).toHaveBeenLastCalledWith("TM-1");
    fireEvent.click(within(panel()).getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("heading", { level: 2, name: "Ticketing portal" })).toBeTruthy();
    expect(onNavigate).toHaveBeenLastCalledWith("AP-1");
    expect(within(panel()).queryByRole("button", { name: "Back" })).toBeNull();
  });

  // covers: AC-063.5, AC-063.14
  it("AC-063.5 AC-063.14 shows an edge's relation, its reading, both ends, state, confidence, evidence and valid-from", async () => {
    await open();

    fireEvent.click(within(panel()).getByRole("button", { name: "Details of OWNED_BY to Ferry operations" }));

    const edge = screen.getByRole("complementary", { name: "Edge details" });
    expect(within(edge).getByRole("heading", { level: 2 }).textContent).toBe("OWNED_BY");
    expect(edge.textContent).toContain("Ticketing portal is responsible for Ferry operations");
    expect(within(edge).getByRole("button", { name: "Open Ticketing portal" })).toBeTruthy();
    expect(within(edge).getByRole("button", { name: "Open Ferry operations" })).toBeTruthy();
    expect(within(edge).getByText("State").nextElementSibling?.textContent).toBe("baseline");
    expect(within(edge).getByText("Confidence").nextElementSibling?.textContent).toBe("0.90");
    expect(within(edge).getByText("Valid from").nextElementSibling?.textContent).toBe("2026-03-01");
    expect(edge.textContent).toContain("vault/systems/ticketing.md");
    fireEvent.click(within(edge).getByRole("button", { name: "Back to Ticketing portal" }));
    expect(screen.getByRole("complementary", { name: "Node details" })).toBeTruthy();
  });

  // covers: AC-063.6
  it("AC-063.6 names an unmapped relation and says so", async () => {
    await open();
    fireEvent.click(within(panel()).getByRole("button", { name: "Details of TALKS_TO from Legacy box" }));
    const edge = screen.getByRole("complementary", { name: "Edge details" });
    expect(within(edge).getByRole("heading", { level: 2 }).textContent).toBe("TALKS_TO");
    expect(edge.textContent).toContain(UNMAPPED);
  });

  // covers: AC-063.14
  it("AC-063.14 says the evidence is not available when caid sends none", async () => {
    await open();
    fireEvent.click(within(panel()).getByRole("button", { name: "Details of TALKS_TO from Legacy box" }));
    expect(screen.getByText(EVIDENCE_NOT_AVAILABLE)).toBeTruthy();
  });

  // covers: AC-063.7
  it("AC-063.7 opens the explorer's local view of the node from another view", async () => {
    const postMessage = vi.fn();
    installCaidBridge({ postMessage });
    await open();
    fireEvent.click(within(panel()).getByRole("button", { name: "Open in Graph explorer" }));
    expect(postMessage).toHaveBeenCalledWith({ type: "cai-open-view", view: "graph-explorer", filter: "AP-1" });
  });

  // covers: AC-063.9
  it("AC-063.9 opens the primary note, and asks which note when there is no primary", async () => {
    const postMessage = vi.fn();
    installCaidBridge({ postMessage });
    const noPrimary = structuredClone(NODES) as Record<string, { notes: { role: string | null }[] }>;
    for (const note of noPrimary["AP-1"]!.notes) note.role = null;

    await open();
    fireEvent.click(within(panel()).getByRole("button", { name: "Open note" }));
    expect(postMessage).toHaveBeenLastCalledWith({ type: "cai-open-note", path: "vault/systems/ticketing.md" });
    cleanup();

    await open("AP-1", { call: caid(noPrimary) });
    fireEvent.click(within(panel()).getByRole("button", { name: "Open note" }));
    const pick = screen.getByRole("region", { name: PICK_NOTE });
    fireEvent.click(within(pick).getByRole("button", { name: "vault/systems/ops.md" }));
    expect(postMessage).toHaveBeenLastCalledWith({ type: "cai-open-note", path: "vault/systems/ops.md" });
  });

  // covers: AC-063.10
  it("AC-063.10 says when the node has no note and no source", async () => {
    await open("TM-1");
    expect(within(panel()).getByText(NO_NOTE)).toBeTruthy();
    expect(within(panel()).getByText(NO_SOURCE)).toBeTruthy();
    expect((within(panel()).getByRole("button", { name: "Open note" }) as HTMLButtonElement).disabled).toBe(true);
  });

  // covers: AC-063.11
  it("AC-063.11 copies the ID and reports it", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    await open();
    await act(async () => {
      fireEvent.click(within(panel()).getByRole("button", { name: "Copy ID" }));
    });
    expect(writeText).toHaveBeenCalledWith("AP-1");
    expect(screen.getByTestId("panel-report").textContent).toBe("Copied AP-1.");
  });

  it("shows a node's ID only when the node has no title (02 · node IDs)", async () => {
    await open();
    expect(panel().querySelector(".cai-detail-head .cai-id")).toBeNull();
    cleanup();
    const untitled = { ...(NODES["TM-1"] as Record<string, unknown>), node: { ...(NODES["TM-1"] as { node: object }).node, id: "TM-9", title: "" } };
    await open("TM-9", { call: caid({ "TM-9": untitled }) });
    expect(screen.getByRole("heading", { level: 2 }).querySelector(".cai-id")?.textContent).toBe("TM-9");
  });

  // covers: AC-063.12
  it("AC-063.12 shows the ID of a node caid does not find and says it is not in the graph", async () => {
    render(<NodeDetailPanel nodeId="AP-404" call={caid()} onClose={() => undefined} />);
    expect(await screen.findByText(NOT_IN_GRAPH)).toBeTruthy();
    expect(panel().textContent).toContain("AP-404");
  });

  // covers: AC-063.13
  it("AC-063.13 names the other end by caid's type label, else the model's label, else the type name", async () => {
    await open();
    expect(edgeRow("Cloud").textContent).toContain("Cloud platform · Systems and applications");
    expect(edgeRow("Ferry operations").textContent).toContain("Team · Organization");
    expect(edgeRow("Legacy box").textContent).toContain("Gadget · Systems and applications");
  });

  // covers: AC-063.16
  it("AC-063.16 makes every edge row, linked node and action a named button", async () => {
    await open();
    const buttons = within(panel()).getAllByRole("button");
    for (const button of buttons) expect(button.getAttribute("aria-label") ?? button.textContent).not.toBe("");
    expect(within(panel()).getByRole("button", { name: /^OWNED_BY to Ferry operations, Team, Organization/ })).toBeTruthy();
    expect(within(panel()).getByRole("button", { name: /^RUNS_ON to Cloud, Cloud platform, Systems and applications, proposed/ })).toBeTruthy();
    expect(within(panel()).getByRole("button", { name: "Close details" })).toBeTruthy();
  });

  // covers: AC-063.17
  it("AC-063.17 shows a loading state, then an error state with a retry that loads again", async () => {
    let fail = true;
    const call = vi.fn(async (_method: string, path: string) => {
      if (fail) throw new CaidError(500, "caid broke.");
      return path === "/model" ? MODEL : NODES["AP-1"];
    });
    render(<NodeDetailPanel nodeId="AP-1" call={call} onClose={() => undefined} />);
    expect(screen.getByRole("status").textContent).toContain("Loading the node.");
    expect(await screen.findByText("caid broke.")).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: /^Try again/ }));
    expect(await screen.findByRole("heading", { level: 2, name: "Ticketing portal" })).toBeTruthy();
  });

  // covers: AC-063.19
  it("AC-063.19 tells a host that draws the graph which edge row the user hovers or focuses", async () => {
    const onEdgeHover = vi.fn();
    await open("AP-1", { onEdgeHover });
    fireEvent.mouseEnter(edgeRow("Ferry operations"));
    expect(onEdgeHover).toHaveBeenLastCalledWith(expect.objectContaining({ id: "E-1", other: expect.objectContaining({ id: "TM-1" }) }));
    fireEvent.mouseLeave(edgeRow("Ferry operations"));
    expect(onEdgeHover).toHaveBeenLastCalledWith(null);
  });

  it("closes with Escape, and leaves an edge's details first", async () => {
    const onClose = vi.fn();
    await open("AP-1", { onClose });
    fireEvent.click(within(panel()).getByRole("button", { name: "Details of OWNED_BY to Ferry operations" }));
    fireEvent.keyDown(screen.getByRole("complementary", { name: "Edge details" }), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("complementary", { name: "Node details" }), { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  // covers: AC-064.8
  it("AC-064.8 shows a proposed node with no ID with its values and no action that needs an ID", () => {
    const onClose = vi.fn();
    const node = { ...fromNodeRead(NODES["AP-1"], readModelLabels(MODEL))!.node, id: "new", title: "Refund step", change: "added" as const };
    const actions = [{ id: "explorer", label: OPEN_IN_EXPLORER_LABEL, run: () => undefined }];
    render(<DetailPanel state={{ status: "proposed", node, values: [{ label: "ID", value: "assigned on accept" }] }} actions={actions} onClose={onClose} />);
    const aside = screen.getByRole("complementary", { name: PROPOSED_PANEL_LABEL });
    expect(within(aside).getByText(NO_ID_YET)).toBeTruthy();
    expect(document.activeElement).toBe(within(aside).getByRole("heading", { level: 2, name: "Refund step" }));
    expect(within(aside).getByText("assigned on accept")).toBeTruthy();
    expect(within(aside).getByText("added")).toBeTruthy();
    for (const name of [COPY_ID_LABEL, OPEN_NOTE_LABEL, OPEN_IN_EXPLORER_LABEL]) expect(within(aside).queryByRole("button", { name })).toBeNull();
    fireEvent.keyDown(aside, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("node read adapter", () => {
  it("maps GET /node/{id} with the model's labels, primary note first", () => {
    const detail = fromNodeRead(NODES["AP-1"], readModelLabels(MODEL))!;
    expect(detail.node).toMatchObject({ title: "Ticketing portal", typeLabel: "Application", domainTitle: "Systems and applications", state: "target" });
    expect(detail.notes.map((note) => note.id)).toEqual(["NOTE-1", "NOTE-2"]);
    expect(detail.edges.find((edge) => edge.id === "E-1")).toMatchObject({ from: "AP-1", to: "TM-1", term: "assignment", evidence: ["vault/systems/ticketing.md"] });
    expect(detail.edges.find((edge) => edge.id === "E-3")).toMatchObject({ from: "XX-1", to: "AP-1", term: null, evidence: null });
    expect(fromNodeRead({}, readModelLabels(MODEL))).toBeNull();
  });

  it("opens the only note without asking, and has nothing to open without a path", () => {
    expect(noteToOpen([{ id: "N", title: "N", path: "vault/n.md", primary: false }])).toMatchObject({ id: "N" });
    expect(noteToOpen([{ id: "N", title: "N", path: null, primary: true }])).toBeNull();
  });
});

describe("current links (FEAT-074)", () => {
  const moved = (validTo: string | null) => ({
    node: { id: "AP-5", kind: "entity", layer: "core", type: "App", type_label: "Application", domain: "systems", state: "baseline", title: "Booking app", summary: null, confidence: null, status: "active", evidence: [] },
    notes: [],
    sources: [],
    edges: [
      {
        id: "E-new",
        type: "RUNS_ON",
        direction: "out",
        layer: "core",
        state: "baseline",
        confidence: 0.7,
        flagged: false,
        status: null,
        role: null,
        evidence: [],
        valid_from: "2026-11-01T00:00:00.000Z",
        valid_to: validTo,
        replaces: "E-old",
        superseded_by: null,
        node: ref("PL-1", "Cloud", "Platform", "systems"),
      },
    ],
    totals: { notes: 0, sources: 0, edges: 1 },
  });

  // covers: AC-074.7
  it("AC-074.7 asks caid for current links, lists only those, and shows the replaced edge's ID without a link", async () => {
    const call = caid({ "AP-5": moved(null) });
    await open("AP-5", { call });
    const reads = call.mock.calls.map((args: unknown[]) => String(args[1])).filter((path: string) => path.startsWith("/node/AP-5"));
    expect(reads.length).toBeGreaterThan(0);
    for (const path of reads) expect(path).not.toContain("include_history");
    expect(within(panel()).getByRole("heading", { level: 3, name: "Edges and linked nodes · 1" })).toBeTruthy();

    fireEvent.click(within(panel()).getByRole("button", { name: "Details of RUNS_ON to Cloud" }));
    const edge = screen.getByRole("complementary", { name: "Edge details" });
    const replaced = within(edge).getByText("Replaces").nextElementSibling as HTMLElement;
    expect(replaced.textContent).toBe("E-old");
    expect(within(replaced).queryByRole("button")).toBeNull();
    expect(within(edge).queryByText("Valid to")).toBeNull();
  });

  it("maps valid_to, and an edge's details say when a closed edge stopped holding", () => {
    const detail = fromNodeRead(moved("2026-12-01T00:00:00.000Z"), readModelLabels(MODEL))!;
    expect(detail.edges[0]).toMatchObject({ id: "E-new", validTo: "2026-12-01T00:00:00.000Z" });
    render(<DetailPanel state={{ status: "ready", detail }} onClose={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Details of RUNS_ON to Cloud" }));
    expect(within(screen.getByRole("complementary", { name: "Edge details" })).getByText("Valid to").nextElementSibling?.textContent).toBe("2026-12-01");
  });
});

describe("unrated confidence (FEAT-070)", () => {
  it("AC-070.22 shows an unrated core edge or entity as Not rated", () => {
    // covers: AC-070.22
    expect(formatConfidence(null)).toBe("Not rated");
    expect(formatConfidence(undefined)).toBe("Not rated");
    expect(formatConfidence(0.8)).toBe("0.80");
  });
});
