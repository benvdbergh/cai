import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CaidUnreachableError } from "../../caid/browser.ts";
import type { CaidCall } from "./caid.ts";
import { DEFAULT_NODE } from "./fixture.ts";
import { View } from "./View.tsx";

afterEach(() => cleanup());

const TERM_MODEL = {
  domains: [{ id: "organization", title: "Organization", root: "vault/organization" }],
  types: [{ name: "OrgUnit", prefix: "OU", domain: "organization", label: "Organizational unit" }],
  relations: [{ type: "REPORTS_INTO", from: ["OrgUnit"], to: ["OrgUnit"], vocabulary: "composition" }],
  unmapped: [],
  vocabulary: [
    {
      term: "composition",
      reads_as: "is part of (strongly)",
      impact: "target-to-source",
      relations: [{ type: "REPORTS_INTO", from: ["OrgUnit"], to: ["OrgUnit"], cardinality: "many", inverse: false }],
    },
  ],
};

describe("Relation vocabulary view", () => {
  it("groups the catalog by term and by domain pair", () => {
    // covers: AC-036.22
    render(<View connection="offline" />);
    expect(screen.getByRole("columnheader", { name: "Term" })).toBeTruthy();
    expect(screen.getAllByText("assignment").length).toBeGreaterThan(0);
    expect(screen.getByText("is responsible for or performs")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Processes and Strategy to Organization" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Organization (within domain)" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Strategy to Portfolio" })).toBeTruthy();
  });

  it("reads an inverse term along the term direction", () => {
    // covers: AC-036.22
    render(<View connection="offline" />);
    expect(screen.getByText("OrgUnit assignment Process")).toBeTruthy();
    expect(screen.queryByText("Process OWNED_BY OrgUnit")).toBeNull();
    expect(screen.getByText("OrgUnit REPORTS_INTO OrgUnit")).toBeTruthy();
  });

  it("lists an unmapped relation", () => {
    // covers: AC-036.23
    render(<View connection="offline" />);
    expect(screen.getByText("HAS_CASE")).toBeTruthy();
    expect(screen.getByText("unmapped")).toBeTruthy();
    expect(screen.getByText("Epic to BusinessCase")).toBeTruthy();
  });

  it("runs impact through POST /graph/query", async () => {
    // covers: AC-036.24
    const calls: { method: string; path: string; body?: unknown }[] = [];
    const call: CaidCall = async (method, path, body) => {
      calls.push({ method, path, body });
      if (method === "GET" && path === "/model") return TERM_MODEL;
      if (method === "POST" && path === "/graph/query") {
        return { rows: [{ id: "PC-d0e1f2a3-b4c5", title: "Settlement run", domain: "processes", term: "serving", relation: "RUNS_ON", via: DEFAULT_NODE, distance: 1, state: "baseline" }] };
      }
      throw new Error(`unexpected ${method} ${path}`);
    };
    render(<View connection="live" call={call} />);
    expect((await screen.findAllByText("composition")).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText("Impact node"), { target: { value: DEFAULT_NODE } });
    fireEvent.click(screen.getByRole("button", { name: "Run impact" }));
    expect(await screen.findByText("Settlement run")).toBeTruthy();
    expect(calls).toContainEqual({
      method: "POST",
      path: "/graph/query",
      body: { name: "impact", params: { node_id: DEFAULT_NODE, direction: "dependents", include_target: true } },
    });
    expect(calls.every((item) => item.path === "/model" || item.path === "/graph/query")).toBe(true);
  });

  it("shows fixture impact and a dashed target when caid is down", async () => {
    // covers: AC-036.25
    const call: CaidCall = () => Promise.reject(new CaidUnreachableError("caid is down"));
    render(<View connection="probe" call={call} />);
    expect(await screen.findByText("Realtime Rails")).toBeTruthy();
    expect(screen.getByText("caid is down. The rows are fixture data.")).toBeTruthy();
    const row = screen.getByText("Realtime Rails").closest("li");
    expect(row?.getAttribute("data-state")).toBe("target");
    expect((row as HTMLElement).style.outline).toContain("dashed");
  });

  it("keeps live catalog intact when impact query fails", async () => {
    const call: CaidCall = async (method, path) => {
      if (method === "GET" && path === "/model") return TERM_MODEL;
      throw new CaidUnreachableError("impact call failed");
    };
    render(<View connection="probe" call={call} />);
    expect((await screen.findAllByText("composition")).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText("Impact node"), { target: { value: DEFAULT_NODE } });
    fireEvent.click(screen.getByRole("button", { name: "Run impact" }));
    expect(await screen.findByText("impact call failed")).toBeTruthy();
    expect(screen.queryByText("caid is down. The rows are fixture data.")).toBeNull();
    expect(screen.queryByText("Realtime Rails")).toBeNull();
  });

  it("says when no relation is unmapped", async () => {
    // covers: AC-036.26
    const call: CaidCall = async () => TERM_MODEL;
    render(<View connection="live" call={call} />);
    expect(await screen.findByText("No unmapped relations.")).toBeTruthy();
  });

  it("does not call impact for a bad id", async () => {
    // covers: AC-036.27
    const calls: string[] = [];
    const call: CaidCall = async (method, path) => {
      calls.push(`${method} ${path}`);
      if (path === "/model") return TERM_MODEL;
      throw new Error(`unexpected ${method} ${path}`);
    };
    render(<View connection="live" call={call} />);
    expect(await screen.findByLabelText("Impact node")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Impact node"), { target: { value: "AP-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Run impact" }));
    expect(screen.getByRole("status").textContent).toContain("APP-a1b2c3d4-e5f6");
    expect(calls).toEqual(["GET /model"]);
  });

  it("shows LoadingState while the catalog loads", () => {
    // covers: AC-036.28
    const call: CaidCall = () => new Promise(() => undefined);
    render(<View connection="live" call={call} />);
    expect(screen.getByText("Loading relation vocabulary")).toBeTruthy();
  });

  it("shows ErrorState when the catalog load fails", async () => {
    // covers: AC-036.29
    const call: CaidCall = () => Promise.reject(new Error("The model is invalid."));
    render(<View connection="live" call={call} />);
    expect(await screen.findByRole("heading", { name: "Relation vocabulary did not load" })).toBeTruthy();
    expect(screen.getByText("The model is invalid.")).toBeTruthy();
  });

  it("shows EmptyState when the catalog is empty", async () => {
    // covers: AC-036.30
    const call: CaidCall = async () => ({ domains: [], types: [], relations: [], unmapped: [], vocabulary: [] });
    render(<View connection="live" call={call} />);
    expect(await screen.findByRole("heading", { name: "No relation catalog" })).toBeTruthy();
  });

  it("sends direction dependencies", async () => {
    // covers: AC-036.31
    const calls: { method: string; path: string; body?: unknown }[] = [];
    const call: CaidCall = async (method, path, body) => {
      calls.push({ method, path, body });
      if (path === "/model") return TERM_MODEL;
      return { rows: [] };
    };
    render(<View connection="live" call={call} />);
    expect(await screen.findByLabelText("Impact node")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Impact node"), { target: { value: DEFAULT_NODE } });
    fireEvent.click(screen.getByRole("button", { name: "Dependencies" }));
    fireEvent.click(screen.getByRole("button", { name: "Run impact" }));
    expect(await screen.findByText("No entity is affected.")).toBeTruthy();
    expect(calls).toContainEqual({
      method: "POST",
      path: "/graph/query",
      body: { name: "impact", params: { node_id: DEFAULT_NODE, direction: "dependencies", include_target: true } },
    });
  });

  it("stays read-only", () => {
    // covers: AC-036.32
    render(<View connection="offline" />);
    expect(screen.queryByRole("button", { name: "Propose model change" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add edge" })).toBeNull();
    expect(screen.getByText(/read-only/)).toBeTruthy();
  });
});
