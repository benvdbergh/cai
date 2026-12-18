// Write a note link made, moved or closed in the graph back to the note (03 · Front matter, D18): a
// primary DESCRIBES edge as `entity_id`, any other as a `related_entity_ids` entry, and a closed one's
// entity ID removed. Only the changed key lines change; the other front matter lines and the body stay
// byte for byte. The next vault check ingests the change, and the front matter then declares the links.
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

/** One change to a note's link keys: declare an entity with a role, or remove it from both keys. */
export type LinkEdit = { change: "declare"; to: string; role: LinkRole } | { change: "remove"; to: string };

export interface WriteBackFinding {
  edge_id: string;
  path: string;
  to: string;
  role: LinkRole;
  /** declare: the link is current; remove: the link was closed. */
  change: LinkEdit["change"];
  outcome: DeclareResult["outcome"];
  reason?: string;
}

type Outcome = Omit<DeclareResult, "content">;

const sameId = (entityId: string) => (x: unknown) => typeof x === "string" && x.trim() === entityId;

/** The scalar a flow item or a block item holds, or undefined when it is not a plain value. */
function itemValue(text: string): unknown {
  try {
    return parseYaml(text);
  } catch {
    return undefined;
  }
}

/**
 * Apply `edits` in order to the note's link keys. Pure: text in, text out, one outcome per edit. A
 * primary link that moves to another entity keeps the `entity_id` line in place. The other keys must
 * read back unchanged; otherwise no edit is written.
 */
export function editLinks(original: string, edits: readonly LinkEdit[]): { content?: string; results: Outcome[] } {
  const bom = original.startsWith("\uFEFF") ? "\uFEFF" : "";
  const text = original.slice(bom.length);
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const all = (outcome: Outcome) => ({ results: edits.map(() => ({ ...outcome })) });
  const parts = text.split(/(\r?\n)/);
  let lines = parts.filter((_, i) => i % 2 === 0);
  let seps = parts.filter((_, i) => i % 2 === 1);
  let close = frontMatterClose(lines);
  if (close <= 0) {
    if (lines[0] !== undefined && /^---[ \t]*$/.test(lines[0])) return all({ outcome: "skipped", reason: "The front matter has no closing line." });
    if (!edits.some((e) => e.change === "declare")) return all({ outcome: "unchanged" });
    // A note without front matter gains a block that holds only the link keys.
    lines.unshift("---", "---");
    seps.unshift(eol, eol);
    close = 1;
  }

  let fm: unknown;
  try {
    fm = parseYaml(lines.slice(1, close).join("\n"));
  } catch {
    return all({ outcome: "skipped", reason: "The front matter cannot be parsed." });
  }
  if (fm === null || fm === undefined) fm = {};
  if (typeof fm !== "object" || Array.isArray(fm)) return all({ outcome: "skipped", reason: "The front matter is not a list of keys and values." });
  const before = fm as Record<string, unknown>;
  const want: Record<string, unknown> = { ...before };
  let primary = typeof before.entity_id === "string" ? before.entity_id.trim() : "";
  const raw = before.related_entity_ids;
  let related: unknown[] = Array.isArray(raw) ? [...(raw as unknown[])] : typeof raw === "string" ? [raw] : [];
  // An entity_id line this call emptied: it goes unless a later edit fills it.
  let emptied = false;

  const keyLine = (key: string) => lines.findIndex((l, i) => i > 0 && i < close && new RegExp(`^${key}[ \\t]*:`).test(l));
  const insert = (index: number, value: string) => {
    lines.splice(index, 0, value);
    seps.splice(index, 0, eol);
    if (index <= close) close++;
  };
  const drop = (index: number) => {
    lines.splice(index, 1);
    seps.splice(index, 1);
    if (index < close) close--;
  };
  const items = (at: number) => {
    let last = at;
    while (last + 1 < close && /^[ \t]*-[ \t]/.test(lines[last + 1]!)) last++;
    return last;
  };

  // Each step returns a reason when the key has a form this write does not change.
  const setPrimary = (entityId: string): string | undefined => {
    const at = keyLine("entity_id");
    if (at === -1) insert(close, `entity_id: ${entityId}`);
    else if (/^entity_id[ \t]*:[ \t]*(null|~)?[ \t]*$/.test(lines[at]!)) lines[at] = `entity_id: ${entityId}`;
    else return "entity_id has a form this write does not change.";
    primary = entityId;
    emptied = false;
    want.entity_id = entityId;
    return undefined;
  };
  const clearPrimary = (): string | undefined => {
    const at = keyLine("entity_id");
    if (at === -1) return "entity_id has a form this write does not change.";
    lines[at] = "entity_id:";
    primary = "";
    emptied = true;
    delete want.entity_id;
    return undefined;
  };
  const addRelated = (entityId: string): string | undefined => {
    const at = keyLine("related_entity_ids");
    if (at === -1) insert(close, `related_entity_ids: [${entityId}]`);
    else {
      const rest = lines[at]!.slice(lines[at]!.indexOf(":") + 1);
      const flow = /^([ \t]*)\[(.*)\]([ \t]*(#.*)?)$/.exec(rest);
      if (flow) {
        const inner = flow[2]!.trim();
        lines[at] = `${lines[at]!.slice(0, lines[at]!.indexOf(":") + 1)}${flow[1]}[${inner === "" ? entityId : `${inner}, ${entityId}`}]${flow[3]}`;
      } else if (/^[ \t]*(null|~)?[ \t]*$/.test(rest)) {
        const last = items(at);
        if (last === at) lines[at] = `related_entity_ids: [${entityId}]`;
        else insert(last + 1, `${/^([ \t]*)-/.exec(lines[last]!)![1]}- ${entityId}`);
      } else return "related_entity_ids has a form this write does not change.";
    }
    related = [...related, entityId];
    want.related_entity_ids = related;
    return undefined;
  };
  const removeRelated = (entityId: string): string | undefined => {
    const at = keyLine("related_entity_ids");
    if (at === -1) return "related_entity_ids has a form this write does not change.";
    const key = lines[at]!.slice(0, lines[at]!.indexOf(":") + 1);
    const rest = lines[at]!.slice(key.length);
    const flow = /^([ \t]*)\[(.*)\]([ \t]*(#.*)?)$/.exec(rest);
    const named = sameId(entityId);
    if (flow) {
      const kept = flow[2]!
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s !== "" && !named(itemValue(s)));
      lines[at] = `${key}${flow[1]}[${kept.join(", ")}]${flow[3]}`;
    } else if (/^[ \t]*(null|~)?[ \t]*$/.test(rest)) {
      const last = items(at);
      for (let i = last; i > at; i--) {
        const value = itemValue(lines[i]!.trim());
        if (Array.isArray(value) && named(value[0])) drop(i);
      }
      if (items(at) === at) lines[at] = `${key} []`;
    } else if (named(itemValue(rest.replace(/[ \t]#.*$/, "").trim()))) lines[at] = `${key} []`;
    else return "related_entity_ids has a form this write does not change.";
    related = related.filter((x) => !named(x));
    want.related_entity_ids = related;
    return undefined;
  };

  const results = edits.map((edit): Outcome => {
    const id = edit.to;
    const held = () => primary === id;
    const listed = () => related.some(sameId(id));
    const saved = { lines: [...lines], seps: [...seps], close, primary, related, emptied, want: { ...want } };
    const skip = (reason: string): Outcome => {
      ({ lines, seps, close, primary, related, emptied } = saved);
      for (const k of Object.keys(want)) delete want[k];
      Object.assign(want, saved.want);
      return { outcome: "skipped", reason };
    };
    let reason: string | undefined;
    if (edit.change === "remove") {
      if (!held() && !listed()) return { outcome: "unchanged" };
      if (held()) reason = clearPrimary();
      if (!reason && listed()) reason = removeRelated(id);
    } else if (edit.role === "primary") {
      if (primary !== "" && !held()) return { outcome: "skipped", reason: `entity_id already names ${primary}.` };
      if (held() && !listed()) return { outcome: "unchanged" };
      if (!held()) reason = setPrimary(id);
      // The ID moves to entity_id: it is declared once.
      if (!reason && listed()) reason = removeRelated(id);
    } else {
      if (!held() && listed()) return { outcome: "unchanged" };
      // The ID moves to related_entity_ids: it is declared once.
      if (held()) reason = clearPrimary();
      if (!reason && !listed()) reason = addRelated(id);
    }
    return reason ? skip(reason) : { outcome: "written" };
  });
  if (!results.some((r) => r.outcome === "written")) return { results };

  if (emptied) {
    const at = keyLine("entity_id");
    if (at !== -1 && /^entity_id:$/.test(lines[at]!)) drop(at);
  }
  const content = bom + lines.map((l, i) => l + (seps[i] ?? "")).join("");
  // The other keys must parse to the same values; anything else leaves the note as it was.
  let after: unknown;
  try {
    after = parseYaml(lines.slice(1, frontMatterClose(lines)).join("\n")) ?? {};
  } catch {
    after = undefined;
  }
  const same = (a: Record<string, unknown>, b: Record<string, unknown>) =>
    Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
  if (typeof after !== "object" || after === null || !same(after as Record<string, unknown>, want)) {
    return { results: results.map((r) => (r.outcome === "written" ? { outcome: "skipped", reason: "The changed front matter did not read back as expected." } : r)) };
  }
  return { content, results };
}

/** Declare `entityId` in the note's front matter with `role`. An ID under the other key moves. Pure. */
export function declareLink(original: string, entityId: string, role: LinkRole): DeclareResult {
  const { content, results } = editLinks(original, [{ change: "declare", to: entityId, role }]);
  return { ...results[0]!, ...(results[0]!.outcome === "written" ? { content } : {}) };
}

/** Remove `entityId` from `entity_id` and `related_entity_ids`. Pure. */
export function undeclareLink(original: string, entityId: string): DeclareResult {
  const { content, results } = editLinks(original, [{ change: "remove", to: entityId }]);
  return { ...results[0]!, ...(results[0]!.outcome === "written" ? { content } : {}) };
}

/** The vault root, or undefined when the workspace has no readable vault connector. */
export function vaultRoot(workspaceDir: string): string | undefined {
  try {
    return readVaultConfig(workspaceDir).root;
  } catch {
    return undefined;
  }
}

/**
 * Write each core DESCRIBES edge in `edgeIds` back to its note: a current, in-effect edge is declared,
 * and a closed one is removed unless another current link from the note to that entity remains. Each
 * note is read and written once, its removals first, so a moved primary link frees `entity_id` for
 * its new entity. Proposals, rejected and superseded edges, and other edges are passed over.
 */
export async function writeBackNoteLinks(store: Store, vaultRoot: string, edgeIds: readonly string[]): Promise<WriteBackFinding[]> {
  type Planned = { edge_id: string; to: string; role: LinkRole; change: LinkEdit["change"] };
  const byNote = new Map<string, { path: string; planned: Planned[] }>();
  const findings: WriteBackFinding[] = [];
  for (const id of new Set(edgeIds)) {
    const edge = await store.graph.getEdge(id);
    if (!edge || edge.type !== "DESCRIBES" || edge.layer !== "core") continue;
    if (edge.status !== null && NOT_IN_EFFECT.includes(edge.status)) continue;
    const note = await store.graph.getNode(edge.from);
    const path = note?.kind === "note" && typeof note.props.path === "string" ? note.props.path : undefined;
    if (!path) continue;
    // A link with no role does not claim the note's one primary slot.
    const role: LinkRole = edge.props.role === "primary" ? "primary" : "supporting";
    const change = edge.valid_to === null ? "declare" : "remove";
    if (change === "remove") {
      const others = await store.graph.findEdges({ from: edge.from, to: edge.to, type: "DESCRIBES", layer: "core", current: true });
      if (others.some((e) => e.id !== id)) {
        findings.push({ edge_id: id, path, to: edge.to, role, change, outcome: "unchanged", reason: `Another current link from the note to ${edge.to} remains.` });
        continue;
      }
    }
    const entry = byNote.get(edge.from) ?? { path, planned: [] };
    entry.planned.push({ edge_id: id, to: edge.to, role, change });
    byNote.set(edge.from, entry);
  }
  for (const { path, planned } of byNote.values()) {
    const ordered = [...planned.filter((p) => p.change === "remove"), ...planned.filter((p) => p.change === "declare")];
    const edits = ordered.map((p): LinkEdit => (p.change === "remove" ? { change: "remove", to: p.to } : { change: "declare", to: p.to, role: p.role }));
    const abs = join(vaultRoot, ...path.split("/"));
    let results: Outcome[];
    try {
      const edited = editLinks(await readFile(abs, "utf8"), edits);
      if (edited.content !== undefined) await writeFile(abs, edited.content, "utf8");
      results = edited.results;
    } catch (e) {
      results = edits.map(() => ({ outcome: "skipped", reason: (e as Error).message }));
    }
    ordered.forEach((p, i) => findings.push({ ...p, path, outcome: results[i]!.outcome, ...(results[i]!.reason ? { reason: results[i]!.reason } : {}) }));
  }
  return findings;
}
