import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DiffBlock, domainTint, DropZone, Meter, Pill, SAMPLE_LABEL, SampleNotice, Segmented } from "./index.tsx";

afterEach(() => {
  cleanup();
});

describe("ui kit", () => {
  it("renders a segmented control, pills, a meter, a diff, and a drop zone", () => {
    render(
      <div>
        <Segmented
          label="Domains"
          value="a"
          options={[
            { id: "a", label: "One" },
            { id: "b", label: "Two" },
          ]}
          onChange={() => undefined}
        />
        <Pill tone="neutral">retired</Pill>
        <Pill tone="warn">drift</Pill>
        <Meter value={0.5} tone="ok" label="Confidence" />
        <DiffBlock lines={[" kept", "+ added", "- removed", "~ changed"]} />
        <DropZone>Drop files</DropZone>
      </div>,
    );
    const group = screen.getByRole("group", { name: "Domains" });
    expect(group).toBeTruthy();
    expect(screen.getByRole("button", { name: "One" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "One" }).className).toContain("cai-segmented-item");
    expect(screen.getByText("retired").textContent).toBe("retired");
    expect(screen.getByText("drift").textContent).toBe("drift");
    expect(screen.getByRole("meter", { name: "Confidence" })).toBeTruthy();
    expect(screen.getByText("+ added").className).toBe("cai-diff-add");
    expect(screen.getByText("- removed").className).toBe("cai-diff-remove");
    expect(screen.getByText("~ changed").className).toBe("cai-diff-change");
    expect(screen.getByText("Drop files").textContent).toBe("Drop files");
  });

  it("prevents the browser default on drag over and drop without a caller handler", () => {
    render(<DropZone>Drop here</DropZone>);
    const zone = screen.getByText("Drop here");
    expect(fireEvent.dragOver(zone)).toBe(false);
    expect(fireEvent.drop(zone)).toBe(false);
  });

  it("labels fixture rows as sample data", () => {
    render(<SampleNotice>No route lists these rows.</SampleNotice>);
    expect(screen.getByText(`${SAMPLE_LABEL} No route lists these rows.`)).toBeTruthy();
  });

  it("cycles chart colors and keeps hex colors out of the kit CSS", () => {
    expect(domainTint(0)).toBe("var(--vscode-charts-blue)");
    expect(domainTint(6)).toBe("var(--vscode-charts-blue)");
    expect(domainTint(-1)).toBe("var(--vscode-charts-green)");
    const css = readFileSync(resolve("src/ui/kit/kit.css"), "utf8");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    const changed = css.slice(css.indexOf(".cai-diff-change"), css.indexOf(".cai-ref"));
    expect(changed).toContain("var(--vscode-gitDecoration-modifiedResourceForeground, var(--vscode-editorWarning-foreground))");
    expect(changed).not.toContain("charts-orange");
    expect(changed).not.toContain("cai-highlight");
    const ref = css.slice(css.indexOf(".cai-ref"), css.indexOf(".cai-drop"));
    expect(ref).toContain("color: var(--vscode-textLink-foreground)");
    expect(ref).not.toContain("cai-highlight");
  });
});
