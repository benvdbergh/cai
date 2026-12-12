import { CaidUnreachableError, type CaidCall } from "../../caid/browser.ts";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadViewpointBundle } from "./api.ts";
import { SAMPLE_LABEL } from "../../ui/kit/index.tsx";
import { HANDOFF_EVENT } from "./types.ts";
import { View } from "./View.tsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function showList(): Promise<void> {
  render(<View connection="offline" />);
  await screen.findByRole("heading", { name: "Capability heatmap" });
}

describe("Viewpoints view", () => {
  it("lists user and agent viewpoints and hides a default dashboard", async () => {
    // covers: AC-037.1
    await showList();
    expect(screen.getByRole("button", { name: "Capability heatmap" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Applications without a capability\s?agent$/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Payments dependency graph" })).toBeTruthy();
    expect(screen.queryByText("Portfolio dashboard")).toBeNull();
  });

  it("selects the viewpoint another view asks for and falls back when it is not listed", async () => {
    render(<View connection="offline" initialId="payments-dependency-graph" />);
    expect(await screen.findByRole("heading", { name: "Payments dependency graph" })).toBeTruthy();
    cleanup();
    render(<View connection="offline" initialId="not-a-viewpoint" />);
    expect(await screen.findByRole("heading", { name: "Capability heatmap" })).toBeTruthy();
  });

  it("opens a draft in the edit panel", async () => {
    // covers: AC-037.2
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Create new viewpoint" }));
    expect(screen.getByRole("heading", { name: "New viewpoint" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Query" })).toBeTruthy();
    expect(screen.getByRole("article").getAttribute("data-draft")).toBe("true");
  });

  it("updates the heading before save", async () => {
    // covers: AC-037.3
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Thin support" } });
    expect(screen.getByRole("heading", { name: "Thin support" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Diff" })).toBeNull();
  });

  it("shows the YAML diff on save", async () => {
    // covers: AC-037.4
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Thin support" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("region", { name: "Diff" }).textContent).toContain("title:");
  });

  it("keeps the stored title until confirm", async () => {
    // covers: AC-037.5
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Thin support" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Stored title: Capability heatmap")).toBeTruthy();
  });

  it("keeps the file id after confirm", async () => {
    // covers: AC-037.6
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Thin support" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm write" }));
    expect(screen.getByText("model/viewpoints/capability-heatmap.yaml")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Thin support" })).toBeTruthy();
  });

  it("reverts to the confirmed fields", async () => {
    // covers: AC-037.7
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Temp title" } });
    fireEvent.click(screen.getByRole("button", { name: "Revert" }));
    expect(screen.getByRole("heading", { name: "Capability heatmap" })).toBeTruthy();
    expect(screen.getByLabelText("Title")).toHaveProperty("value", "Capability heatmap");
  });

  it("shows the viewpoint file text", async () => {
    // covers: AC-037.8
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Open as YAML" }));
    expect(screen.getByRole("region", { name: "YAML" }).textContent).toContain("id: capability-heatmap");
  });

  it("names the five viewpoint tools in the hand-off", async () => {
    // covers: AC-037.9
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Ask an agent"), { target: { value: "Which teams own no capability?" } });
    fireEvent.click(screen.getByRole("button", { name: "Draft viewpoint" }));
    const status = screen.getByRole("status").textContent ?? "";
    for (const tool of ["list_viewpoints", "get_viewpoint", "save_viewpoint", "delete_viewpoint", "run_viewpoint"]) {
      expect(status).toContain(tool);
    }
  });

  it("calls no model for the hand-off", async () => {
    // covers: AC-037.10
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Ask an agent"), { target: { value: "Which teams own no capability?" } });
    fireEvent.click(screen.getByRole("button", { name: "Draft viewpoint" }));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shows the dry-run diff before the pipeline hand-off", async () => {
    // covers: AC-037.11
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Run question pipeline" }));
    const diff = screen.getByRole("region", { name: "Diff" }).textContent ?? "";
    expect(diff).toContain("ingest-for-question");
    expect(diff).toContain("dry-run: true");
    expect(screen.queryByText(/sent to the IDE agent/i)).toBeNull();
  });

  it("shows each selected layout region", async () => {
    // covers: AC-037.12
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    for (const layout of ["tree", "list", "graph", "matrix", "heatmap"]) {
      fireEvent.click(screen.getByRole("button", { name: `Layout ${layout}` }));
      const label = layout.charAt(0).toUpperCase() + layout.slice(1);
      expect(screen.getByRole("region", { name: label })).toBeTruthy();
    }
  });

  it("shows type, name, and domain label on a diagram element", async () => {
    // covers: AC-037.13
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Payments dependency graph" }));
    expect(screen.getByRole("button", { name: "Payments Gateway, Application, Systems and applications" })).toBeTruthy();
  });

  it("sets no domain color on a diagram element", async () => {
    // covers: AC-037.14
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Payments dependency graph" }));
    const style = screen.getByRole("button", { name: /Payments Gateway/ }).getAttribute("style") ?? "";
    expect(style.toLowerCase()).not.toContain("background");
    expect(style).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it("draws a target element with a dashed outline", async () => {
    // covers: AC-037.15
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Payments dependency graph" }));
    const target = screen.getByRole("button", { name: /Realtime Rails/ });
    expect(target.getAttribute("style") ?? "").toContain("dashed");
    expect(target.classList.contains("vp-target")).toBe(true);
  });

  it("offers a catalog relation and its term", async () => {
    // covers: AC-037.16
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Payments dependency graph" }));
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    fireEvent.click(screen.getByRole("button", { name: /Payments Gateway/ }));
    fireEvent.click(screen.getByRole("button", { name: /Ledger Service/ }));
    expect(screen.getByRole("button", { name: "DEPENDS_ON (serving)" })).toBeTruthy();
  });

  it("offers Propose model change when no relation fits", async () => {
    // covers: AC-037.17
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Payments dependency graph" }));
    fireEvent.click(screen.getByRole("button", { name: "Add Platform" }));
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    fireEvent.click(screen.getByRole("button", { name: /Payments Gateway/ }));
    fireEvent.click(screen.getByRole("button", { name: /New Platform/ }));
    expect(screen.getByRole("button", { name: "Propose model change" })).toBeTruthy();
  });

  it("keeps the pending diff open on apply", async () => {
    // covers: AC-037.18
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Payments dependency graph" }));
    fireEvent.click(screen.getByRole("button", { name: "Add Platform" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply to model" }));
    const diff = screen.getByRole("region", { name: "Diff" }).textContent ?? "";
    expect(diff).toContain("+ Platform");
    expect(screen.getByRole("button", { name: "Confirm write" })).toBeTruthy();
    expect(screen.queryByText(/caid was not called/)).toBeNull();
  });

  it("lists only the moved position in the diagram diff", async () => {
    // covers: AC-037.19
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Payments dependency graph" }));
    const element = screen.getByRole("button", { name: /Payments Gateway/ });
    const before = element.getAttribute("data-y");
    fireEvent.pointerDown(element, { clientX: 0, clientY: 0 });
    fireEvent.pointerMove(screen.getByTestId("diagram-canvas"), { clientX: 30, clientY: 40 });
    expect(screen.getByRole("button", { name: /Payments Gateway/ }).getAttribute("data-y")).not.toBe(before);
    fireEvent.click(screen.getByRole("button", { name: "Save diagram" }));
    const diff = screen.getByRole("region", { name: "Diff" }).textContent ?? "";
    expect(diff).toContain("AP-0017");
    expect(diff).not.toContain("AP-0021");
  });

  it("clears moved positions on auto layout", async () => {
    // covers: AC-037.20
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Payments dependency graph" }));
    const element = screen.getByRole("button", { name: /Payments Gateway/ });
    const before = element.getAttribute("data-y");
    fireEvent.pointerDown(element, { clientX: 0, clientY: 0 });
    fireEvent.pointerMove(screen.getByTestId("diagram-canvas"), { clientX: 0, clientY: 50 });
    fireEvent.click(screen.getByRole("button", { name: "Auto layout" }));
    expect(screen.getByRole("button", { name: /Payments Gateway/ }).getAttribute("data-y")).toBe(before);
  });

  it("shows the fixture viewpoint when caid is down", async () => {
    // covers: AC-037.21
    const down: CaidCall = () => Promise.reject(new CaidUnreachableError("caid is down"));
    render(<View connection="probe" call={down} />);
    expect(await screen.findByRole("heading", { name: "Capability heatmap" })).toBeTruthy();
    expect(screen.getByText(`${SAMPLE_LABEL} caid is not connected, so edits stay on this sample list.`)).toBeTruthy();
  });

  it("keeps dry-run true in the question pipeline hand-off", async () => {
    // covers: AC-037.11
    const seen: unknown[] = [];
    const listen = (event: Event): void => {
      seen.push((event as CustomEvent).detail);
    };
    window.addEventListener(HANDOFF_EVENT, listen);
    try {
      await showList();
      fireEvent.click(screen.getByRole("button", { name: "Run question pipeline" }));
      fireEvent.click(screen.getByRole("button", { name: "Send to IDE agent" }));
    } finally {
      window.removeEventListener(HANDOFF_EVENT, listen);
    }
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ kind: "question-pipeline", automation: "ingest-for-question", "dry-run": true });
  });

  it("keeps an applied diagram edge drawn as a solid line", async () => {
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Payments dependency graph" }));
    const lines = (): Element[] => [...screen.getByTestId("diagram-canvas").querySelectorAll("line")];
    const count = lines().length;
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    fireEvent.click(screen.getByRole("button", { name: /Ledger Service/ }));
    fireEvent.click(screen.getByRole("button", { name: /Fraud Scoring/ }));
    fireEvent.click(screen.getByRole("button", { name: "DEPENDS_ON (serving)" }));
    expect(lines()).toHaveLength(count + 1);
    const dashed = lines().filter((line) => line.getAttribute("stroke-dasharray")).length;
    fireEvent.click(screen.getByRole("button", { name: "Apply to model" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm write" }));
    expect(lines()).toHaveLength(count + 1);
    expect(lines().filter((line) => line.getAttribute("stroke-dasharray"))).toHaveLength(dashed - 1);
  });

  it("draws the edges of graph mode", async () => {
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Layout graph" }));
    expect(screen.getByRole("region", { name: "Graph" }).querySelectorAll("line").length).toBeGreaterThan(0);
  });

  it("scores a property measure from the property value", async () => {
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Layout list" }));
    fireEvent.change(screen.getByLabelText("Measure"), { target: { value: "maturity" } });
    expect(screen.getByText("Refund handling").parentElement?.lastElementChild?.textContent).toBe("4");
    expect(screen.getByText("Onboarding").parentElement?.lastElementChild?.textContent).toBe("2");
  });

  it("ends a drag on a pointer release outside the canvas", async () => {
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Payments dependency graph" }));
    const element = screen.getByRole("button", { name: /Payments Gateway/ });
    fireEvent.pointerDown(element, { clientX: 0, clientY: 0 });
    fireEvent.pointerUp(document.body);
    const before = element.getAttribute("data-y");
    fireEvent.pointerMove(screen.getByTestId("diagram-canvas"), { clientX: 30, clientY: 40 });
    expect(screen.getByRole("button", { name: /Payments Gateway/ }).getAttribute("data-y")).toBe(before);
  });

  it("says that a sample save writes no file", async () => {
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Thin support" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm write" }));
    expect(screen.getByRole("status").textContent).toBe("Saved on the sample list. caid is not connected.");
  });

  it("calls no viewpoint route when offline", async () => {
    // covers: AC-037.22
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    await showList();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("loads live viewpoints, saves with PUT and deletes with DELETE", async () => {
    // covers: AC-037.4, AC-037.27
    const calls: { method: string; path: string; body?: unknown }[] = [];
    const call: CaidCall = async (method, path, body) => {
      calls.push({ method, path, body });
      if (method === "GET" && path === "/model") {
        return {
          domains: [{ id: "systems", title: "Systems", hierarchy_relation: "" }],
          types: [{ name: "App", domain: "systems", label: "Application" }],
          relations: [{ type: "RUNS_ON", from: ["App"], to: ["App"], vocabulary: "serving" }],
        };
      }
      if (method === "GET" && path === "/viewpoints") {
        return { viewpoints: [{ id: "apps", title: "Apps", question: "Which apps exist?", origin: "user", scope: { domains: ["systems"], types: ["App"], relations: ["RUNS_ON"], depth: 1 }, layout: "list", group_by: "none", measure: "count(RUNS_ON)" }] };
      }
      if (method === "POST" && path === "/viewpoints/apps/run") {
        return { nodes: [{ id: "APP-00000001-0001", title: "Booking", type: "App", type_label: "Application", domain: "systems", state: "baseline", layer: "core", status: "active", props: {}, in_scope: true }], edges: [] };
      }
      if (method === "PUT" && path === "/viewpoints/apps") return { viewpoint: {}, created: false };
      if (method === "DELETE" && path === "/viewpoints/apps") return { id: "apps", deleted: true };
      throw new Error(`unexpected ${method} ${path}`);
    };
    render(<View connection="live" call={call} />);
    expect(await screen.findByRole("heading", { name: "Apps" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "All apps" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm write" }));
    expect(await screen.findByText("Saved model/viewpoints/apps.yaml.")).toBeTruthy();
    const put = calls.find((c) => c.method === "PUT");
    expect(put?.body).toMatchObject({ viewpoint: { title: "All apps", scope: { domains: ["systems"], types: ["App"] } } });
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm write" }));
    // The only viewpoint is gone, so the list is empty.
    expect(await screen.findByRole("heading", { name: "No viewpoints yet" })).toBeTruthy();
    expect(calls.some((c) => c.method === "DELETE" && c.path === "/viewpoints/apps")).toBe(true);
  });

  it("shows LoadingState while the load is pending", () => {
    // covers: AC-037.23
    render(<View load={() => new Promise(() => undefined)} />);
    expect(screen.getByText("Loading viewpoints")).toBeTruthy();
  });

  it("shows ErrorState when the load fails", async () => {
    // covers: AC-037.24
    render(<View load={() => Promise.reject(new Error("offline"))} />);
    expect(await screen.findByRole("heading", { name: "Viewpoints did not load" })).toBeTruthy();
    expect(screen.getByText("offline")).toBeTruthy();
  });

  it("shows EmptyState when no user or agent viewpoint remains", async () => {
    // covers: AC-037.25
    render(
      <View
        load={async () => {
          const bundle = await loadViewpointBundle();
          return { ...bundle, viewpoints: bundle.viewpoints.filter((vp) => vp.origin === "default") };
        }}
      />,
    );
    expect(await screen.findByRole("heading", { name: "No viewpoints yet" })).toBeTruthy();
    expect(screen.queryByText("Portfolio dashboard")).toBeNull();
  });

  it("adds a user draft copy", async () => {
    // covers: AC-037.26
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    expect(screen.getByRole("heading", { name: "Capability heatmap (copy)" })).toBeTruthy();
    expect(screen.getByRole("article").getAttribute("data-origin")).toBe("user");
    expect(screen.getByRole("article").getAttribute("data-draft")).toBe("true");
  });

  it("shows the removal diff before the row leaves", async () => {
    // covers: AC-037.27
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("region", { name: "Diff" }).textContent).toContain("model/viewpoints/capability-heatmap.yaml");
    expect(screen.getByRole("button", { name: "Capability heatmap" })).toBeTruthy();
  });

  it("shows a validation error for an empty title", async () => {
    // covers: AC-037.28
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toContain("Title is required.");
  });

  it("opens no diff when save is refused", async () => {
    // covers: AC-037.29
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("region", { name: "Diff" })).toBeNull();
  });

  it("lists a position that names a missing node", async () => {
    // covers: AC-037.30
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Payments dependency graph" }));
    expect(screen.getByText("Position for AP-4040 names a missing node.")).toBeTruthy();
  });

  it("draws no box for a missing node", async () => {
    // covers: AC-037.31
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Payments dependency graph" }));
    expect(document.querySelector('[data-id="AP-4040"]')).toBeNull();
  });

  it("opens directly in create mode when initialId is __new__", async () => {
    render(<View connection="offline" initialId="__new__" />);
    expect(await screen.findByRole("region", { name: "Query" })).toBeTruthy();
    expect(screen.getByRole("article", { name: "New viewpoint" }).getAttribute("data-draft")).toBe("true");
  });
});
