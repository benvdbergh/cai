/**
 * Theme tokens of the shared graph vocabulary (FEAT-062, D34). `graph.css` defines each token as a
 * `--cai-graph-*` custom property built from VS Code theme variables. The 2D cards read them in
 * CSS; the 3D explorer reads their resolved values here, again whenever the theme changes.
 */
import { useEffect, useState } from "react";

export const TOKEN_NAMES = [
  "surface",
  "text",
  "muted",
  "outline",
  "edge",
  "focus",
  "selection",
  "background",
  "added",
  "changed",
  "removed",
  "unchanged",
] as const;

export type TokenName = (typeof TOKEN_NAMES)[number];
export type GraphTokens = Record<TokenName, string>;

/** Only used when no theme variable resolves, as outside VS Code and in tests. */
const FALLBACK: GraphTokens = {
  surface: "#252526",
  text: "#cccccc",
  muted: "#9d9d9d",
  outline: "#6b6b6b",
  edge: "#9d9d9d",
  focus: "#0078d4",
  selection: "#0078d4",
  background: "#1e1e1e",
  added: "#81b88b",
  changed: "#e2c08d",
  removed: "#c74e39",
  unchanged: "#9d9d9d",
};

export function tokenVar(name: TokenName): string {
  return `--cai-graph-${name}`;
}

/** Drop the alpha of #rrggbbaa or #rgba, as Three.js wants; null when empty. */
export function opaqueColor(value: string | null | undefined): string | null {
  const text = (value ?? "").trim();
  if (text === "") return null;
  if (/^#[0-9a-fA-F]{8}$/.test(text)) return text.slice(0, 7);
  if (/^#[0-9a-fA-F]{4}$/.test(text)) return text.slice(0, 4);
  return text;
}

/** The resolved token colors at `element`. */
export function readGraphTokens(element: Element): GraphTokens {
  const style = getComputedStyle(element);
  const out = { ...FALLBACK };
  for (const name of TOKEN_NAMES) out[name] = opaqueColor(style.getPropertyValue(tokenVar(name))) ?? FALLBACK[name];
  return out;
}

/**
 * A number that changes when VS Code changes the theme. VS Code swaps the body class
 * (vscode-light, vscode-dark, vscode-high-contrast) and rewrites the theme variables on the root
 * element's style, so both are watched (AC-062.9).
 */
export function useThemeVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (typeof MutationObserver !== "function" || typeof document === "undefined") return undefined;
    const observer = new MutationObserver(() => setVersion((value) => value + 1));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
    if (document.body) observer.observe(document.body, { attributes: true, attributeFilter: ["style", "class"] });
    return () => observer.disconnect();
  }, []);
  return version;
}
