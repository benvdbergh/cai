/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { forwardRef, useImperativeHandle, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CaidCall } from "../../../caid/browser.ts";
import type { CanvasHandle, GraphCanvasProps } from "../canvas/GraphCanvas.tsx";
import { FIXTURE } from "../fixture.ts";

// jsdom has no WebGL: a stand-in canvas.
vi.mock("../canvas/GraphCanvas.tsx", () => ({
  GraphCanvas: forwardRef<CanvasHandle, GraphCanvasProps>(function FakeCanvas(_props, ref): ReactElement {
    useImperativeHandle(ref, () => ({ rotate() {}, zoom() {}, pan() {}, fit() {}, fitWhenSettled() {}, setAutoOrbit() {} }));
    return <div data-testid="fake-canvas" />;
  }),
}));

const { View } = await import("../View.tsx");
const { View: ViewpointsView } = await import("../../viewpoints/View.tsx");
const s = await import("./SaveViewpoint.tsx");

afterEach(() => {
  cleanup();
});

const MODEL = {
  domains: FIXTURE.domains.map((d) => ({ id: d.id, title: d.label })),
  types: [
    { name: "application", label: "Application", domain: "systems" },
    { name: "platform", label: "Platform", domain: "systems" },
  ],
  relations: [{ type: "RUNS_ON", from: ["application"], to: ["platform"], vocabulary: "serving" }],
};

/** A stand-in caid that keeps the viewpoint files it is given. */
function fakeCaid(refuse?: string) {
  const files = new Map<string, Record<string, unknown>>([["existing", { id: "existing", title: "Existing", scope: { domains: ["systems"] }, layout: "list" }]]);
  const calls: string[] = [];
  const call = vi.fn<CaidCall>(async (method, path, body) => {
    calls.push(`${method} ${path}`);
    if (method === "GET" && path === "/model") return MODEL;
    if (method === "GET" && path === "/viewpoints") return { viewpoints: [...files.values()] };
    if (method === "PUT" && path.startsWith("/viewpoints/")) {
      if (refuse) throw new Error(refuse);
      const id = decodeURIComponent(path.slice("/viewpoints/".length));
      files.set(id, { id, ...(body as { viewpoint: Record<string, unknown> }).viewpoint });
      return { viewpoint: files.get(id), created: true };
    }
    if (method === "POST" && path.endsWith("/run")) return { nodes: [], edges: [] };
    throw new Error(`unexpected ${method} ${path}`);
  });
  return { call, files, calls };
}

function openDialog(): HTMLElement {
  fireEvent.click(screen.getByRole("button", { name: s.SAVE_LABEL }));
  return screen.getByRole("dialog", { name: s.DIALOG_LABEL });
}

function diffText(dialog: HTMLElement): string {
  return within(dialog).getByRole("region", { name: "Diff" }).textContent ?? "";
}

describe("Save as viewpoint", () => {
  it("AC-057.1: choosing Save as viewpoint shows the diff of the new viewpoint file", async () => {
    const caid = fakeCaid();
    render(<View graph={FIXTURE} call={caid.call} />);
    const dialog = openDialog();
    fireEvent.change(within(dialog).getByLabelText(s.TITLE_LABEL), { target: { value: "Payments map" } });
    await waitFor(() => expect(within(dialog).getByRole("button", { name: s.CONFIRM_LABEL })).toHaveProperty("disabled", false));
    const diff = diffText(dialog);
    expect(diff).toContain("+ model/viewpoints/payments-map.yaml");
    expect(diff).toContain("+ title: Payments map");
    expect(diff).toContain("+ layout: graph");
  });

  it("AC-057.2: nothing is written before the user confirms, or after Cancel", async () => {
    const caid = fakeCaid();
    render(<View graph={FIXTURE} call={caid.call} />);
    let dialog = openDialog();
    fireEvent.change(within(dialog).getByLabelText(s.TITLE_LABEL), { target: { value: "Payments map" } });
    await waitFor(() => expect(caid.calls).toContain("GET /viewpoints"));
    fireEvent.click(within(dialog).getByRole("button", { name: s.CANCEL_LABEL }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // Without a title the file cannot be written either.
    dialog = openDialog();
    await waitFor(() => expect(within(dialog).getByText(s.TITLE_NEEDED)).toBeTruthy());
    expect(within(dialog).getByRole("button", { name: s.CONFIRM_LABEL })).toHaveProperty("disabled", true);
    expect(caid.calls.filter((c) => c.startsWith("PUT"))).toEqual([]);
    expect([...caid.files.keys()]).toEqual(["existing"]);
  });

  it("AC-057.3: a confirmed save is in the Viewpoints list and opens there", async () => {
    const caid = fakeCaid();
    const { unmount } = render(<View graph={FIXTURE} call={caid.call} />);
    const dialog = openDialog();
    fireEvent.change(within(dialog).getByLabelText(s.TITLE_LABEL), { target: { value: "Existing" } });
    fireEvent.change(within(dialog).getByLabelText(s.QUESTION_LABEL), { target: { value: "What runs payments?" } });
    // The id of a saved viewpoint is not taken again.
    await waitFor(() => expect(diffText(dialog)).toContain("model/viewpoints/existing-2.yaml"));
    fireEvent.click(within(dialog).getByRole("button", { name: s.CONFIRM_LABEL }));
    await waitFor(() => expect(within(dialog).getByText(s.SAVED("model/viewpoints/existing-2.yaml"))).toBeTruthy());
    expect(caid.calls).toContain("PUT /viewpoints/existing-2");
    expect(caid.files.get("existing-2")).toMatchObject({ title: "Existing", question: "What runs payments?", layout: "graph" });
    const open = within(dialog).getByRole("link", { name: s.OPEN_LABEL });
    expect(open.getAttribute("href")).toBe("?view=viewpoints&filter=existing-2");
    unmount();

    // The Viewpoints view, opened on that id, lists and shows it.
    render(<ViewpointsView call={caid.call} connection="live" initialId="existing-2" />);
    const list = await screen.findByRole("list", { name: "Viewpoints" });
    const rows = within(list).getAllByRole("button");
    const current = rows.find((row) => row.getAttribute("aria-current") === "true");
    expect(current?.textContent).toContain("Existing");
    expect(rows).toHaveLength(2);
    expect(screen.getByText("What runs payments?")).toBeTruthy();
  });

  it("AC-057.4: the diff says which settings are not saved", () => {
    render(<View graph={FIXTURE} />);
    fireEvent.change(screen.getByLabelText(/confidence/i), { target: { value: "0.5" } });
    const dialog = openDialog();
    const unsaved = within(dialog).getByRole("region", { name: s.UNSAVED_TITLE });
    expect(unsaved.textContent).toMatch(/Minimum confidence 0\.50/);
    expect(diffText(dialog)).not.toContain("0.5");
  });

  it("AC-057.5: a viewpoint caid refuses shows the reason and writes nothing", async () => {
    const caid = fakeCaid("scope.domains needs at least one domain.");
    render(<View graph={FIXTURE} call={caid.call} />);
    const dialog = openDialog();
    fireEvent.change(within(dialog).getByLabelText(s.TITLE_LABEL), { target: { value: "Nothing" } });
    await waitFor(() => expect(within(dialog).getByRole("button", { name: s.CONFIRM_LABEL })).toHaveProperty("disabled", false));
    fireEvent.click(within(dialog).getByRole("button", { name: s.CONFIRM_LABEL }));
    await waitFor(() => expect(within(dialog).getByText(s.REFUSED("scope.domains needs at least one domain."))).toBeTruthy());
    expect([...caid.files.keys()]).toEqual(["existing"]);
    expect(within(dialog).queryByRole("link", { name: s.OPEN_LABEL })).toBeNull();
  });

  it("the sample graph shows the diff but cannot write", () => {
    const caid = fakeCaid();
    // No graph: the view shows the sample graph.
    render(<View call={caid.call} />);
    const dialog = openDialog();
    fireEvent.change(within(dialog).getByLabelText(s.TITLE_LABEL), { target: { value: "Sample" } });
    expect(diffText(dialog)).toContain("+ model/viewpoints/sample.yaml");
    expect(within(dialog).getByText(s.SAMPLE_NOT_WRITTEN)).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: s.CONFIRM_LABEL })).toHaveProperty("disabled", true);
    expect(caid.call).not.toHaveBeenCalled();
  });
});
