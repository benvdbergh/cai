// Write native `cai.*` VS Code settings into workspace.yaml (FEAT-041). caid reads only
// workspace.yaml, so a setting changed in VS Code reaches the engine through this file.
// This module does not import VS Code.
import { isAbsolute, resolve } from "node:path";
import { isMap, parseDocument } from "yaml";

/** Settings that only the Studio reads. They never go to workspace.yaml. */
export const STUDIO_ONLY_SETTINGS = new Set(["cai.autoStart", "cai.workspace.path"]);

export interface SettingChange {
  /** The full setting id, such as `cai.classifier.ambiguityMargin`. */
  key: string;
  /** The value set by the person, or undefined when they reset the setting. */
  value: unknown;
}

function snake(segment: string): string {
  return segment.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

/** The workspace.yaml path for a setting id, or undefined when the setting stays in VS Code. */
export function yamlPath(key: string): string[] | undefined {
  if (!key.startsWith("cai.") || STUDIO_ONLY_SETTINGS.has(key)) return undefined;
  const parts = key.slice("cai.".length).split(".");
  // Autonomy levels are a map from action class (`notes.edit`) to level.
  if (parts[0] === "autonomy" && parts.length > 1) return ["autonomy", parts.slice(1).join(".")];
  return parts.map(snake);
}

/** Apply changes to workspace.yaml text, keeping its comments and order. */
export function applySettingChanges(text: string, changes: readonly SettingChange[]): string {
  const doc = parseDocument(text);
  if (doc.errors.length > 0) throw new Error(`workspace.yaml cannot be parsed: ${doc.errors[0]?.message}`);
  for (const change of changes) {
    const path = yamlPath(change.key);
    if (!path) continue;
    if (change.value === undefined) {
      if (doc.hasIn(path)) doc.deleteIn(path);
      pruneEmpty(doc, path.slice(0, -1));
    } else {
      doc.setIn(path, change.value);
    }
  }
  return doc.toString();
}

function pruneEmpty(doc: ReturnType<typeof parseDocument>, path: string[]): void {
  for (let depth = path.length; depth > 0; depth--) {
    const parent = path.slice(0, depth);
    const node = doc.getIn(parent, true);
    if (!isMap(node) || node.items.length > 0) return;
    doc.deleteIn(parent);
  }
}

/** The workspace folder named by `cai.workspace.path`, resolved against the first open folder. */
export function configuredWorkspace(setting: unknown, firstFolder: string | undefined): string | undefined {
  if (typeof setting !== "string" || setting.trim() === "") return undefined;
  const path = setting.trim();
  if (isAbsolute(path)) return resolve(path);
  return firstFolder ? resolve(firstFolder, path) : undefined;
}
