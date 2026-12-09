import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buttonName, statusRole } from "./a11y.ts";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  caidUnreachableContent,
  emptyViewContent,
  invalidModelContent,
  longRunningContent,
  retryLabel,
} from "./states.tsx";

const themeCss = readFileSync(resolve(process.cwd(), "src/ui/theme.css"), "utf8");

afterEach(() => {
  cleanup();
});

describe("shared states", () => {
  it("shows an empty view with no button", () => {
    // covers: AC-047.1
    const content = emptyViewContent();
    expect(content).toEqual({
      title: "This view is empty",
      detail: "This view has no items yet.",
    });

    render(<EmptyState title={content.title} detail={content.detail} />);

    const heading = screen.getByRole("heading", { name: "This view is empty" });
    expect(heading.textContent).toBe("This view is empty");
    expect(screen.getByText("This view has no items yet.").textContent).toBe("This view has no items yet.");
    expect(screen.queryByRole("button")).toBeNull();
    expect(heading.closest("section")?.getAttribute("aria-labelledby")).toBe(heading.id);
  });

  it("runs the empty-view action once", () => {
    // covers: AC-047.2
    const onAction = vi.fn();
    const content = emptyViewContent();
    render(
      <EmptyState title={content.title} detail={content.detail} actionLabel="Run scan" onAction={onAction} />,
    );

    screen.getByRole("button").click();

    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("shows the unreachable caid copy", () => {
    // covers: AC-047.3
    const content = caidUnreachableContent();
    expect(content).toEqual({
      title: "caid is unreachable",
      detail: "The Studio cannot reach caid on this computer. Start caid, then try again.",
    });

    render(<ErrorState title={content.title} detail={content.detail} />);

    expect(screen.getByRole("heading", { name: "caid is unreachable" }).textContent).toBe("caid is unreachable");
    expect(screen.getByText(content.detail).textContent).toBe(content.detail);
  });

  it("quotes the first model error when caid refuses to start", () => {
    // covers: AC-047.4
    const finding = "The domain root overlaps another domain.";
    const content = invalidModelContent(finding);
    expect(content).toEqual({
      title: "caid refused to start",
      detail: `The model is invalid. ${finding}`,
    });

    render(<ErrorState title={content.title} detail={content.detail} />);

    expect(screen.getByRole("heading", { name: "caid refused to start" }).textContent).toBe(
      "caid refused to start",
    );
    expect(screen.getByText(content.detail).textContent).toBe(content.detail);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("runs Try again once", () => {
    // covers: AC-047.5
    const onRetry = vi.fn();
    const content = caidUnreachableContent();
    render(<ErrorState title={content.title} detail={content.detail} onRetry={onRetry} />);

    screen.getByRole("button", { name: buttonName(retryLabel(), content.title) }).click();

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows a long-running task as a status", () => {
    // covers: AC-047.6
    const content = longRunningContent("Scanning notes");
    expect(content.label).toBe("Scanning notes is still running.");
    expect(statusRole()).toBe("status");

    render(<LoadingState label={content.label} />);

    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Scanning notes is still running.");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.getAttribute("aria-busy")).toBe("true");
  });

  it("names each button from the action and the title", () => {
    // covers: AC-047.7
    const empty = emptyViewContent();
    const action = "Run scan";
    const { unmount } = render(
      <EmptyState title={empty.title} detail={empty.detail} actionLabel={action} onAction={() => {}} />,
    );
    const emptyButton = screen.getByRole("button");
    expect(buttonName(action, empty.title)).toBe("Run scan: This view is empty");
    expect(emptyButton.getAttribute("aria-label")).toBe(buttonName(action, empty.title));
    expect(emptyButton.textContent).toBe(action);
    unmount();

    const error = caidUnreachableContent();
    render(<ErrorState title={error.title} detail={error.detail} onRetry={() => {}} />);
    const retry = screen.getByRole("button");
    expect(retryLabel()).toBe("Try again");
    expect(retry.getAttribute("aria-label")).toBe(buttonName("Try again", error.title));
    expect(retry.textContent).toBe("Try again");
  });

  it("keeps a highlight outline on a focused button", () => {
    // covers: AC-047.8
    const empty = emptyViewContent();
    render(
      <EmptyState title={empty.title} detail={empty.detail} actionLabel="Run scan" onAction={() => {}} />,
    );
    const button = screen.getByRole("button");

    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("type")).toBe("button");
    expect(button.getAttribute("tabindex")).toBeNull();
    expect(button.className).toContain("cai-state-action");
    expect(themeCss).toContain(".cai-state-action:focus");
    expect(themeCss).toContain(".cai-state-action:focus-visible");
    expect(themeCss).toContain("outline: 2px solid var(--cai-highlight, var(--vscode-focusBorder))");
    expect(themeCss).toContain("border: 1px solid var(--cai-highlight, var(--vscode-focusBorder))");
    expect(themeCss).not.toMatch(/outline\s*:\s*none/);
    expect(themeCss).not.toMatch(/outline\s*:\s*0(\s|;|$)/);
  });

  it("uses theme variables and sets no hex color", () => {
    // covers: AC-047.9
    const empty = render(
      <EmptyState
        title="This view is empty"
        detail="This view has no items yet."
        actionLabel="Run scan"
        onAction={() => {}}
      />,
    );
    const error = render(
      <ErrorState
        title="caid is unreachable"
        detail="The Studio cannot reach caid on this computer. Start caid, then try again."
        onRetry={() => {}}
      />,
    );
    const loading = render(<LoadingState label="Scanning notes is still running." />);
    const markup = [empty.container.innerHTML, error.container.innerHTML, loading.container.innerHTML];

    expect(markup[0]).toContain("var(--vscode-foreground)");
    expect(markup[1]).toContain("var(--vscode-foreground)");
    expect(markup[2]).toContain("var(--vscode-foreground)");
    expect(markup[0]).toContain("var(--vscode-editor-background)");
    expect(markup[0]).toContain("var(--vscode-descriptionForeground)");
    expect(themeCss).toContain("var(--vscode-button-background)");
    expect(themeCss).toContain("var(--vscode-button-foreground)");
    expect(markup[1]).toContain("var(--vscode-errorForeground)");
    expect(markup[0]).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    expect(markup[1]).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    expect(markup[2]).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    expect(themeCss).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it("shows no button for a blank action", () => {
    // covers: AC-047.10
    const content = emptyViewContent();
    render(<EmptyState title={content.title} detail={content.detail} actionLabel="   " />);

    expect(screen.queryByRole("button")).toBeNull();
  });

  it("tells the user to fix a model when the finding is blank", () => {
    // covers: AC-047.11
    expect(invalidModelContent("   ")).toEqual({
      title: "caid refused to start",
      detail: "The model is invalid. Fix the model, then try again.",
    });
  });

  it("names a long-running task when the task name is blank", () => {
    // covers: AC-047.12
    expect(longRunningContent("   ")).toEqual({ label: "This task is still running." });
  });
});
