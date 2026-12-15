// Review item panel model (FEAT-059). Turns one queue item into the small change graph, the accept and
// reject outcomes and the confidence bar that the panel draws. Pure: no React, no caid calls.
import type { ReviewItem, ReviewNodeRef } from "./fixture.ts";

/** add: written on accept. del: removed or retired. chg: changed. ctx: unchanged. work: working item. target: planned. pick: a choice. */
export type Tone = "add" | "del" | "chg" | "ctx" | "work" | "target" | "pick";

export interface GraphNode {
  key: string;
  title: string;
  /** Type and domain, or what the node is. */
  meta: string;
  /** The node ID, or a short note in its place. */
  id: string;
  tone: Tone;
  badge?: string;
}

export interface GraphEdge {
  label: string;
  tone: Tone;
  /** A pill under the edge, such as `new` or `0.45 → 0.58`. */
  note?: string;
  noteTone?: Tone;
}

export interface FanRow {
  edge: GraphEdge;
  node: GraphNode;
  /** Set on a domain row the user can pick. */
  domain?: string;
}

export type ChangeGraph =
  | { layout: "pair"; a: GraphNode; edge: GraphEdge; b: GraphNode }
  | { layout: "fan"; a: GraphNode; rows: FanRow[] }
  | { layout: "nodes"; nodes: GraphNode[] };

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
  graph: ChangeGraph;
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
  trusted: number;
  floor: number;
  /** Type name → domain id, from GET /model. */
  typeDomains: Record<string, string>;
  /** The domain the user picked for a note, or "" when none. */
  chosenDomain: string;
  /** Now, for "2 days ago". */
  now?: Date;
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

function metaOf(ref: ReviewNodeRef | undefined, fallback = ""): string {
  if (!ref) return fallback;
  return [ref.type, ref.domain].filter((v) => typeof v === "string" && v !== "").join(" · ");
}

/** A graph node for `id`. Falls back to the bare ID when the item does not name the node. */
function graphNode(item: ReviewItem, id: string | undefined, tone: Tone, extra: Partial<GraphNode> = {}): GraphNode {
  const ref = nodeOf(item, id);
  return { key: id ?? "none", title: ref?.title ?? id ?? "Unknown node", meta: metaOf(ref), id: ref ? (id ?? "") : "", tone, ...extra };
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

function band(value: number, ctx: PanelContext): string {
  if (value < ctx.floor) return "below floor";
  if (value < ctx.trusted) return "needs review";
  return "trusted";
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

function domainRows(item: ReviewItem, chosen: string): FanRow[] {
  const rows = candidates(item);
  if (chosen !== "" && !rows.some((row) => row.domain === chosen)) rows.push({ domain: chosen, confidence: null });
  return rows.map((row) => {
    const on = row.domain === chosen;
    return {
      domain: row.domain,
      edge: { label: on ? "assign" : "", tone: on ? "add" : "pick", ...(row.confidence !== null ? { note: fix2(row.confidence), noteTone: on ? "add" : "ctx" } : {}) },
      node: { key: row.domain, title: row.domain, meta: "Domain", id: "", tone: on ? "add" : "pick", ...(on ? { badge: "chosen" } : {}) },
    };
  });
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

function modelGraph(item: ReviewItem): { graph: ChangeGraph; title: string } {
  const types = added(item, "types");
  const relations = added(item, "relations");
  const domains = added(item, "domains");
  const newTypes = new Set(types.map((t) => text(t.name)).filter((v): v is string => !!v));
  const typeNode = (name: string): GraphNode => {
    const row = types.find((t) => t.name === name);
    const fresh = newTypes.has(name);
    return {
      key: name,
      title: name,
      meta: ["Type", text(row?.domain)].filter(Boolean).join(" · "),
      id: text(row?.prefix) ? `prefix ${text(row?.prefix)}` : "",
      tone: fresh ? "add" : "ctx",
      ...(fresh ? { badge: "+ new type" } : {}),
    };
  };
  const relation = relations[0];
  const from = Array.isArray(relation?.from) ? text(relation.from[0]) : text(relation?.from);
  const to = Array.isArray(relation?.to) ? text(relation.to[0]) : text(relation?.to);
  const firstType = types[0] ? text(types[0].name) : undefined;
  const title = firstType
    ? `Add type ${firstType}${text(types[0]?.domain) ? ` to ${text(types[0]?.domain)}` : ""}`
    : relation && text(relation.type)
      ? `Add relation ${text(relation.type)}`
      : domains[0] && text(domains[0].id)
        ? `Add domain ${text(domains[0].id)}`
        : (item.title ?? "Change the model");
  if (relation && from && to) {
    return {
      title,
      graph: { layout: "pair", a: typeNode(from), edge: { label: text(relation.type) ?? "relation", tone: "add", ...(text(relation.vocabulary) ? { note: text(relation.vocabulary), noteTone: "ctx" as Tone } : {}) }, b: typeNode(to) },
    };
  }
  const nodes: GraphNode[] = [
    ...domains.map((d) => ({ key: `d-${text(d.id)}`, title: text(d.id) ?? "domain", meta: "Domain", id: text(d.root) ?? "", tone: "add" as Tone, badge: "+ new domain" })),
    ...[...newTypes].map(typeNode),
  ];
  return { title, graph: { layout: "nodes", nodes: nodes.length > 0 ? nodes : [{ key: "model", title: item.title ?? "Model proposal", meta: "Model", id: text(item.proposal?.id) ?? "", tone: "chg" }] } };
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
  const own = (tone: Tone, extra: Partial<GraphNode> = {}) => graphNode(item, item.target_id, tone, { title: item.title ?? titleOf(item, item.target_id), ...extra });
  let kindLabel = "";
  let title = "";
  let graph: ChangeGraph;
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
    const conf = item.confidence !== null ? fix2(item.confidence) : "none";
    // FEAT-060: accept applies the proposal's own confidence.
    after = item.confidence;
    chips = fromRef?.domain && toRef?.domain ? [`${fromRef.domain} → ${toRef.domain}`] : [];
    if (item.cross_domain) chips.push("cross-domain");
    if (text(p.vocabulary)) chips.push(text(p.vocabulary)!);
    if (item.replaces || text(p.supersedes)) {
      const old = item.replaces;
      kindLabel = "Supersede";
      const oldTo = old ? titleOf(item, old.to) : (text(p.supersedes) ?? "");
      title = old && old.from === from ? `Move ${titleOf(item, from)} from ${oldTo} to ${titleOf(item, to)}` : `Replace ${relation} with ${titleOf(item, from)} ${relation} ${titleOf(item, to)}`;
      graph = {
        layout: "fan",
        a: graphNode(item, from, "ctx"),
        rows: [
          { edge: { label: old?.type ?? relation, tone: "del", note: "retires", noteTone: "del" }, node: old ? graphNode(item, old.to, "ctx") : { key: "old", title: text(p.supersedes) ?? "old edge", meta: "Current edge", id: "", tone: "del" } },
          { edge: { label: relation, tone: "add", note: "new", noteTone: "add" }, node: graphNode(item, to, "ctx") },
        ],
      };
      chips.unshift("cardinality one");
      onAccept = [`The new edge becomes current at confidence ${conf}`, "The old edge closes, the engine stamps valid_to", "Front matter stays unchanged"];
      onReject = ["Kept as rejected; it won't be suggested again", "Old edge stays current"];
      acceptHead = "Accept";
    } else if (item.previous_confidence !== null && item.previous_confidence !== undefined) {
      kindLabel = "Edge confidence";
      title = from && to ? `Confirm ${titleOf(item, from)} ${relation} ${titleOf(item, to)}` : (item.title ?? `Confirm ${relation}`);
      graph = { layout: "pair", a: graphNode(item, from, "ctx"), edge: { label: relation, tone: "ctx", note: `${fix2(item.previous_confidence)} → ${conf}`, noteTone: "chg" }, b: graphNode(item, to, "ctx") };
      onAccept = [`The edge's confidence becomes ${conf}`, "The old values are kept as a previous version", "Front matter stays unchanged"];
      onReject = ["Kept as rejected; it won't be suggested again", "The edge stays as it is"];
    } else {
      kindLabel = "New edge";
      title = from && to ? `Add ${titleOf(item, from)} ${relation} ${titleOf(item, to)}` : (item.title ?? `Add ${relation}`);
      graph = { layout: "pair", a: graphNode(item, from, "ctx"), edge: { label: relation, tone: "add", note: "new", noteTone: "add" }, b: graphNode(item, to, "ctx") };
      onAccept = [`The write goes to the graph at confidence ${conf}`, "Front matter stays unchanged"];
      onReject = ["Kept as rejected; it won't be suggested again"];
    }
  } else if (item.kind === "node") {
    const orig = rec(item.original);
    const type = text(p.type) ?? "node";
    const name = text(p.title) ?? item.title ?? item.target_id;
    const conf = item.confidence !== null ? fix2(item.confidence) : "none";
    after = item.confidence;
    if (orig) {
      kindLabel = "Node change";
      const was = text(orig.title) ?? name;
      title = was === name ? `Change ${name}` : `Rename ${was} to ${name}`;
      graph = { layout: "nodes", nodes: [{ key: item.target_id, title: name, meta: type, id: text(orig.id) ?? "", tone: "chg", badge: "changed" }] };
      const changes = nodeChanges(orig, p);
      onAccept = [...(changes.length > 0 ? changes : ["No values change"]), "The node keeps its ID", "The old values are kept as a previous version"];
      onReject = ["Kept as rejected; it won't be suggested again", "The node stays as it is"];
    } else {
      kindLabel = "New node";
      title = `Add ${type} ${name}`;
      graph = { layout: "nodes", nodes: [{ key: item.target_id, title: name, meta: type, id: item.target_id, tone: "add", badge: "new" }] };
      onAccept = [`The node is written to the graph at confidence ${conf}`];
      onReject = ["Kept as rejected; it won't be suggested again"];
    }
    if (text(p.state) === "target") chips.push("target");
  } else if (item.kind === "promotion") {
    const type = text(p.type) ?? "entity";
    const domain = text(p.domain) ?? ctx.typeDomains[type];
    const target = p.state === "target";
    kindLabel = "New node";
    title = `Create ${type}: ${item.title ?? item.target_id}`;
    graph = {
      layout: "pair",
      a: own("work", { meta: "Working item", badge: "archived" }),
      edge: { label: "promote", tone: "add" },
      b: { key: "new", title: item.title ?? item.target_id, meta: [type, domain].filter(Boolean).join(" · "), id: "new ID on accept", tone: "add", badge: target ? "+ core node · target" : "+ core node" },
    };
    chips = [domain ? `domain ${domain}` : "", target ? "target" : "baseline"].filter(Boolean);
    acceptHead = "Promote";
    onAccept = [`Core ${type} created`, "Working item archived"];
    onReject = ["Stays in working memory", "Returns only when evidence grows"];
  } else if (item.kind === "merge") {
    const into = text(p.into);
    kindLabel = "Merge";
    title = `Merge ${item.title ?? item.target_id} into ${titleOf(item, into)}`;
    const moving = item.follows ?? [];
    graph = {
      layout: "pair",
      a: own("del", { meta: "Working item", badge: "archived" }),
      edge: { label: "merge into", tone: "chg" },
      b: graphNode(item, into, "chg", { badge: "+ alias" }),
    };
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
    graph = {
      layout: "pair",
      a: own("target", { meta: [ref?.type, "target"].filter(Boolean).join(" · "), badge: "target", title: ref?.title ?? item.title ?? item.target_id }),
      edge: { label: "realize", tone: "chg" },
      b: own("chg", { meta: [ref?.type, "baseline"].filter(Boolean).join(" · "), badge: "baseline", title: ref?.title ?? item.title ?? item.target_id }),
    };
    chips = [ref?.domain ? `domain ${ref.domain}` : "", "target → baseline"].filter(Boolean);
    acceptHead = "Confirm";
    onAccept = ["State target → baseline", "The engine stamps valid_from"];
    onReject = ["Stays target", "Candidate cleared"];
  } else if (item.kind === "model_proposal") {
    const built = modelGraph(item);
    kindLabel = "Model proposal";
    title = built.title;
    graph = built.graph;
    chips = typeof p.version === "number" ? [`model version ${p.version - 1} → ${p.version}`] : [];
    acceptHead = "Apply";
    onAccept = ["Model files written", "Model version goes up by one"];
    onReject = ["Model unchanged", "Proposal kept as rejected"];
  } else {
    const name = item.title ?? item.path ?? item.target_id;
    const noteMeta = ["Note", item.path].filter(Boolean).join(" · ");
    kindLabel = item.kind === "ambiguous" ? "Classification" : item.kind === "unclassified" ? "Unclassified" : "Unlinked note";
    title = item.kind === "ambiguous" ? `Pick a domain for ${name}` : item.kind === "unclassified" ? `Classify ${name}` : `Link or classify ${name}`;
    const badge = item.kind === "unlinked_note" ? "no links" : item.kind === "unclassified" ? "no domain" : undefined;
    graph = {
      layout: "fan",
      a: own(item.kind === "ambiguous" ? "ctx" : "pick", { meta: noteMeta, ...(badge ? { badge } : {}) }),
      rows: domainRows(item, ctx.chosenDomain),
    };
    chips = [text(p.type) ? `type ${text(p.type)}` : "", item.kind === "unclassified" && item.confidence !== null && item.confidence < ctx.floor ? `below floor ${fix2(ctx.floor)}` : ""].filter(Boolean);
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
  const marks = label === "Similarity" ? [{ at: 0.9, label: "threshold 0.90" }] : [{ at: ctx.floor, label: `floor ${fix2(ctx.floor)}` }, { at: ctx.trusted, label: `trusted ${fix2(ctx.trusted)}` }];
  const origConfidence = rec(item.original)?.confidence;
  const previous =
    item.kind === "edge" && typeof item.previous_confidence === "number"
      ? item.previous_confidence
      : item.kind === "node" && typeof origConfidence === "number"
        ? origConfidence
        : null;
  const confidence: ConfidenceBar | null =
    value === null ? null : { label, value, previous, after, band: label === "Similarity" ? (value >= 0.9 ? "above threshold" : "below threshold") : band(value, ctx), marks };
  const count = item.evidence.length;
  const needs = item.kind === "promotion" ? PROMOTION_MIN_EVIDENCE : null;
  return {
    kindLabel,
    title,
    meta,
    graph,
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
