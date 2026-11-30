import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installCaidBridge, resetCaidBridge } from "../../caid/browser.ts";
import { SAMPLE_LABEL } from "../../ui/kit/index.tsx";
import { View } from "./View.tsx";
import { healthFixture } from "./fixture.ts";

afterEach(() => {
  cleanup();
  resetCaidBridge();
});

const CHECKS = [
  "Note coverage",
  "Front matter validity",
  "Expectations",
  "Question readiness",
  "Viewpoint validity",
  "Domain placement",
  "Hierarchy drift",
  "Orphan nodes",
  "Dangling references",
  "Edges missing evidence",
  "Unmapped relations",
  "Low-confidence edges",
  "Cardinality conflicts",
  "Staleness",
  "Source freshness",
  "Source link integrity",
  "Duplicate detection",
  "Working duplicates",
  "Promotion backlog",
  "Inbox age",
  "Projection in sync",
];

describe("Health overview", () => {
  it("lists the 21 checks and omits Engine hygiene", () => {
    // covers: AC-042.1
    render(<View />);
    expect(CHECKS).toHaveLength(21);
    for (const title of CHECKS) {
      expect(screen.getByText(title)).toBeTruthy();
    }
    expect(screen.queryByText(/engine hygiene/i)).toBeNull();
    expect(document.querySelectorAll("[data-check]")).toHaveLength(21);
  });

  it("shows ok, warn, and fail with the band class", () => {
    // covers: AC-042.2
    render(<View />);
    const fail = document.querySelector('[data-check="edges-missing-evidence"]');
    const warn = document.querySelector('[data-check="note-coverage"]');
    const ok = document.querySelector('[data-check="orphan-nodes"]');
    expect(fail?.getAttribute("data-band")).toBe("fail");
    expect(fail?.classList.contains("cai-band-fail")).toBe(true);
    expect(warn?.classList.contains("cai-band-warn")).toBe(true);
    expect(ok?.classList.contains("cai-band-ok")).toBe(true);
    expect(screen.getAllByText("fail").length).toBeGreaterThan(0);
    expect(screen.getAllByText("warn").length).toBeGreaterThan(0);
    expect(screen.getAllByText("ok").length).toBeGreaterThan(0);
  });

  it("offers score by type and score by domain", () => {
    // covers: AC-042.3
    render(<View />);
    expect(screen.getByRole("button", { name: "By type" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "By domain" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "By folder" })).toBeNull();
    expect(screen.getByText("Organization")).toBeTruthy();
    expect(screen.queryByText("Organisation")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "By type" }));
    expect(screen.getByText("Goal")).toBeTruthy();
    expect(screen.queryByText("Organization")).toBeNull();
  });

  it("shows a 30-day trend and the change since the previous day", () => {
    // covers: AC-042.4
    render(<View />);
    expect(screen.getAllByTitle(/Day \d+: score \d+/)).toHaveLength(30);
    expect(screen.getByText("Up 3 since last run")).toBeTruthy();
    expect(healthFixture.trend).toHaveLength(30);
  });

  it("shows 10 top problems", () => {
    // covers: AC-042.5
    render(<View />);
    const list = screen.getByRole("list", { name: "Top problems" });
    expect(list.querySelectorAll("button")).toHaveLength(10);
    expect(list.textContent).toContain("AP-a1b2c3d4-e5f1 points at a missing entity.");
    expect(list.textContent).not.toContain("NOTE-d1e2f3a4-b5c1 fails Tier 1 validation.");
  });

  it("opens a node id or a viewpoint id", () => {
    // covers: AC-042.6
    const onOpen = vi.fn();
    render(<View onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("button", { name: /AP-a1b2c3d4-e5f1 points at a missing entity/ }));
    expect(onOpen).toHaveBeenCalledWith({ kind: "node", id: "AP-a1b2c3d4-e5f1" });
    fireEvent.click(screen.getByRole("button", { name: "Show problems for Viewpoint validity" }));
    fireEvent.click(screen.getByRole("button", { name: "orphan-processes names a missing domain." }));
    expect(onOpen).toHaveBeenCalledWith({ kind: "viewpoint", id: "orphan-processes" });
  });

  it("asks the host to open a node note or the Viewpoints view when the mount passes no handler", () => {
    const postMessage = vi.fn();
    installCaidBridge({ postMessage });
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: /AP-a1b2c3d4-e5f1 points at a missing entity/ }));
    fireEvent.click(screen.getByRole("button", { name: "Show problems for Viewpoint validity" }));
    fireEvent.click(screen.getByRole("button", { name: "orphan-processes names a missing domain." }));
    expect(postMessage.mock.calls.map(([message]) => message)).toEqual([
      { type: "cai-open-note", node: "AP-a1b2c3d4-e5f1" },
      { type: "cai-open-view", view: "viewpoints", filter: "orphan-processes" },
    ]);
  });

  it("asks the host to focus the Problems panel with the check id", () => {
    // covers: AC-042.7
    const postMessage = vi.fn();
    installCaidBridge({ postMessage });
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Show Dangling references in Problems" }));
    expect(postMessage).toHaveBeenCalledWith({ type: "cai-show-problems", check: "dangling-references" });
  });

  it("does not open a Git view", () => {
    // covers: AC-042.7
    const onOpen = vi.fn();
    const onShowInProblems = vi.fn();
    render(<View onOpen={onOpen} onShowInProblems={onShowInProblems} />);
    fireEvent.click(screen.getByRole("button", { name: /AP-a1b2c3d4-e5f1 points at a missing entity/ }));
    fireEvent.click(screen.getByRole("button", { name: "Show Dangling references in Problems" }));
    const target = onOpen.mock.calls[0]?.[0] as { kind: string; id: string };
    expect(["node", "viewpoint"]).toContain(target.kind);
    expect(Object.keys(target).sort()).toEqual(["id", "kind"]);
    expect(JSON.stringify(onOpen.mock.calls)).not.toMatch(/git|vault\/|\.md/i);
    expect(onShowInProblems).toHaveBeenCalledWith("dangling-references");
    expect(document.querySelector("a")).toBeNull();
  });

  it("labels Staleness as not modified", () => {
    // covers: AC-042.8
    render(<View />);
    const row = document.querySelector('[data-check="staleness"]');
    expect(row?.textContent).toContain("Staleness");
    expect(row?.textContent).toContain("not modified");
    expect(row?.textContent).not.toMatch(/\bstale\b/i);
    expect(document.body.textContent).not.toMatch(/\bstale\b/i);
  });

  it("shows the loading state", () => {
    // covers: AC-042.9
    render(<View status="loading" />);
    expect(screen.getByText("Loading health overview")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Health overview" })).toBeNull();
  });

  it("shows the error state", () => {
    // covers: AC-042.9
    render(<View status="error" errorDetail="The health snapshot did not load." />);
    expect(screen.getByText("Health overview unavailable")).toBeTruthy();
    expect(screen.getByText("The health snapshot did not load.")).toBeTruthy();
  });

  it("shows the empty state", () => {
    // covers: AC-042.9
    const { unmount } = render(<View snapshot={null} />);
    expect(screen.getByText("No health snapshot")).toBeTruthy();
    unmount();
    render(<View snapshot={{ ...healthFixture, checks: [] }} />);
    expect(screen.getByText("No health snapshot")).toBeTruthy();
  });

  it("shows the workspace score and the three counts", () => {
    // covers: AC-042.10
    render(<View />);
    expect(screen.getByLabelText("Workspace score").textContent).toContain("85");
    expect(screen.getByLabelText("Workspace score").textContent).toContain("/100");
    expect(screen.getByLabelText("Core nodes").textContent).toBe("576");
    expect(screen.getByLabelText("Confirmed edges").textContent).toBe("1,204");
    expect(screen.getByLabelText("Working items").textContent).toBe("41");
  });

  it("labels the fixture as a sample and shows no live time", () => {
    // covers: AC-042.10
    render(<View />);
    expect(screen.getByText(new RegExp(SAMPLE_LABEL))).toBeTruthy();
    expect(screen.queryByText(/4 minutes ago/)).toBeNull();
  });

  it("does not label a given snapshot as a sample", () => {
    render(<View snapshot={healthFixture} />);
    expect(screen.queryByText(new RegExp(SAMPLE_LABEL))).toBeNull();
    expect(screen.getByText(/4 minutes ago/)).toBeTruthy();
  });

  it("lists the problems for one check", () => {
    // covers: AC-042.11
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Show problems for Edges missing evidence" }));
    const list = screen.getByRole("list", { name: "Problems for Edges missing evidence" });
    expect(list.querySelectorAll("button")).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Hide problems for Edges missing evidence" })).toBeTruthy();
  });
});
