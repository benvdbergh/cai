// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { autonomyRows, defaultFixture, indexedKeys } from "./settingsModel.ts";
import { View } from "./View.tsx";

afterEach(() => {
  cleanup();
});

function row(key: string): HTMLElement {
  const node = document.querySelector(`[data-setting-key="${key}"]`);
  if (!node) throw new Error(`missing ${key}`);
  return node as HTMLElement;
}

function preview(): HTMLElement {
  return screen.getByTestId("settings-preview");
}

describe("Settings view", () => {
  it("shows sixteen autonomy rows and the default level", () => {
    // covers: AC-041.1
    render(<View />);
    expect(document.querySelectorAll("[data-autonomy-row]")).toHaveLength(16);
    expect(autonomyRows).toHaveLength(16);
    for (const item of autonomyRows) {
      expect(row(item.key).textContent).toContain(`Default ${item.defaultValue}`);
    }
  });

  it("keeps external.write blocked", () => {
    // covers: AC-041.2
    render(<View />);
    const group = screen.getByRole("group", { name: "External writes of any kind." });
    const auto = within(group).getByRole("button", { name: "auto" });
    expect((auto as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(auto);
    expect(within(group).getByRole("button", { name: "blocked" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("settings-diff").textContent).not.toContain("external.write");
    cleanup();
    render(<View fixture={{ ...defaultFixture, yaml: `${defaultFixture.yaml}autonomy:\n  external.write: auto\n` }} />);
    const lifted = screen.getByRole("group", { name: "External writes of any kind." });
    expect(within(lifted).getByRole("button", { name: "blocked" }).getAttribute("aria-pressed")).toBe("true");
    expect((within(lifted).getByRole("button", { name: "notify" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("starts highlight at theme and accepts a hex value", () => {
    // covers: AC-041.3
    render(<View />);
    const input = screen.getByRole("textbox", { name: "Highlight color" }) as HTMLInputElement;
    expect(input.value).toBe("theme");
    fireEvent.change(input, { target: { value: "#aabbcc" } });
    expect(input.value).toBe("#aabbcc");
    cleanup();
    render(<View fixture={{ ...defaultFixture, yaml: "studio:\n  highlight_color: \"#aabbcc\"\n" }} />);
    expect((screen.getByRole("textbox", { name: "Highlight color" }) as HTMLInputElement).value).toBe("#aabbcc");
  });

  it("sets --cai-highlight on the preview root when the control changes", () => {
    // covers: AC-041.4
    render(<View />);
    const root = preview();
    expect(root.style.getPropertyValue("--cai-highlight")).toBe("theme");
    fireEvent.change(screen.getByRole("textbox", { name: "Highlight color" }), { target: { value: "#112233" } });
    expect(preview().style.getPropertyValue("--cai-highlight")).toBe("#112233");
    fireEvent.change(screen.getByRole("textbox", { name: "Highlight color" }), { target: { value: "theme" } });
    expect(preview().style.getPropertyValue("--cai-highlight")).toBe("theme");
  });

  it("shows a diff and does not change the fixture text", () => {
    // covers: AC-041.5
    render(<View />);
    fireEvent.change(screen.getByRole("textbox", { name: "ports.caid" }), { target: { value: "7000" } });
    expect(screen.getByTestId("settings-diff").textContent).toContain("~ ports.caid: 7421 -> 7000");
    expect(screen.getByTestId("settings-yaml").textContent).toBe(defaultFixture.yaml);
    fireEvent.click(screen.getByRole("button", { name: "Write workspace.yaml" }));
    expect(screen.getByTestId("settings-yaml").textContent).toBe(defaultFixture.yaml);
    expect(screen.getByText("The view does not write workspace.yaml.")).toBeTruthy();
  });

  it("shows the hosted-provider indicator only when the fixture flag is on", () => {
    // covers: AC-041.6
    render(<View />);
    expect(screen.queryByRole("status", { name: "Hosted provider" })).toBeNull();
    expect((screen.getByRole("textbox", { name: "embedding.provider" }) as HTMLInputElement).value).toBe("local");
    expect((screen.getByRole("textbox", { name: "agent.provider" }) as HTMLInputElement).value).toBe("none");
    cleanup();
    render(<View fixture={{ ...defaultFixture, hostedProvider: true }} />);
    expect(screen.getByRole("status", { name: "Hosted provider" })).toBeTruthy();
    expect((screen.getByRole("textbox", { name: "embedding.provider" }) as HTMLInputElement).value).toBe("local");
    expect((screen.getByRole("textbox", { name: "agent.provider" }) as HTMLInputElement).value).toBe("none");
  });

  it("shows every indexed key with a value and a default", () => {
    // covers: AC-041.7
    render(<View />);
    expect(new Set(indexedKeys).size).toBe(indexedKeys.length);
    for (const key of indexedKeys) {
      const node = row(key);
      const item = indexedKeys.includes(key);
      expect(item).toBe(true);
      expect(node.textContent).toContain("Default");
    }
    for (const item of autonomyRows) {
      expect(row(item.key).textContent).toContain(`Default ${item.defaultValue}`);
    }
    expect(row("connectors.vault.root").textContent).toContain("Default vault/");
    expect(row("confidence.trusted").textContent).toContain("Default 0.7");
    expect(row("ranking.working.floor").textContent).toContain("Default 0.1");
    expect(row("schedules.*").textContent).toContain("Default per automation");
    expect(row("health.weights.*").textContent).toContain("Default no numeric default");
    expect(screen.getByText("below 90%", { exact: false })).toBeTruthy();
    expect(screen.getByText("Monday 07:00", { exact: false })).toBeTruthy();
  });

  it("shows loading, error, and empty states", () => {
    // covers: AC-041.8
    render(<View fixture={{ ...defaultFixture, status: "loading" }} />);
    expect(screen.getByText("Loading settings")).toBeTruthy();
    cleanup();
    render(<View fixture={{ ...defaultFixture, status: "error", errorDetail: "The workspace file is unreadable." }} />);
    expect(screen.getByRole("heading", { name: "Settings did not load" })).toBeTruthy();
    expect(screen.getByText("The workspace file is unreadable.")).toBeTruthy();
    cleanup();
    render(<View fixture={{ ...defaultFixture, status: "empty" }} />);
    expect(screen.getByRole("heading", { name: "No workspace settings" })).toBeTruthy();
    expect(screen.getByText("The fixture has no workspace.yaml text.")).toBeTruthy();
  });

  it("asks the host to reload on Retry and on Reload", () => {
    // covers: AC-041.8
    const onReload = vi.fn();
    render(<View fixture={{ ...defaultFixture, status: "error" }} onReload={onReload} />);
    fireEvent.click(screen.getByRole("button", { name: /Try again|Retry/ }));
    expect(onReload).toHaveBeenCalledTimes(1);
    cleanup();
    render(<View fixture={{ ...defaultFixture, status: "empty" }} onReload={onReload} />);
    fireEvent.click(screen.getByRole("button", { name: /Reload/ }));
    expect(onReload).toHaveBeenCalledTimes(2);
  });

  it("flags an illegal autonomy level and shows the default", () => {
    // covers: AC-041.2
    render(<View fixture={{ ...defaultFixture, yaml: `${defaultFixture.yaml}autonomy:\n  external.write: auto\n  ingest.apply: maybe\n` }} />);
    const flags = screen.getByRole("list", { name: "Levels that the view cannot show" });
    expect(flags.textContent).toContain("autonomy.external.write to auto");
    expect(flags.textContent).toContain("autonomy.ingest.apply to maybe");
    const group = screen.getByRole("group", { name: "External writes of any kind." });
    expect(within(group).getByRole("button", { name: "blocked" }).getAttribute("aria-pressed")).toBe("true");
    cleanup();
    render(<View />);
    expect(screen.queryByRole("list", { name: "Levels that the view cannot show" })).toBeNull();
  });

  it("discards a pending diff", () => {
    // covers: AC-041.9
    render(<View />);
    const input = screen.getByRole("textbox", { name: "ports.caid" }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "7000" } });
    expect(screen.getByTestId("settings-diff").textContent).toContain("7000");
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect((screen.getByRole("textbox", { name: "ports.caid" }) as HTMLInputElement).value).toBe("7421");
    expect(screen.getByTestId("settings-diff").textContent).toContain("No pending changes.");
  });

  it("keeps an invalid highlight out of the diff", () => {
    // covers: AC-041.10
    render(<View />);
    fireEvent.change(screen.getByRole("textbox", { name: "Highlight color" }), { target: { value: "blue" } });
    expect(screen.getByTestId("settings-diff").textContent).not.toContain("studio.highlight_color");
    expect(preview().style.getPropertyValue("--cai-highlight")).toBe("theme");
    expect(screen.getByRole("alert").textContent).toContain("Use theme or a six-digit hex color.");
  });

  it("does not enable auto for a merge", () => {
    // covers: AC-041.11
    render(<View />);
    const group = screen.getByRole("group", { name: "Merge a working node into a core node." });
    expect((within(group).getByRole("button", { name: "auto" }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(group).getByRole("button", { name: "propose" }).getAttribute("aria-pressed")).toBe("true");
    cleanup();
    render(<View fixture={{ ...defaultFixture, yaml: `${defaultFixture.yaml}autonomy:\n  working.merge: auto\n` }} />);
    const clamped = screen.getByRole("group", { name: "Merge a working node into a core node." });
    expect(within(clamped).getByRole("button", { name: "propose" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("requires a match key and rejects a lift of external.write", () => {
    // covers: AC-041.12
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Add override" }));
    expect(screen.getByRole("alert").textContent).toContain("Add a profile, a domain, an input type, or a target type.");
    expect(screen.getByTestId("settings-diff").textContent).toContain("No pending changes.");
    fireEvent.change(screen.getByRole("textbox", { name: "Override input type" }), { target: { value: "email" } });
    fireEvent.click(screen.getByRole("button", { name: "Add override" }));
    expect(screen.getByTestId("settings-diff").textContent).toContain("~ autonomy.overrides: + ingest.apply propose, input_type email");
    fireEvent.change(screen.getByRole("combobox", { name: "Override class" }), { target: { value: "external.write" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Override level" }), { target: { value: "notify" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Override domain" }), { target: { value: "finance" } });
    fireEvent.click(screen.getByRole("button", { name: "Add override" }));
    expect(screen.getByRole("alert").textContent).toContain("Do not lift external.write in v1.");
    expect(screen.getByTestId("settings-diff").textContent).not.toContain("external.write notify");
  });

  it("reads ports.caid from the fixture yaml", () => {
    // covers: AC-041.13
    render(<View fixture={{ yaml: "ports:\n  caid: 7422\n", status: "ready", hostedProvider: false }} />);
    expect((screen.getByRole("textbox", { name: "ports.caid" }) as HTMLInputElement).value).toBe("7422");
    expect(row("ports.caid").textContent).toContain("Default 7421");
  });

  it("uses American spelling", () => {
    // covers: AC-041.14
    render(<View />);
    const text = preview().textContent ?? "";
    expect(text).not.toMatch(/behaviour|colour|catalogue|\borganis/i);
    expect(text).toContain("behavior");
    expect(text).toContain("color");
    expect(text).toContain("catalog");
  });

  it("shows the six Settings regions", () => {
    // covers: AC-041.15
    render(<View />);
    for (const name of [
      "Appearance",
      "Autonomy matrix",
      "Search ranking",
      "Thresholds and behavior",
      "Domains and vocabulary",
      "Diff for workspace.yaml",
    ]) {
      expect(screen.getByRole("region", { name })).toBeTruthy();
    }
  });
});
