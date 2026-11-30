/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { caidUnreachableContent } from "../../ui/states.tsx";
import { SAMPLE_LABEL } from "../../ui/kit/index.tsx";
import {
  DO_NOT_EXPORT,
  DO_NOT_RESTORE,
  DO_NOT_WRITE,
  LOADING_LABEL,
  NAME_REQUIRED,
  NO_WRITE,
  WIZARD_INTRO,
  WORKSPACE_INTRO,
  WORKSPACE_TITLE,
  View,
} from "./View.tsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function workspaces(): HTMLElement {
  return screen.getByRole("list", { name: "Sample data" });
}

function openNamedWizard(name: string): void {
  fireEvent.click(screen.getByRole("button", { name: "Create workspace" }));
  fireEvent.change(screen.getByLabelText("Workspace name"), { target: { value: name } });
}

function advanceToWork(): void {
  for (const label of ["Next: Connect", "Next: Model", "Next: Ingest", "Next: Build", "Next: Work"]) {
    fireEvent.click(screen.getByRole("button", { name: label }));
  }
}

describe("Workspace wizard", () => {
  // covers: AC-045.12
  it("shows the active workspace and the actions switch, create, archive, and wipe", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    render(<View />);
    expect(screen.getByRole("heading", { name: WORKSPACE_TITLE })).toBeTruthy();
    expect(screen.getByText(WORKSPACE_INTRO, { exact: false })).toBeTruthy();
    expect(screen.getByText(WIZARD_INTRO, { exact: false })).toBeTruthy();
    expect(screen.getByText(SAMPLE_LABEL)).toBeTruthy();
    const active = screen.getByRole("listitem", { name: "payments-platform" });
    expect(active.textContent).toContain("active");
    expect(screen.getByRole("button", { name: "Create workspace" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Switch to sandbox" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Archive sandbox" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Wipe sandbox" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Switch to payments-platform" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Wipe payments-platform" })).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shows cai-vault as the only active workspace", () => {
    render(
      <View
        live={{
          name: "cai-vault",
          path: "C:\\Users\\vandenbb\\cai-vault",
        }}
      />,
    );
    const row = screen.getByRole("listitem", { name: "cai-vault" });
    expect(row.textContent).toContain("active");
    expect(row.textContent).toContain("C:\\Users\\vandenbb\\cai-vault");
    expect(screen.queryByRole("listitem", { name: "payments-platform" })).toBeNull();
    expect(screen.queryByText(SAMPLE_LABEL)).toBeNull();
    expect(screen.getByRole("button", { name: "Create workspace" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Restore the graph" })).toBeTruthy();
  });

  // covers: AC-045.13
  it("asks for a name and stays on Create", () => {
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Create workspace" }));
    fireEvent.click(screen.getByRole("button", { name: "Next: Connect" }));
    expect(screen.getByRole("status").textContent).toContain(NAME_REQUIRED);
    expect(screen.getByRole("listitem", { current: "step" }).textContent).toContain("Create");
  });

  // covers: AC-045.14
  it("walks Create, Connect, Model, Ingest, Build, and Work", () => {
    render(<View />);
    openNamedWizard("acme");
    expect(screen.getByRole("heading", { name: "1. Create" })).toBeTruthy();
    expect(screen.getByText("CLI: cai workspace new")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next: Connect" }));
    expect(screen.getByText("Studio wizard only")).toBeTruthy();
    for (const label of ["Next: Model", "Next: Ingest", "Next: Build", "Next: Work"]) {
      fireEvent.click(screen.getByRole("button", { name: label }));
    }
    expect(screen.getByRole("listitem", { current: "step" }).textContent).toContain("Work");
    expect(screen.getByRole("heading", { name: "6. Work" })).toBeTruthy();
    expect(screen.getByText("CLI: cai workspace use, cai sync-agents")).toBeTruthy();
    const steps = screen.getByRole("list", { name: "Wizard steps" });
    for (const label of ["Create", "Connect", "Model", "Ingest", "Build", "Work"]) {
      expect(steps.textContent).toContain(label);
    }
  });

  // covers: AC-045.15
  it("shows the restore prompt and does not offer a graph export", () => {
    render(<View />);
    const restore = screen.getByRole("region", { name: "Restore the graph" });
    expect(restore.textContent).toContain(DO_NOT_EXPORT);
    expect(restore.textContent).toContain(DO_NOT_RESTORE);
    expect(restore.textContent).toContain("cai restore");
    expect(restore.textContent).toContain("Usage counters reset.");
    expect(screen.queryByRole("button", { name: /export/i })).toBeNull();
  });

  // covers: AC-045.16
  it("shows a create diff and does not add the workspace", () => {
    render(<View />);
    openNamedWizard("acme");
    advanceToWork();
    fireEvent.click(screen.getByRole("button", { name: "Show the diff" }));
    const diff = screen.getByRole("region", { name: "Diff" });
    expect(diff.textContent).toContain("workspaces/acme/workspace.yaml");
    expect(diff.textContent).toContain(DO_NOT_WRITE);
    fireEvent.click(screen.getByRole("button", { name: "Apply write" }));
    expect(screen.getByRole("status").textContent).toContain(NO_WRITE);
    expect(within(workspaces()).queryByRole("listitem", { name: "acme" })).toBeNull();
  });

  // covers: AC-045.16
  it("shows a switch diff and keeps the active workspace", () => {
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Switch to sandbox" }));
    const diff = screen.getByRole("region", { name: "Diff" });
    expect(diff.textContent).toContain("payments-platform -> sandbox");
    expect(diff.textContent).toContain(DO_NOT_WRITE);
    fireEvent.click(screen.getByRole("button", { name: "Apply write" }));
    expect(screen.getByRole("status").textContent).toContain(NO_WRITE);
    expect(screen.getByRole("listitem", { name: "payments-platform" }).textContent).toContain("active");
    expect(screen.getByRole("listitem", { name: "sandbox" }).textContent).not.toContain("active");
  });

  // covers: AC-045.16
  it("shows an archive diff and does not archive the workspace", () => {
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Archive sandbox" }));
    const diff = screen.getByRole("region", { name: "Diff" });
    expect(diff.textContent).toContain("workspaces/sandbox.zip");
    expect(diff.textContent).toContain(DO_NOT_WRITE);
    fireEvent.click(screen.getByRole("button", { name: "Apply write" }));
    expect(screen.getByRole("listitem", { name: "sandbox" }).textContent).not.toContain("archived");
  });

  // covers: AC-045.16
  it("shows a wipe diff only after the name matches and does not remove the workspace", () => {
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Wipe sandbox" }));
    fireEvent.change(screen.getByLabelText("Workspace name to wipe"), { target: { value: "nope" } });
    expect(screen.queryByRole("region", { name: "Diff" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Workspace name to wipe"), { target: { value: "sandbox" } });
    const diff = screen.getByRole("region", { name: "Diff" });
    expect(diff.textContent).toContain("keychain entries for sandbox");
    expect(diff.textContent).toContain(DO_NOT_WRITE);
    fireEvent.click(screen.getByRole("button", { name: "Apply write" }));
    expect(screen.getByRole("status").textContent).toContain(NO_WRITE);
    expect(screen.getByRole("listitem", { name: "sandbox" })).toBeTruthy();
  });

  // covers: AC-045.17
  it("shows a loading state while the workspace list waits", () => {
    render(<View status="loading" />);
    expect(screen.getByText(LOADING_LABEL)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: WORKSPACE_TITLE })).toBeNull();
  });

  // covers: AC-045.18
  it("offers a retry when the workspace load fails", () => {
    const onRetry = vi.fn();
    const copy = caidUnreachableContent();
    render(<View status="error" onRetry={onRetry} />);
    expect(screen.getByRole("heading", { name: copy.title })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: `Try again: ${copy.title}` }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
