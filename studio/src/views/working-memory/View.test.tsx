import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CaidUnreachableError } from "../../caid/browser.ts";
import type { CaidCall } from "./caid.ts";
import { UNUSED_PREFERENCE } from "./fixture.ts";
import { View } from "./View.tsx";

afterEach(() => cleanup());

const TOP_ITEM = "Settlement batch fails when FX rates are stale";

function row(title: string): HTMLTableRowElement {
  const cell = screen.getByText(title);
  const found = cell.closest("tr");
  if (!found) throw new Error(`No row for ${title}`);
  return found;
}

function workspaceCall(handler: CaidCall, list: unknown = { items: [], edges: [], promotion_level: "propose" }): CaidCall {
  return async (method, path, body) => {
    if (method === "GET" && path === "/working") return list;
    return handler(method, path, body);
  };
}

describe("Working memory view", () => {
  it("shows ranked fixture rows when caid is down", () => {
    // covers: AC-040.1
    render(<View connection="offline" />);
    expect(screen.getByRole("banner").textContent).toContain("propose");
    expect(screen.getByText("caid is down. The rows are fixture data.")).toBeTruthy();
    const cells = row(TOP_ITEM).querySelectorAll("td");
    expect(cells[0]?.textContent).toBe("1");
    expect(cells[3]?.textContent).toContain("0.92");
    expect(cells[4]?.textContent).toBe("9");
    expect(cells[5]?.textContent).toBe("2026-11-23");
    expect(cells[6]?.textContent).toBe("3");
    const unused = row(UNUSED_PREFERENCE).querySelectorAll("td");
    expect(unused[0]?.textContent).toBe("7");
  });

  it("shows the fixture when the probe cannot reach caid", async () => {
    // covers: AC-040.1
    const call: CaidCall = () => Promise.reject(new CaidUnreachableError("caid is down"));
    render(<View connection="probe" call={call} />);
    expect(await screen.findByText(TOP_ITEM)).toBeTruthy();
    expect(screen.getByText("caid is down. The rows are fixture data.")).toBeTruthy();
  });

  it("shows each autonomy level in the header", () => {
    // covers: AC-040.2
    for (const level of ["auto", "notify", "propose", "blocked"] as const) {
      const view = render(<View connection="offline" promoteLevel={level} />);
      expect(view.getByRole("banner").textContent).toContain(level);
      view.unmount();
    }
  });

  it("does not show Off, Propose, or Auto as the level", () => {
    // covers: AC-040.3
    render(<View connection="offline" />);
    const header = screen.getByRole("banner").textContent ?? "";
    expect(header).not.toMatch(/\bOff\b/);
    expect(header).not.toMatch(/\bPropose\b/);
    expect(header).not.toMatch(/\bAuto\b/);
  });

  it("keeps an unused preference and has no Delete control", () => {
    // covers: AC-040.4
    render(<View connection="offline" />);
    const unused = row(UNUSED_PREFERENCE);
    expect(unused.textContent).toContain("preference");
    expect(unused.querySelectorAll("td")[4]?.textContent).toBe("0");
    expect(screen.queryByRole("button", { name: /delete/i })).toBeNull();
  });

  it("shows working edges and a core ID", () => {
    // covers: AC-040.5
    render(<View connection="offline" />);
    expect(screen.getByRole("columnheader", { name: "Relation (free text)" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "fails when" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: /APP-a1b2c3d4-e5f6/ })).toBeTruthy();
  });

  it("adds a fixture item and keeps the unused preference", () => {
    // covers: AC-040.6
    render(<View connection="offline" />);
    fireEvent.change(screen.getByLabelText("New working item"), { target: { value: "Vendor X renews in Q2" } });
    fireEvent.click(screen.getByRole("button", { name: "Add item" }));
    expect(screen.getByText("Vendor X renews in Q2")).toBeTruthy();
    expect(screen.getByText(UNUSED_PREFERENCE)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /delete/i })).toBeNull();
  });

  it("calls POST /working when the user adds an item", async () => {
    // covers: AC-040.7
    const calls: Array<{ method: string; path: string; body?: unknown }> = [];
    const call = workspaceCall(async (method, path, body) => {
      calls.push({ method, path, body });
      if (method === "POST" && path === "/working") return { outcome: "created", node_id: "MEM-abcdef01-2345" };
      if (method === "GET" && path.startsWith("/node/")) return { node: { id: "MEM-abcdef01-2345" }, edges: [] };
      throw new Error(`unexpected ${method} ${path}`);
    });
    render(<View connection="live" call={call} />);
    await screen.findByRole("button", { name: "Add item" });
    fireEvent.change(screen.getByLabelText("New working item"), { target: { value: "Vendor X renews in Q2" } });
    fireEvent.click(screen.getByRole("button", { name: "Add item" }));
    expect(await screen.findByText("MEM-abcdef01-2345")).toBeTruthy();
    expect(calls).toContainEqual({
      method: "POST",
      path: "/working",
      body: { title: "Vendor X renews in Q2" },
    });
  });

  it("calls promote with type and confidence", async () => {
    // covers: AC-040.8
    const calls: Array<{ method: string; path: string; body?: unknown }> = [];
    const call = workspaceCall(async (method, path, body) => {
      calls.push({ method, path, body });
      if (method === "POST" && path === "/working") return { outcome: "created", node_id: "MEM-abcdef01-2345" };
      if (method === "GET" && path.startsWith("/node/")) return { edges: [] };
      if (method === "POST" && path === "/working/MEM-abcdef01-2345/promote") {
        return { node_id: "APP-a1b2c3d4-e5f6" };
      }
      throw new Error(`unexpected ${method} ${path}`);
    });
    render(<View connection="live" call={call} />);
    await screen.findByRole("button", { name: "Add item" });
    fireEvent.change(screen.getByLabelText("New working item"), { target: { value: "Settlement runs nightly at 02:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Add item" }));
    await screen.findByText("MEM-abcdef01-2345");
    fireEvent.click(screen.getByRole("button", { name: "Promote" }));
    fireEvent.change(screen.getByLabelText("Entity type"), { target: { value: "Process" } });
    fireEvent.change(screen.getByLabelText("Confidence"), { target: { value: "0.9" } });
    fireEvent.click(screen.getByRole("button", { name: "Promote item" }));
    expect(await screen.findByText("Promoted to APP-a1b2c3d4-e5f6.")).toBeTruthy();
    expect(calls).toContainEqual({
      method: "POST",
      path: "/working/MEM-abcdef01-2345/promote",
      body: { type: "Process", confidence: 0.9 },
    });
  });

  it("calls promote with merge_into", async () => {
    // covers: AC-040.9
    const calls: Array<{ method: string; path: string; body?: unknown }> = [];
    const call = workspaceCall(async (method, path, body) => {
      calls.push({ method, path, body });
      if (method === "POST" && path === "/working") return { outcome: "created", node_id: "MEM-abcdef01-2345" };
      if (method === "GET" && path.startsWith("/node/")) return { edges: [] };
      if (method === "POST" && path === "/working/MEM-abcdef01-2345/promote") {
        return { node_id: "APP-a1b2c3d4-e5f6" };
      }
      throw new Error(`unexpected ${method} ${path}`);
    });
    render(<View connection="live" call={call} />);
    await screen.findByRole("button", { name: "Add item" });
    fireEvent.change(screen.getByLabelText("New working item"), { target: { value: "Vendor X renews in Q2" } });
    fireEvent.click(screen.getByRole("button", { name: "Add item" }));
    await screen.findByText("MEM-abcdef01-2345");
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    fireEvent.change(screen.getByLabelText("Core node ID"), { target: { value: "APP-a1b2c3d4-e5f6" } });
    fireEvent.click(screen.getByRole("button", { name: "Merge into core" }));
    expect(await screen.findByText("Merged into APP-a1b2c3d4-e5f6.")).toBeTruthy();
    expect(calls).toContainEqual({
      method: "POST",
      path: "/working/MEM-abcdef01-2345/promote",
      body: { merge_into: "APP-a1b2c3d4-e5f6" },
    });
  });

  it("shows LoadingState while the view waits", () => {
    // covers: AC-040.10
    const call: CaidCall = () => new Promise(() => {});
    render(<View connection="live" call={call} />);
    expect(screen.getByText("Loading working memory")).toBeTruthy();
  });

  it("shows ErrorState when caid answers with a failure", async () => {
    // covers: AC-040.11
    const call: CaidCall = () => Promise.reject(new Error("caid answered 500."));
    render(<View connection="live" call={call} />);
    expect(await screen.findByText("The call failed.")).toBeTruthy();
    expect(screen.queryByText(TOP_ITEM)).toBeNull();
  });

  it("shows EmptyState when caid is up and has no items", async () => {
    // covers: AC-040.12
    const call = workspaceCall(async () => {
      throw new Error("unexpected call");
    });
    render(<View connection="live" call={call} />);
    expect(await screen.findByText("No working items.")).toBeTruthy();
    expect(screen.queryByText(TOP_ITEM)).toBeNull();
  });

  it("keeps the unused preference when another item is archived", () => {
    // covers: AC-040.13
    render(<View connection="offline" />);
    fireEvent.click(screen.getAllByRole("button", { name: "Archive" })[0]!);
    expect(screen.queryByText(TOP_ITEM)).toBeNull();
    expect(screen.getByText(UNUSED_PREFERENCE)).toBeTruthy();
  });

  it("lists live items from GET /working with their edges and the configured level", async () => {
    // covers: AC-040.2, AC-040.5
    const call = workspaceCall(
      async (method, path) => {
        throw new Error(`unexpected ${method} ${path}`);
      },
      {
        items: [
          { id: "MEM-00000001-0001", title: "Vendor X renews in Q2", type: "fact", type_label: "fact", priority: 0.8, use_count: 3, last_seen: "2026-12-01T10:00:00Z", evidence: ["vault/a.md"], props: {} },
          { id: "MEM-00000002-0002", title: "Prefers short answers", type: "preference", type_label: "preference", priority: 0.2, use_count: 0, last_seen: null, evidence: [], props: {} },
        ],
        edges: [{ id: "EDG-00000001-0001", from: "MEM-00000001-0001", from_title: "Vendor X renews in Q2", to: "APP-a1b2c3d4-e5f6", to_title: "Billing", relation: "is about", confidence: 1, evidence: [] }],
        promotion_level: "notify",
      },
    );
    render(<View connection="live" call={call} />);
    expect(await screen.findByText("Vendor X renews in Q2")).toBeTruthy();
    expect(screen.getByText("Prefers short answers")).toBeTruthy();
    expect(screen.getByRole("banner").textContent).toContain("notify");
    expect(screen.getAllByText(/is about/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/APP-a1b2c3d4-e5f6/).length).toBeGreaterThan(0);
  });

  it("archives a live item with POST /working/{id}/archive", async () => {
    // covers: AC-040.14
    const calls: Array<{ method: string; path: string }> = [];
    const call = workspaceCall(async (method, path) => {
      calls.push({ method, path });
      if (method === "POST" && path === "/working") return { outcome: "created", node_id: "MEM-abcdef01-2345" };
      if (method === "GET" && path.startsWith("/node/")) return { edges: [] };
      if (method === "POST" && path === "/working/MEM-abcdef01-2345/archive") return { id: "MEM-abcdef01-2345", status: "archived" };
      throw new Error(`unexpected ${method} ${path}`);
    });
    render(<View connection="live" call={call} />);
    await screen.findByRole("button", { name: "Add item" });
    fireEvent.change(screen.getByLabelText("New working item"), { target: { value: "Vendor X renews in Q2" } });
    fireEvent.click(screen.getByRole("button", { name: "Add item" }));
    await screen.findByText("MEM-abcdef01-2345");
    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    expect(await screen.findByText(/Archived the item\./)).toBeTruthy();
    expect(screen.queryByText("MEM-abcdef01-2345")).toBeNull();
    expect(calls).toContainEqual({ method: "POST", path: "/working/MEM-abcdef01-2345/archive" });
  });
});
