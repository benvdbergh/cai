import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installCaidBridge, resetCaidBridge } from "../../caid/browser.ts";
import { AGNOSTIC_REPORT, EMPTY_REPORT, FIXTURE } from "./fixture.ts";
import { headlines } from "./types.ts";
import { View } from "./View.tsx";

/** caid's answers for the detail panel: the model and one node read. */
const nodeCall = vi.fn(async (_method: string, path: string): Promise<unknown> => {
  if (path === "/model") return { domains: [{ id: "systems", title: "Systems and applications" }], types: [{ name: "App", label: "Application" }], relations: [], vocabulary: [] };
  return {
    node: { id: "APP-00000060-e5f6", kind: "entity", layer: "core", type: "App", type_label: null, domain: "systems", state: "baseline", title: "Clearing gateway", summary: null, evidence: [] },
    notes: [],
    sources: [],
    edges: [],
  };
});

function strongText(label: string): string {
  const group = screen.getByRole("group", { name: label });
  return group.querySelector("strong")?.textContent ?? "";
}

afterEach(() => {
  cleanup();
  resetCaidBridge();
});

describe("Completeness view", () => {
  it("shows the four headline counts", () => {
    // covers: AC-044.1
    render(<View />);
    const counts = headlines(FIXTURE);
    expect(strongText("Expectations met")).toBe(`${counts.met} of ${counts.scored}`);
    expect(strongText("Nodes failing an expectation")).toBe(String(counts.failingNodes));
    expect(strongText("Expectations below target")).toBe(String(counts.belowTarget));
    expect(strongText("Types with no expectation")).toBe(String(counts.typesWithout.length));
    expect(screen.getByRole("group", { name: "Types with no expectation" }).textContent).toContain("Competitor");
  });

  it("shows satisfied over total and a band on By type", () => {
    // covers: AC-044.2
    render(<View />);
    const ok = screen.getByRole("button", { name: "Epic, Reaches a Theme: 19 of 27, ok" });
    expect(ok.textContent).toContain("19/27");
    expect(ok.classList.contains("cai-band-ok")).toBe(true);
    const warn = screen.getByRole("button", { name: "Epic, Has a Business case: 16 of 27, warn" });
    expect(warn.textContent).toContain("16/27");
    expect(warn.classList.contains("cai-band-warn")).toBe(true);
  });

  it("leaves a cell empty when the type has no nodes", () => {
    // covers: AC-044.3
    render(<View />);
    const empty = screen.getByRole("button", { name: "Initiative, Reaches a Goal: empty" });
    expect(empty.textContent).toContain("Empty");
    expect(empty.classList.contains("cai-band-ok")).toBe(false);
    expect(empty.classList.contains("cai-band-warn")).toBe(false);
    expect(empty.classList.contains("cai-band-fail")).toBe(false);
    expect(empty.parentElement?.querySelector("a")).toBeNull();
  });

  it("puts nodes that reach none in the last grouped row", () => {
    // covers: AC-044.4
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Grouped" }));
    expect(screen.getByText("No Theme reached")).toBeTruthy();
  });

  it("shows the hierarchy parent share on the Matrix diagonal", () => {
    // covers: AC-044.5
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Matrix" }));
    const caption = document.querySelector(".completeness-matrix caption");
    expect(caption?.textContent).toContain("Matrix is the domain health measure");
    expect(caption?.textContent).toContain("share of nodes under a hierarchy parent");
    expect(caption?.textContent).toContain("flat domain counts its roots");
    const diagonal = screen.getByRole("button", { name: "Strategy and governance populated: 84%, ok" });
    expect(diagonal.textContent).toContain("84%");
    expect(diagonal.classList.contains("cai-band-ok")).toBe(true);
    expect(screen.getAllByText("Organization").length).toBeGreaterThan(0);
    expect(screen.queryByText("Organisation")).toBeNull();
  });

  it("shows the cross-domain link share off the diagonal", () => {
    // covers: AC-044.6
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Matrix" }));
    const caption = document.querySelector(".completeness-matrix caption");
    expect(caption?.textContent).toContain("share of row nodes that link to the column domain");
    const cell = screen.getByRole("button", {
      name: "Customers and markets to Systems and applications linked: 4%, fail",
    });
    expect(cell.textContent).toContain("4%");
    expect(cell.classList.contains("cai-band-fail")).toBe(true);
  });

  it("names a failing node on the jump link", async () => {
    // covers: AC-044.7
    const onJump = vi.fn();
    render(<View onJump={onJump} call={nodeCall} />);
    const byType = screen.getByRole("link", {
      name: "Open failing nodes APP-00000060-e5f6, Has a source link",
    });
    expect(byType.getAttribute("href")).toContain("view=graph-explorer");
    expect(byType.getAttribute("href")).toContain("APP-00000060-e5f6");
    fireEvent.click(byType);
    fireEvent.click(await screen.findByRole("button", { name: "Open in Graph explorer" }));
    expect(onJump).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "node", id: "APP-00000060-e5f6" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Close details" }));
    fireEvent.click(screen.getByRole("button", { name: "Matrix" }));
    const matrix = screen.getByRole("link", {
      name: "Open failing nodes SEG-00000002-e5f6, Customers and markets to Systems and applications",
    });
    expect(matrix.getAttribute("href")).toContain("SEG-00000002-e5f6");
    expect(matrix.closest("td")?.querySelector(".cai-band-fail")).toBeTruthy();
  });

  it("marks a broken trace and a complete trace", () => {
    // covers: AC-044.8
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Slice" }));
    expect(screen.getByText("Trace: broken")).toBeTruthy();
    expect(screen.getByText("trace breaks here")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Settlement run" }));
    expect(screen.getByText("Trace: complete")).toBeTruthy();
  });

  it("marks the weakest link and queues the pipeline", () => {
    // covers: AC-044.9
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Slice" }));
    fireEvent.click(screen.getByRole("button", { name: "From a question" }));
    expect(screen.getByText("weakest link")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Run ingest-for-question" }));
    expect(screen.getByRole("status").textContent).toContain("Queued the question-driven pipeline");
  });

  it("shows to build, retirement candidates, and an Unchanged row", () => {
    // covers: AC-044.10
    render(<View connection="offline" />);
    fireEvent.click(screen.getByRole("button", { name: "Gap" }));
    expect(screen.getByRole("heading", { name: "Unchanged" })).toBeTruthy();
    expect(screen.getByText("41 baseline elements stay unchanged.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /To be built/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Retirement candidates/ })).toBeTruthy();
  });

  it("shows model-agnostic facts when no expectations are declared", () => {
    // covers: AC-044.11
    render(<View report={AGNOSTIC_REPORT} />);
    expect(screen.getByRole("status").textContent).toContain("No expectations are declared");
    expect(screen.getByText("Orphan nodes")).toBeTruthy();
  });

  it("shows an empty state when the workspace has no model", () => {
    // covers: AC-044.12
    render(<View report={EMPTY_REPORT} />);
    expect(screen.getByRole("heading", { name: "No model yet" })).toBeTruthy();
    expect(screen.getByText("This workspace has no domains and no types.")).toBeTruthy();
  });

  it("shows an error state with Retry", () => {
    // covers: AC-044.13
    const onRetry = vi.fn();
    render(<View status="error" onRetry={onRetry} />);
    expect(screen.getByRole("heading", { name: "caid is unreachable" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again: caid is unreachable" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("shows a loading state", () => {
    // covers: AC-044.14
    render(<View status="loading" />);
    expect(screen.getByRole("status").textContent).toContain("Loading completeness");
  });

  it("shows a proposed stub", () => {
    // covers: AC-044.15
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Create stubs" }));
    expect(screen.getByRole("status").textContent).toContain("Proposed stub");
  });

  it("jumps to expectations.yaml", () => {
    // covers: AC-044.16
    const onJump = vi.fn();
    render(<View onJump={onJump} />);
    const link = screen.getAllByRole("link", { name: "Open expectations.yaml" })[0];
    expect(link?.getAttribute("href")).toBe("model/expectations.yaml");
    if (link) fireEvent.click(link);
    expect(onJump).toHaveBeenCalledWith({
      kind: "file",
      id: "model/expectations.yaml",
      label: "expectations.yaml",
    });
  });

  it("asks the host to open a jump target and keeps the webview in place", async () => {
    const postMessage = vi.fn();
    installCaidBridge({ postMessage });
    render(<View call={nodeCall} />);
    const node = screen.getByRole("link", { name: "Open failing nodes APP-00000060-e5f6, Has a source link" });
    expect(fireEvent.click(node)).toBe(false);
    fireEvent.click(await screen.findByRole("button", { name: "Open in Graph explorer" }));
    expect(fireEvent.click(screen.getAllByRole("link", { name: "Open expectations.yaml" })[0]!)).toBe(false);
    expect(postMessage.mock.calls.map(([message]) => message)).toEqual([
      { type: "cai-open-view", view: "graph-explorer", filter: "APP-00000060-e5f6" },
      { type: "cai-open-note", path: "model/expectations.yaml" },
    ]);
  });

  it("opens the Graph explorer, not the note, from the first failing node's Open in Graph explorer in VS Code", () => {
    const postMessage = vi.fn();
    installCaidBridge({ postMessage });
    render(<View call={nodeCall} />);
    const link = screen.getAllByRole("link", { name: /^Open in Graph explorer / })[0]!;
    const id = link.getAttribute("aria-label")!.replace("Open in Graph explorer ", "");
    expect(fireEvent.click(link)).toBe(false);
    expect(postMessage).toHaveBeenCalledWith({ type: "cai-open-view", view: "graph-explorer", filter: id });
    expect(screen.queryByRole("complementary", { name: "Node details" })).toBeNull();
  });

  // covers: AC-063.18
  it("AC-063.18 opens a failing node in the shared detail panel, which offers Open in Graph explorer", async () => {
    render(<View call={nodeCall} />);
    fireEvent.click(screen.getByRole("link", { name: "Open failing nodes APP-00000060-e5f6, Has a source link" }));
    expect(await screen.findByRole("heading", { level: 2, name: "Clearing gateway" })).toBeTruthy();
    const panel = screen.getByRole("complementary", { name: "Node details" });
    expect(within(panel).getByText("Application · Systems and applications")).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "Open in Graph explorer" })).toBeTruthy();
    expect(nodeCall.mock.calls.map(([method, path]) => `${method} ${path}`)).toContain("GET /node/APP-00000060-e5f6");
  });

  it("starts on the domain another view asks for", () => {
    const domain = FIXTURE.domains[1]!;
    render(<View domainId={domain.id} />);
    expect(screen.getByText(`Domain: ${domain.title}`)).toBeTruthy();
    cleanup();
    render(<View domainId="not-a-domain" />);
    expect(screen.queryByText(/^Domain: /)).toBeNull();
  });

  it("notes realization candidates for review", () => {
    // covers: AC-044.17
    render(<View connection="offline" />);
    fireEvent.click(screen.getByRole("button", { name: "Gap" }));
    fireEvent.click(screen.getByRole("button", { name: "Propose realization candidates" }));
    expect(screen.getByRole("status").textContent).toContain("Realization candidates are noted for review.");
  });

  it("reads the Gap lens from the gap named query when caid answers", async () => {
    // covers: AC-044.10
    const call = vi.fn(async () => ({
      rows: [
        { id: "APP-00000001-0001", title: "New booking", type: "App", domain: "systems", gap: "to-build" },
        { id: "APP-00000002-0002", title: "Legacy booking", type: "App", domain: "systems", gap: "retirement-candidate" },
        { id: "PLT-00000003-0003", title: "Cloud", type: "Platform", domain: "systems", gap: "unchanged" },
      ],
    }));
    render(<View connection="live" call={call} />);
    fireEvent.click(screen.getByRole("button", { name: "Gap" }));
    expect(await screen.findByText("1 baseline elements stay unchanged.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "To be built (1)" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Retirement candidates (1)" })).toBeTruthy();
    expect(screen.getByText("New booking")).toBeTruthy();
    expect(call).toHaveBeenCalledWith("POST", "/graph/query", { name: "gap", params: {} });
  });
});
