// Review item panel model (FEAT-059, FEAT-064). Turns one queue item into its change set, the accept
// and reject outcomes and the confidence bar that the panel draws. Pure: no React, no caid calls.
import {
  domainTitle,
  EMPTY_LABELS,
  toEdgeView,
  toNodeView,
  type ChangeEdge,
  type ChangeNode,
  type ChangeSet,
  type ChangeTone,
  type ModelLabels,
  type ProposedValue,
} from "../../graph/index.ts";
import type { ReviewItem, ReviewNodeRef } from "./fixture.ts";

/** The list row glyph's colors. add: written on accept. del: removed or retired. chg: changed. ctx: unchanged. pick: a choice. */
export type Tone = "add" | "del" | "chg" | "ctx" | "pick";

export interface Follow {
  from: string;
  to: string;
  relation: string;
  other: string;
}

export interface ConfidenceBar {
  label: "Confidence" | "Similarity";
  value: number;
  previous: number | null;
  /** Where accept takes the value, or null. */
  after: number | null;
  band: string;
  marks: { at: number; label: string }[];
}

export interface PanelModel {
  kindLabel: string;
  title: string;
  meta: string | null;
  change: ChangeSet;
  follows: Follow[];
  chips: string[];
  acceptHead: string;
  onAccept: string[];
  rejectHead: string;
  onReject: string[];
  confidence: ConfidenceBar | null;
  /** Evidence count and, for a promotion, the minimum it needs. */
  evidenceText: string;
  evidenceMet: boolean;
}

export interface PanelContext {
  /** The strength or relevance a reader treats as enough (`minimum_confidence.*`, FEAT-070), and the classifier's `sure_score` for notes. */
  trusted: number;
  /** The classifier's `min_type_score`: only marks note items, whose number is a classifier score. */
  floor: number;
  /** Type name → domain id, from GET /model. */
  typeDomains: Record<string, string>;
  /** The domain the user picked for a note, or "" when none. */
  chosenDomain: string;
  /** Type labels and domain titles from GET /model (AC-064.9). */
  labels?: ModelLabels;
  /** Now, for "2 days ago". */
  now?: Date;
  /** The open edge proposals that rejecting this node proposal also rejects (AC-073.16). */
  cascade?: number;
}

/** Default `promotion.min_evidence` (03 · Working layer). GET /workspace does not return it. */
export const PROMOTION_MIN_EVIDENCE = 2;

function text(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

function rec(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function nodeOf(item: ReviewItem, id: string | undefined): ReviewNodeRef | undefined {
  return id ? (item.nodes ?? []).find((n) => n.id === id) : undefined;
}

/** A node of the change: `row` is a node row as caid names it, `key` its place in the drawing. */
function changeNode(row: Record<string, unknown>, labels: ModelLabels, change: ChangeTone, extra: Partial<ChangeNode> & { ref: string | null }): ChangeNode {
  return { ...toNodeView(row, labels, change), ...extra };
}

/** The node `id` names, by the item's node reference. Falls back to the bare ID (AC-059.16). */
function refNode(item: ReviewItem, id: string | undefined, key: string, change: ChangeTone, labels: ModelLabels): ChangeNode {
  if (!id) return changeNode({ id: key, title: "Unknown node" }, labels, change, { ref: null });
  const ref = nodeOf(item, id);
  return changeNode({ ...(ref ?? {}), id }, labels, change, { ref: id });
}

/** The same graph node can stand twice in one drawing, such as both ends of a self edge: each needs its own key. */
function apart(node: ChangeNode, taken: readonly ChangeNode[]): ChangeNode {
  return taken.some((other) => other.id === node.id) ? { ...node, id: `${node.id}#${taken.length}` } : node;
}

/** The two ends of an edge proposal and the edge between them. */
function endsAnd(item: ReviewItem, from: string | undefined, to: string | undefined, labels: ModelLabels, edge: (a: string, b: string) => ChangeEdge): ChangeSet {
  const a = refNode(item, from, "from", "unchanged", labels);
  const b = apart(refNode(item, to, "to", "unchanged", labels), [a]);
  return { nodes: [a, b], edges: [edge(a.id, b.id)] };
}

function changeEdge(id: string, relation: string, from: string, to: string, change: ChangeTone, labels: ModelLabels, extra: Partial<ChangeEdge> = {}): ChangeEdge {
  return { ...toEdgeView({ id, type: relation, from, to }, labels, change), ...extra };
}

function values(rows: [string, string | undefined][]): ProposedValue[] {
  return rows.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}

function titleOf(item: ReviewItem, id: string | undefined): string {
  return nodeOf(item, id)?.title ?? id ?? "";
}

export function ago(iso: string | null | undefined, now = new Date()): string | null {
  if (!iso) return null;
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return null;
  const minutes = Math.max(0, Math.round((now.getTime() - at) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

function metaLine(item: ReviewItem, now?: Date): string | null {
  const by = text(item.proposed_by) ?? text(item.proposal?.by);
  const when = ago(item.recorded_at, now);
  const parts = [by ? `Proposed by ${by}` : null, when].filter((v): v is string => v !== null);
  return parts.length > 0 ? parts.join(" · ") : null;
}

const fix2 = (v: number) => v.toFixed(2);
const atConf = (v: number | null) => (v === null ? "unrated" : `at confidence ${fix2(v)}`);
/** Items whose number is a classifier score, not a confidence (FEAT-070). */
const NOTE_ITEM_KINDS = new Set<string>(["ambiguous", "unclassified", "unlinked_note"]);

/** Notes carry a classifier score with two marks; edges and nodes carry a strength or relevance with one minimum (FEAT-070). */
function band(value: number, ctx: PanelContext, classifier: boolean): string {
  if (!classifier) return value < ctx.trusted ? "below minimum" : "meets minimum";
  if (value < ctx.floor) return "below type score";
  if (value < ctx.trusted) return "needs review";
  return "sure";
}

export function candidates(item: ReviewItem): { domain: string; confidence: number | null }[] {
  const raw = item.proposal?.candidates;
  const rows: { domain: string; confidence: number | null }[] = [];
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      const row = rec(entry);
      const domain = text(row?.domain);
      if (domain && typeof row?.confidence === "number") rows.push({ domain, confidence: row.confidence });
    }
  }
  const own = text(item.proposal?.domain);
  if (own && !rows.some((row) => row.domain === own)) rows.unshift({ domain: own, confidence: null });
  return rows;
}

/** The note and each candidate domain as a choice; the chosen domain's link is added on accept (AC-059.12). */
function noteChange(item: ReviewItem, note: ChangeNode, chosen: string, labels: ModelLabels): ChangeSet {
  const rows = candidates(item);
  if (chosen !== "" && !rows.some((row) => row.domain === chosen)) rows.push({ domain: chosen, confidence: null });
  const nodes: ChangeNode[] = [note];
  const edges: ChangeEdge[] = [];
  for (const row of rows) {
    const on = row.domain === chosen;
    const key = `domain:${row.domain}`;
    const title = domainTitle(row.domain, labels);
    nodes.push({ ...changeNode({ id: key, title, type_label: "Domain", domain: row.domain }, labels, "unchanged", { ref: null }), pick: row.domain, chosen: on });
    edges.push(
      changeEdge(`${note.id}->${key}`, on ? "assign" : "candidate", note.id, key, on ? "added" : "unchanged", labels, {
        ...(on ? {} : { status: "proposed" }),
        confidence: row.confidence,
        ...(row.confidence !== null ? { note: fix2(row.confidence) } : {}),
      }),
    );
  }
  return { nodes, edges };
}

/** The `+ file: name` lines of a model proposal, then the version line (AC-038.2). */
export function modelFileLines(item: ReviewItem): string[] {
  const lines: string[] = [];
  const groups: [string, string, string][] = [
    ["domains", "id", "model/domains.yaml"],
    ["types", "name", "model/types.yaml"],
    ["relations", "type", "model/relations.yaml"],
  ];
  for (const [key, field, file] of groups) {
    const raw = item.proposal?.[key];
    if (!Array.isArray(raw)) continue;
    for (const entry of raw) {
      const row = rec(entry);
      if (row?.action !== "add") continue;
      const name = text(row[field]);
      if (name) lines.push(`+ ${file}: ${name}`);
    }
  }
  if (lines.length === 0) {
    const id = text(item.proposal?.id);
    lines.push(id ? `~ Proposal ${id}.` : "~ Model proposal.");
  }
  lines.push("~ The model version increases by one.");
  return lines;
}

function added(item: ReviewItem, key: string): Record<string, unknown>[] {
  const raw = item.proposal?.[key];
  return Array.isArray(raw) ? raw.map(rec).filter((row): row is Record<string, unknown> => row !== null && row.action === "add") : [];
}

function names(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value]).map(text).filter((v): v is string => v !== undefined);
}

/** Every new domain, type and relation of a model proposal, with the existing types they join (AC-064.4). */
function modelChange(item: ReviewItem, ctx: PanelContext, labels: ModelLabels): { change: ChangeSet; title: string } {
  const types = added(item, "types");
  const relations = added(item, "relations");
  const domains = added(item, "domains");
  const nodes = new Map<string, ChangeNode>();
  for (const d of domains) {
    const id = text(d.id);
    if (!id) continue;
    const key = `domain:${id}`;
    const title = text(d.title) ?? id;
    nodes.set(key, changeNode({ id: key, title, type_label: "Domain", domain: id }, labels, "added", { ref: null, proposed: values([["Domain", id], ["Title", text(d.title)], ["Root", text(d.root)]]) }));
  }
  for (const t of types) {
    const name = text(t.name);
    if (!name) continue;
    const domain = text(t.domain) ?? null;
    nodes.set(
      `type:${name}`,
      changeNode({ id: `type:${name}`, title: text(t.label) ?? name, type_label: "Type", domain }, labels, "added", {
        ref: null,
        proposed: values([["Type", name], ["Label", text(t.label)], ["Prefix", text(t.prefix)], ["Domain", domain ? domainTitle(domain, labels) : undefined]]),
      }),
    );
  }
  const typeKey = (name: string): string => {
    const key = `type:${name}`;
    if (!nodes.has(key)) {
      const domain = ctx.typeDomains[name] ?? null;
      nodes.set(key, changeNode({ id: key, title: labels.typeLabels.get(name) ?? name, type_label: "Type", domain }, labels, "unchanged", { ref: null }));
    }
    return key;
  };
  const edges: ChangeEdge[] = [];
  for (const relation of relations) {
    const type = text(relation.type) ?? "relation";
    for (const from of names(relation.from)) {
      for (const to of names(relation.to)) {
        const a = typeKey(from);
        const b = typeKey(to);
        edges.push(changeEdge(`${type}:${from}->${to}`, type, a, b, "added", labels, text(relation.vocabulary) ? { term: text(relation.vocabulary)!, note: text(relation.vocabulary) } : {}));
      }
    }
  }
  // Each relation's start type first, so that one relation draws as a pair and several from one type as a fan.
  const starts = new Set(edges.map((edge) => edge.from));
  const ordered = [...nodes.values()].sort((a, b) => Number(starts.has(b.id)) - Number(starts.has(a.id)));
  const relation = relations[0];
  const firstType = types[0] ? text(types[0].name) : undefined;
  const title = firstType
    ? `Add type ${firstType}${text(types[0]?.domain) ? ` to ${text(types[0]?.domain)}` : ""}`
    : relation && text(relation.type)
      ? `Add relation ${text(relation.type)}`
      : domains[0] && text(domains[0].id)
        ? `Add domain ${text(domains[0].id)}`
        : (item.title ?? "Change the model");
  if (ordered.length === 0) {
    const id = text(item.proposal?.id);
    ordered.push(changeNode({ id: "model", title: item.title ?? "Model proposal", type_label: "Model" }, labels, "changed", { ref: null, proposed: values([["Proposal", id]]) }));
  }
  return { title, change: { nodes: ordered, edges } };
}

/** Build the panel for one queue item. */
function shown(v: unknown): string {
  if (v === null || v === undefined || v === "") return "none";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : fix2(v);
  return typeof v === "string" ? v : JSON.stringify(v);
}

/** One line per value a node proposal changes, such as `title: Old → New` (FEAT-060, FEAT-061). */
export function nodeChanges(orig: Record<string, unknown>, proposed: Record<string, unknown>): string[] {
  const lines: string[] = [];
  for (const key of ["title", "summary", "state", "confidence"]) {
    if (key in proposed && shown(orig[key]) !== shown(proposed[key])) lines.push(`${key}: ${shown(orig[key])} → ${shown(proposed[key])}`);
  }
  const before = rec(orig.props) ?? {};
  const after = rec(proposed.props) ?? {};
  for (const key of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
    if (shown(before[key]) !== shown(after[key])) lines.push(`${key}: ${shown(before[key])} → ${shown(after[key])}`);
  }
  return lines;
}

export function panelFor(item: ReviewItem, ctx: PanelContext): PanelModel {
  const p = item.proposal ?? {};
  const meta = metaLine(item, ctx.now);
  const labels = ctx.labels ?? EMPTY_LABELS;
  const ownTitle = item.title ?? titleOf(item, item.target_id);
  /** The working item a promotion or a merge archives. */
  const working = () =>
    changeNode({ ...(nodeOf(item, item.target_id) ?? {}), id: item.target_id, title: ownTitle, layer: "working", status: "archived" }, labels, "removed", { ref: item.target_id });
  let kindLabel = "";
  let title = "";
  let change: ChangeSet;
  let follows: Follow[] = [];
  let chips: string[] = [];
  let acceptHead = "Accept";
  let onAccept: string[] = [];
  let rejectHead = "Reject";
  let onReject: string[] = [];
  let after: number | null = null;
  let label: ConfidenceBar["label"] = "Confidence";

  if (item.kind === "edge") {
    const relation = text(p.type) ?? "edge";
    const from = text(p.from);
    const to = text(p.to);
    const fromRef = nodeOf(item, from);
    const toRef = nodeOf(item, to);
    const conf = item.confidence !== null ? fix2(item.confidence) : "not rated";
    // FEAT-060: accept applies the proposal's own confidence.
    after = item.confidence;
    chips = fromRef?.domain && toRef?.domain ? [`${fromRef.domain} → ${toRef.domain}`] : [];
    if (item.cross_domain) chips.push("cross-domain");
    if (text(p.vocabulary)) chips.push(text(p.vocabulary)!);
    const orig = rec(item.original);
    const noteLink = relation === "DESCRIBES";
    const oldRole = text(orig?.role);
    const newRole = text(p.role);
    if (p.retire === true) {
      // FEAT-072: the original edge closes and nothing replaces it.
      const originalId = text(orig?.id) ?? text(p.proposes) ?? item.target_id;
      kindLabel = noteLink ? "Retire link" : "Retire edge";
      title = from && to ? `Retire ${titleOf(item, from)} ${relation} ${titleOf(item, to)}` : `Retire ${relation}`;
      change = endsAnd(item, from, to, labels, (a, b) => changeEdge(originalId, relation, a, b, "removed", labels, { note: "retired, no successor", confidence: item.confidence }));
      onAccept = [
        "The edge closes, the engine stamps valid_to",
        "No edge replaces it; its earlier versions stay",
        noteLink ? `The note's front matter no longer declares ${titleOf(item, to)}` : "Front matter stays unchanged",
      ];
      onReject = ["Kept as rejected", "The edge stays current"];
    } else if (noteLink && oldRole && newRole && oldRole !== newRole) {
      // FEAT-072: the link keeps its ID and takes the new role.
      kindLabel = "Change role";
      title = from && to ? `Make ${titleOf(item, to)} a ${newRole} entity of ${titleOf(item, from)}` : `Change the role to ${newRole}`;
      change = endsAnd(item, from, to, labels, (a, b) =>
        changeEdge(text(orig?.id) ?? item.target_id, relation, a, b, "changed", labels, { confidence: item.confidence, note: `role: ${oldRole} → ${newRole}` }),
      );
      onAccept = [
        `The link's role becomes ${newRole}`,
        "The old values are kept as a previous version",
        `The note's front matter declares ${titleOf(item, to)} under ${newRole === "primary" ? "entity_id" : "related_entity_ids"}`,
      ];
      onReject = ["Kept as rejected", `The link stays ${oldRole}`];
    } else if (item.replaces || text(p.supersedes)) {
      const old = item.replaces;
      kindLabel = "Supersede";
      const oldTo = old ? titleOf(item, old.to) : (text(p.supersedes) ?? "");
      title = old && old.from === from ? `Move ${titleOf(item, from)} from ${oldTo} to ${titleOf(item, to)}` : `Replace ${relation} with ${titleOf(item, from)} ${relation} ${titleOf(item, to)}`;
      const a = refNode(item, from, "from", "unchanged", labels);
      const oldFrom = old && old.from !== from ? apart(refNode(item, old.from, "old-from", "unchanged", labels), [a]) : a;
      const oldEnd = old
        ? apart(refNode(item, old.to, "old-to", "unchanged", labels), [a, oldFrom])
        : changeNode({ id: "retired", title: text(p.supersedes) ?? "old edge", type_label: "Current edge" }, labels, "removed", { ref: null });
      const newEnd = apart(refNode(item, to, "to", "unchanged", labels), [a, oldFrom, oldEnd]);
      change = {
        nodes: [a, ...(oldFrom === a ? [] : [oldFrom]), oldEnd, newEnd],
        edges: [
          changeEdge(old?.id ?? text(p.supersedes) ?? "retired-edge", old?.type ?? relation, oldFrom.id, oldEnd.id, "removed", labels, { note: "retires" }),
          changeEdge(item.target_id, relation, a.id, newEnd.id, "added", labels, { status: "proposed", confidence: item.confidence }),
        ],
      };
      chips.unshift("cardinality one");
      onAccept = [`The new edge becomes current ${atConf(item.confidence)}`, "The old edge closes, the engine stamps valid_to", "Front matter stays unchanged"];
      onReject = ["Kept as rejected; it won't be suggested again", "Old edge stays current"];
      acceptHead = "Accept";
    } else if (item.previous_confidence !== null && item.previous_confidence !== undefined) {
      kindLabel = "Edge confidence";
      title = from && to ? `Confirm ${titleOf(item, from)} ${relation} ${titleOf(item, to)}` : (item.title ?? `Confirm ${relation}`);
      change = endsAnd(item, from, to, labels, (a, b) =>
        changeEdge(item.target_id, relation, a, b, "changed", labels, { confidence: item.confidence, note: `${fix2(item.previous_confidence!)} → ${conf}` }),
      );
      onAccept = [`The edge's confidence becomes ${conf}`, "The old values are kept as a previous version", "Front matter stays unchanged"];
      onReject = ["Kept as rejected; it won't be suggested again", "The edge stays as it is"];
    } else {
      kindLabel = "New edge";
      title = from && to ? `Add ${titleOf(item, from)} ${relation} ${titleOf(item, to)}` : (item.title ?? `Add ${relation}`);
      change = endsAnd(item, from, to, labels, (a, b) => changeEdge(item.target_id, relation, a, b, "added", labels, { status: "proposed", confidence: item.confidence }));
      onAccept = [`The write goes to the graph ${atConf(item.confidence)}`, "Front matter stays unchanged"];
      onReject = ["Kept as rejected; it won't be suggested again"];
    }
  } else if (item.kind === "node") {
    const orig = rec(item.original);
    const type = text(p.type) ?? "node";
    const name = text(p.title) ?? item.title ?? item.target_id;
    const conf = item.confidence !== null ? fix2(item.confidence) : "not rated";
    after = item.confidence;
    if (orig) {
      kindLabel = "Node change";
      const was = text(orig.title) ?? name;
      title = was === name ? `Change ${name}` : `Rename ${was} to ${name}`;
      const id = text(orig.id) ?? item.target_id;
      change = { nodes: [changeNode({ ...orig, ...p, id, title: name, type }, labels, "changed", { ref: id })], edges: [] };
      const changes = nodeChanges(orig, p);
      onAccept = [...(changes.length > 0 ? changes : ["No values change"]), "The node keeps its ID", "The old values are kept as a previous version"];
      onReject = ["Kept as rejected; it won't be suggested again", "The node stays as it is"];
    } else {
      kindLabel = "New node";
      title = `Add ${type} ${name}`;
      const domain = text(p.domain);
      const props = Object.entries(rec(p.props) ?? {}).map(([key, value]): [string, string] => [key, shown(value)]);
      const proposed = values([
        ["Type", labels.typeLabels.get(type) ?? type],
        ["Domain", domain ? domainTitle(domain, labels) : undefined],
        ["State", text(p.state)],
        ["Confidence", conf],
        ["Summary", text(p.summary)],
        ...props,
      ]);
      change = { nodes: [changeNode({ ...p, id: `new:${item.target_id}`, title: name, type, status: "proposed" }, labels, "added", { ref: null, proposed })], edges: [] };
      onAccept = [`The node is written to the graph ${atConf(item.confidence)}`];
      onReject = ["Kept as rejected; it won't be suggested again"];
    }
    if (ctx.cascade) onReject.push(`${ctx.cascade} open ${ctx.cascade === 1 ? "edge proposal" : "edge proposals"} of its batch that name it ${ctx.cascade === 1 ? "is" : "are"} rejected too`);
    if (text(p.state) === "target") chips.push("target");
  } else if (item.kind === "promotion") {
    const type = text(p.type) ?? "entity";
    const domain = text(p.domain) ?? ctx.typeDomains[type];
    const target = p.state === "target";
    kindLabel = "New node";
    title = `Create ${type}: ${item.title ?? item.target_id}`;
    const a = working();
    const b = changeNode({ id: "new", title: ownTitle, type, domain: domain ?? null, state: target ? "target" : "baseline" }, labels, "added", {
      ref: null,
      proposed: values([
        ["Type", labels.typeLabels.get(type) ?? type],
        ["Domain", domain ? domainTitle(domain, labels) : undefined],
        ["State", target ? "target" : "baseline"],
        ["ID", "assigned on accept"],
      ]),
    });
    change = { nodes: [a, b], edges: [changeEdge("promote", "promote", a.id, b.id, "added", labels)] };
    chips = [domain ? `domain ${domain}` : "", target ? "target" : "baseline"].filter(Boolean);
    acceptHead = "Promote";
    onAccept = [`Core ${type} created`, "Working item archived"];
    onReject = ["Stays in working memory", "Returns only when evidence grows"];
  } else if (item.kind === "merge") {
    const into = text(p.into);
    kindLabel = "Merge";
    title = `Merge ${item.title ?? item.target_id} into ${titleOf(item, into)}`;
    const moving = item.follows ?? [];
    const a = working();
    const b = apart(refNode(item, into, "into", "changed", labels), [a]);
    const others = new Map<string, ChangeNode>();
    const edges = [changeEdge("merge", "merge into", a.id, b.id, "changed", labels)];
    moving.forEach((f, index) => {
      const other = others.get(f.other) ?? apart(refNode(item, f.other, `other-${index}`, "unchanged", labels), [a, b]);
      others.set(f.other, other);
      const [start, end] = f.direction === "in" ? [other.id, b.id] : [b.id, other.id];
      edges.push(changeEdge(f.id || `follow-${index}`, f.relation, start, end, "added", labels, { note: `moves from ${ownTitle}` }));
    });
    change = { nodes: [a, b, ...others.values()], edges };
    follows = moving.map((f) => ({ from: item.title ?? item.target_id, to: titleOf(item, into), relation: f.relation, other: titleOf(item, f.other) }));
    const domain = nodeOf(item, into)?.domain;
    chips = domain ? [`domain ${domain}`] : [];
    acceptHead = "Merge";
    onAccept = [`${item.title ?? item.target_id} becomes an alias`, ...(moving.length > 0 ? [`${moving.length} ${moving.length === 1 ? "edge moves" : "edges move"}`] : []), "Working item archived"];
    onReject = ["Both stay separate", "Proposal cleared"];
    label = "Similarity";
  } else if (item.kind === "realization") {
    const ref = nodeOf(item, item.target_id);
    kindLabel = "Realization";
    title = `Mark ${ref?.title ?? item.title ?? item.target_id} as live`;
    const row = { ...(ref ?? {}), title: ref?.title ?? ownTitle };
    const before = changeNode({ ...row, id: `${item.target_id}#target`, state: "target" }, labels, "changed", { ref: item.target_id });
    const now = changeNode({ ...row, id: item.target_id, state: "baseline" }, labels, "changed", { ref: item.target_id });
    change = { nodes: [before, now], edges: [changeEdge("realize", "realize", before.id, now.id, "changed", labels)] };
    chips = [ref?.domain ? `domain ${ref.domain}` : "", "target → baseline"].filter(Boolean);
    acceptHead = "Confirm";
    onAccept = ["State target → baseline", "The engine stamps valid_from"];
    onReject = ["Stays target", "Candidate cleared"];
  } else if (item.kind === "model_proposal") {
    const built = modelChange(item, ctx, labels);
    kindLabel = "Model proposal";
    title = built.title;
    change = built.change;
    chips = typeof p.version === "number" ? [`model version ${p.version - 1} → ${p.version}`] : [];
    acceptHead = "Apply";
    onAccept = ["Model files written", "Model version goes up by one"];
    onReject = ["Model unchanged", "Proposal kept as rejected"];
  } else {
    const name = item.title ?? item.path ?? item.target_id;
    kindLabel = item.kind === "ambiguous" ? "Classification" : item.kind === "unclassified" ? "Unclassified" : "Unlinked note";
    title = item.kind === "ambiguous" ? `Pick a domain for ${name}` : item.kind === "unclassified" ? `Classify ${name}` : `Link or classify ${name}`;
    const note = changeNode({ id: item.target_id, title: name, kind: "note" }, labels, ctx.chosenDomain !== "" ? "changed" : "unchanged", { ref: item.target_id });
    change = noteChange(item, note, ctx.chosenDomain, labels);
    chips = [text(p.type) ? `type ${text(p.type)}` : "", item.kind === "unclassified" && item.confidence !== null && item.confidence < ctx.floor ? `below type score ${fix2(ctx.floor)}` : ""].filter(Boolean);
    acceptHead = item.kind === "unclassified" ? "Classify" : item.kind === "ambiguous" ? "Assign" : "Reassign";
    onAccept = [ctx.chosenDomain !== "" ? `Domain ${ctx.chosenDomain} written on the note` : "Domain written on the note", "File unchanged"];
    if (item.kind === "unlinked_note") {
      rejectHead = "Ignore";
      onReject = ["From the Inbox, not here", "Linking happens in the note"];
    } else {
      onReject = ["Classification cleared", "Note stays unlinked"];
    }
  }

  const value = item.confidence;
  const classifier = NOTE_ITEM_KINDS.has(item.kind);
  const marks =
    label === "Similarity"
      ? [{ at: 0.9, label: "threshold 0.90" }]
      : classifier
        ? [{ at: ctx.floor, label: `type score ${fix2(ctx.floor)}` }, { at: ctx.trusted, label: `sure ${fix2(ctx.trusted)}` }]
        : [{ at: ctx.trusted, label: `minimum ${fix2(ctx.trusted)}` }];
  const origConfidence = rec(item.original)?.confidence;
  const previous =
    item.kind === "edge" && typeof item.previous_confidence === "number"
      ? item.previous_confidence
      : item.kind === "node" && typeof origConfidence === "number"
        ? origConfidence
        : null;
  const confidence: ConfidenceBar | null =
    value === null ? null : { label, value, previous, after, band: label === "Similarity" ? (value >= 0.9 ? "above threshold" : "below threshold") : band(value, ctx, classifier), marks };
  const count = item.evidence.length;
  const needs = item.kind === "promotion" ? PROMOTION_MIN_EVIDENCE : null;
  return {
    kindLabel,
    title,
    meta,
    change,
    follows,
    chips,
    acceptHead,
    onAccept,
    rejectHead,
    onReject,
    confidence,
    evidenceText: `${count} ${count === 1 ? "source" : "sources"}${needs !== null ? ` · needs ${needs}` : ""}`,
    evidenceMet: needs === null || count >= needs,
  };
}
