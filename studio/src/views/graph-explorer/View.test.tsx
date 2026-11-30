/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installCaidBridge, resetCaidBridge } from "../../caid/browser.ts";
import { caidUnreachableContent } from "../../ui/states.tsx";
import {
  CHANNELS_ID,
  GATEWAY_ID,
  GOAL_ID,
  LEDGER_ID,
  nodeById,
  nodeLabel,
  PAYMENTS_ID,
  FIXTURE,
} from "./fixture.ts";
import { EMPTY_TITLE, GRAPH_TITLE, LOADING_LABEL, NO_PATH, NOT_VIEWPOINT, View } from "./View.tsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetCaidBridge();
});

function neighborhood(): HTMLElement {
  return screen.getByRole("region", { name: "Neighborhood" });
}

function pathRegion(): HTMLElement {
  return screen.getByRole("region", { name: "Path" });
}

function clickExact(name: string): void {
  // A string name matches the whole accessible name.
  fireEvent.click(screen.getByRole("button", { name }));
}

describe("Graph explorer", () => {
  // covers: AC-045.1
  it("shows one neighborhood and says it is not a saved viewpoint", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    render(<View />);
    expect(screen.getByRole("heading", { name: GRAPH_TITLE })).toBeTruthy();
    expect(screen.getByText(NOT_VIEWPOINT)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Selected node" }).textContent).toContain("Ledger Service");
    expect(within(neighborhood()).getByText("USES")).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  // covers: AC-045.2
  it("filters the neighborhood by type, domain, layer, relation, confidence, and date", () => {
    render(<View />);
    const list = neighborhood();
    expect(within(list).getByText("Ledger DB")).toBeTruthy();
    expect(within(list).queryByText("Ledger archive")).toBeNull();
    expect(within(list).queryByText("Ledger team prefers gRPC")).toBeNull();

    clickExact("Data store");
    expect(within(neighborhood()).getByText("Ledger DB")).toBeTruthy();
    expect(within(neighborhood()).queryByText("Digital Channels")).toBeNull();
    clickExact("All types");

    clickExact("Organization");
    expect(within(neighborhood()).getByText("Digital Channels")).toBeTruthy();
    expect(within(neighborhood()).queryByText("Ledger DB")).toBeNull();
    clickExact("All domains");

    clickExact("from 0.7");
    expect(within(neighborhood()).queryByText("Settlement capability")).toBeNull();
    expect(within(neighborhood()).getByText("Ledger DB")).toBeTruthy();
    clickExact("from 0.4");
    expect(within(neighborhood()).getByText("Settlement capability")).toBeTruthy();

    clickExact("core + working");
    expect(within(neighborhood()).getByText("Ledger team prefers gRPC")).toBeTruthy();
    clickExact("USES");
    expect(within(neighborhood()).getByText("Ledger DB")).toBeTruthy();
    expect(within(neighborhood()).queryByText("Digital Channels")).toBeNull();
    expect(within(neighborhood()).queryByText("Ledger team prefers gRPC")).toBeNull();
    clickExact("All relations");

    clickExact("as of 2026-06-30");
    expect(within(neighborhood()).getByText("Ledger archive")).toBeTruthy();
    expect(within(neighborhood()).queryByText("Ledger DB")).toBeNull();
  });

  // covers: AC-045.3
  it("lists notes and sources for the selected node", () => {
    render(<View />);
    const notes = screen.getByRole("region", { name: "Notes" });
    expect(notes.textContent).toContain("vault/systems/ledger-service.md");
    expect(notes.textContent).toContain("primary");
    const sources = screen.getByRole("region", { name: "Sources" });
    expect(sources.textContent).toContain("confluence/PAY/architecture-v4");
    expect(sources.textContent).toContain("linked");
    expect(sources.textContent).toContain("jira/PAY-2144");
    expect(sources.textContent).toContain("pulled");
  });

  // covers: AC-045.4
  it("reports the core ID when the user copies it", () => {
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Copy node ID" }));
    expect(screen.getByRole("status").textContent).toContain(`Copied ${LEDGER_ID}`);
  });

  // covers: AC-045.5
  it("lists the edges on a path between two nodes", () => {
    render(<View />);
    const payments = nodeById(FIXTURE, PAYMENTS_ID);
    if (!payments) throw new Error("missing payments");
    clickExact(nodeLabel(payments));
    const path = pathRegion();
    expect(path.textContent).toContain(`${LEDGER_ID} OWNED_BY ${CHANNELS_ID}`);
    expect(path.textContent).toContain(`${CHANNELS_ID} REPORTS_INTO ${PAYMENTS_ID}`);
  });

  // covers: AC-045.6
  it("says that no path matches when the filters block it", () => {
    render(<View />);
    const goal = nodeById(FIXTURE, GOAL_ID);
    if (!goal) throw new Error("missing goal");
    clickExact(nodeLabel(goal));
    expect(pathRegion().textContent).toContain(`${GATEWAY_ID} SUPPORTS ${GOAL_ID}`);
    clickExact("from 0.7");
    expect(pathRegion().textContent).toContain(NO_PATH);
    expect(pathRegion().textContent).not.toContain("SUPPORTS");
  });

  // covers: AC-045.7
  it("shows a core ID with a prefix, eight hex digits, and four hex digits", () => {
    render(<View />);
    const selected = screen.getByRole("heading", { name: "Selected node" });
    expect(selected.textContent).toMatch(/\b[A-Z]{3}-[0-9a-f]{8}-[0-9a-f]{4}\b/);
    expect(selected.textContent).toContain(LEDGER_ID);
  });

  // covers: AC-045.8
  it("shows an empty state when no edge matches", () => {
    render(<View />);
    clickExact("REALIZED_BY");
    clickExact("from 0.7");
    expect(screen.getByText(EMPTY_TITLE)).toBeTruthy();
    expect(within(neighborhood()).queryByText("Settlement capability")).toBeNull();
    expect(screen.getByRole("heading", { name: GRAPH_TITLE })).toBeTruthy();
    expect(screen.getByRole("button", { name: "from 0.7", exact: true })).toBeTruthy();
  });

  // covers: AC-045.9
  it("shows a loading state while the neighborhood waits", () => {
    render(<View status="loading" />);
    expect(screen.getByText(LOADING_LABEL)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: GRAPH_TITLE })).toBeNull();
  });

  // covers: AC-045.10
  it("offers a retry when the neighborhood load fails", () => {
    const onRetry = vi.fn();
    const copy = caidUnreachableContent();
    render(<View status="error" onRetry={onRetry} />);
    expect(screen.getByRole("heading", { name: copy.title })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: `Try again: ${copy.title}` }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  // covers: AC-045.11
  it("shows the note path when the user opens the note", () => {
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Open note" }));
    expect(screen.getByRole("status").textContent).toContain("Open note vault/systems/ledger-service.md.");
  });

  it("asks the host to open the note", () => {
    const postMessage = vi.fn();
    installCaidBridge({ postMessage });
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Open note" }));
    expect(postMessage).toHaveBeenCalledWith({ type: "cai-open-note", path: "vault/systems/ledger-service.md" });
  });
});
