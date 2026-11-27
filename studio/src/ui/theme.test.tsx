import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const theme = readFileSync(resolve("src/ui/theme.css"), "utf8");
const standIn = readFileSync(resolve("src/preview/preview.css"), "utf8");

const classes = [
  "cai-shell",
  "cai-button",
  "cai-button-primary",
  "cai-band-ok",
  "cai-band-warn",
  "cai-band-fail",
  "cai-input",
  "cai-list",
  "cai-row",
  "cai-muted",
];

describe("theme", () => {
  it("defines the shared classes with the highlight accent", () => {
    for (const name of classes) {
      expect(theme).toContain(`.${name}`);
    }
    expect(theme).toContain("var(--cai-highlight, var(--vscode-focusBorder))");
    expect(theme).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it("documents the preview stand-in", () => {
    expect(standIn).toContain("This stand-in is not the product palette.");
  });
});
