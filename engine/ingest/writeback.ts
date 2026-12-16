// Write a note link made in the graph back to the note (03 · Front matter, D18): a primary
// DESCRIBES edge as `entity_id`, any other as a `related_entity_ids` entry. Only that key's line
// changes; the other front matter lines and the body stay byte for byte. The next vault check
// ingests the change, and the front matter then declares the link.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { readVaultConfig } from "../../connectors/vault/index.ts";
import { NOT_IN_EFFECT, type Store } from "../store/index.ts";
import { frontMatterClose } from "./parse.ts";

export type LinkRole = "primary" | "supporting";

export interface DeclareResult {
  outcome: "written" | "unchanged" | "skipped";
  /** The new note text when the outcome is written. */
  content?: string;
  reason?: string;
}

export interface WriteBackFinding {
  edge_id: string;
  path: string;
  to: string;
  role: LinkRole;
  outcome: DeclareResult["outcome"];
  reason?: string;
}

const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.trim()) : typeof v === "string" ? [v.trim()] : []);

/** Declare `entityId` in the note's front matter with `role`. Pure: text in, text out. */
export function declareLink(original: string, entityId: string, role: LinkRole): DeclareResult {
  const bom = original.startsWith("\uFEFF") ? "\uFEFF" : "";
  const text = original.slice(bom.length);
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const key = role === "primary" ? "entity_id" : "related_entity_ids";
  const line = role === "primary" ? `entity_id: ${entityId}` : `related_entity_ids: [${entityId}]`;
  const parts = text.split(/(\r?\n)/);
  const lines = parts.filter((_, i) => i % 2 === 0);
  const seps = parts.filter((_, i) => i % 2 === 1);
  const close = frontMatterClose(lines);
  if (close <= 0) {
    if (lines[0] !== undefined && /^---[ \t]*$/.test(lines[0])) return { outcome: "skipped", reason: "The front matter has no closing line." };
    return { outcome: "written", content: `${bom}---${eol}${line}${eol}---${eol}${text}` };
  }

  let fm: unknown;
  try {
    fm = parseYaml(lines.slice(1, close).join("\n"));
  } catch {
    return { outcome: "skipped", reason: "The front matter cannot be parsed." };
  }
  if (fm === null || fm === undefined) fm = {};
  if (typeof fm !== "object" || Array.isArray(fm)) return { outcome: "skipped", reason: "The front matter is not a list of keys and values." };
  const before = fm as Record<string, unknown>;
  const primary = typeof before.entity_id === "string" ? before.entity_id.trim() : "";
  const related = ids(before.related_entity_ids);

  const at = lines.findIndex((l, i) => i > 0 && i < close && new RegExp(`^${key}[ \\t]*:`).test(l));
  const insert = (index: number, value: string) => {
    lines.splice(index, 0, value);
    seps.splice(index, 0, eol);
  };
  let expected: unknown;
  if (role === "primary") {
    if (primary === entityId) return { outcome: "unchanged" };
    if (primary !== "") return { outcome: "skipped", reason: `entity_id already names ${primary}.` };
    if (at === -1) insert(close, line);
    else if (/^entity_id[ \t]*:[ \t]*(null|~)?[ \t]*$/.test(lines[at]!)) lines[at] = line;
    else return { outcome: "skipped", reason: "entity_id has a form this write does not change." };
    expected = entityId;
  } else {
    if (primary === entityId || related.includes(entityId)) return { outcome: "unchanged" };
    if (at === -1) insert(close, line);
    else {
      const rest = lines[at]!.slice(lines[at]!.indexOf(":") + 1);
      const flow = /^([ \t]*)\[(.*)\]([ \t]*(#.*)?)$/.exec(rest);
      if (flow) {
        const inner = flow[2]!.trim();
        lines[at] = `${lines[at]!.slice(0, lines[at]!.indexOf(":") + 1)}${flow[1]}[${inner === "" ? entityId : `${inner}, ${entityId}`}]${flow[3]}`;
      } else if (/^[ \t]*(null|~)?[ \t]*$/.test(rest)) {
        let last = -1;
        for (let i = at + 1; i < close && /^[ \t]*-[ \t]/.test(lines[i]!); i++) last = i;
        if (last === -1) lines[at] = line;
        else insert(last + 1, `${/^([ \t]*)-/.exec(lines[last]!)![1]}- ${entityId}`);
      } else return { outcome: "skipped", reason: "related_entity_ids has a form this write does not change." };
    }
    expected = [...(Array.isArray(before.related_entity_ids) ? (before.related_entity_ids as unknown[]) : []), entityId];
  }

  const content = bom + lines.map((l, i) => l + (seps[i] ?? "")).join("");
  // The other keys must parse to the same values; anything else leaves the note as it was.
  const newClose = frontMatterClose(lines);
  const after = parseYaml(lines.slice(1, newClose).join("\n")) as Record<string, unknown>;
  const want = { ...before, [key]: expected };
  const same = (a: Record<string, unknown>, b: Record<string, unknown>) =>
    Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
  if (!same(after, want)) return { outcome: "skipped", reason: "The changed front matter did not read back as expected." };
  return { outcome: "written", content };
}

/** The vault root, or undefined when the workspace has no readable vault connector. */
export function vaultRoot(workspaceDir: string): string | undefined {
  try {
    return readVaultConfig(workspaceDir).root;
  } catch {
    return undefined;
  }
}

/** Write each current core DESCRIBES edge in `edgeIds` back to its note. Other edges are passed over. */
export async function writeBackNoteLinks(store: Store, vaultRoot: string, edgeIds: readonly string[]): Promise<WriteBackFinding[]> {
  const findings: WriteBackFinding[] = [];
  for (const id of new Set(edgeIds)) {
    const edge = await store.graph.getEdge(id);
    if (!edge || edge.type !== "DESCRIBES" || edge.layer !== "core" || edge.valid_to !== null) continue;
    if (edge.status !== null && NOT_IN_EFFECT.includes(edge.status)) continue;
    const note = await store.graph.getNode(edge.from);
    const path = note?.kind === "note" && typeof note.props.path === "string" ? note.props.path : undefined;
    if (!path) continue;
    // A link with no role does not claim the note's one primary slot.
    const role: LinkRole = edge.props.role === "primary" ? "primary" : "supporting";
    const abs = join(vaultRoot, ...path.split("/"));
    let result: DeclareResult;
    try {
      result = declareLink(await readFile(abs, "utf8"), edge.to, role);
      if (result.content !== undefined) await writeFile(abs, result.content, "utf8");
    } catch (e) {
      result = { outcome: "skipped", reason: (e as Error).message };
    }
    findings.push({ edge_id: id, path, to: edge.to, role, outcome: result.outcome, ...(result.reason ? { reason: result.reason } : {}) });
  }
  return findings;
}
