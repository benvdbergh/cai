import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { readGraphTokens, TOKEN_NAMES, tokenVar, useThemeVersion } from "./tokens.ts";

const css = readFileSync(resolve("src/graph/graph.css"), "utf8");

afterEach(() => {
  cleanup();
  document.body.className = "";
});

/** Each color in a declaration value, after the `var(--x, fallback)` fallbacks are taken out. */
function colorsOutsideFallbacks(value: string): string[] {
  let rest = value;
  let previous = "";
  while (rest !== previous) {
    previous = rest;
    rest = rest.replace(/var\(--[\w-]+(?:,\s*[^()]*)?\)/g, "VAR");
  }
  return rest.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\b(?:white|black|red|green|blue|gray|grey)\b/g) ?? [];
}

describe("graph theme tokens", () => {
  // covers: AC-062.10
  it("AC-062.10 takes every color from a theme variable, with a hex value only as a fallback", () => {
    const declarations = [...css.matchAll(/([\w-]+)\s*:\s*([^;{}]+);/g)].map(([, prop, value]) => ({ prop: prop!, value: value! }));
    const offenders = declarations.filter((decl) => colorsOutsideFallbacks(decl.value).length > 0);
    expect(offenders).toEqual([]);
    for (const name of TOKEN_NAMES) expect(css).toContain(`${tokenVar(name)}:`);
  });

  // covers: AC-062.8
  it("AC-062.8 takes the change tones from the editor's added, modified, deleted and muted colors", () => {
    expect(css).toMatch(/--cai-graph-added:\s*var\(--vscode-gitDecoration-addedResourceForeground/);
    expect(css).toMatch(/--cai-graph-changed:\s*var\(--vscode-gitDecoration-modifiedResourceForeground/);
    expect(css).toMatch(/--cai-graph-removed:\s*var\(--vscode-gitDecoration-deletedResourceForeground/);
    expect(css).toMatch(/--cai-graph-unchanged:\s*var\(--vscode-descriptionForeground/);
  });

  // covers: AC-062.9
  it("AC-062.9 reports a theme change without a reload, so the 3D objects can take the new colors", async () => {
    function Probe() {
      return <output>{useThemeVersion()}</output>;
    }
    render(<Probe />);
    const before = Number(screen.getByRole("status").textContent);

    await act(async () => {
      document.body.className = "vscode-high-contrast";
      await Promise.resolve();
    });

    expect(Number(screen.getByRole("status").textContent)).toBeGreaterThan(before);
  });

  it("reads a token's resolved color and drops its alpha for Three.js", () => {
    const host = document.createElement("div");
    host.style.setProperty(tokenVar("edge"), "#11223344");
    document.body.append(host);
    expect(readGraphTokens(host).edge).toBe("#112233");
    expect(readGraphTokens(host).removed).toMatch(/^#/);
    host.remove();
  });
});
