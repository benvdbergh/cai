// Saved viewpoints (03 · Viewpoint definition; 01 · Browse and ask; FEAT-037). A viewpoint is a YAML
// file in `model/viewpoints/` that answers one stakeholder question. It stores no nodes; a diagram
// stores only the positions the user moved. The engine validates a viewpoint on save and runs it
// as a fixed read over the generic projection, so no free-form query reaches the graph.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse, stringify } from "yaml";
import type { ModelLoadResult } from "../model/load.ts";
import { meetsMinimum } from "../graph/settings.ts";
import type { Store, StoredEdge, StoredNode } from "../store/index.ts";
import { EngineError } from "../errors.ts";

export const LAYOUTS = ["tree", "list", "graph", "diagram", "matrix", "heatmap"] as const;
export const GROUP_BY = ["none", "parent", "type", "domain"] as const;
export type Layout = (typeof LAYOUTS)[number];

export interface Viewpoint {
  id: string;
  title: string;
  question?: string;
  /** Who wrote it: the user or an agent. */
  origin: "user" | "agent";
  scope: {
    domains: string[];
    types: string[];
    relations: string[];
    depth: number;
    state: "baseline" | "target" | "both";
    layer: "core" | "core+working";
    /** A filter on one node field, for example `{ status: active }`. */
    where: Record<string, unknown>;
    /**
     * The minimum edge confidence (strength), for all relations, or per relation as a map (FEAT-070).
     * Above 0 an edge below it, or unrated, is left out. Absent: every edge counts.
     */
    min_confidence?: number | Record<string, number>;
  };
  layout: Layout;
  group_by: (typeof GROUP_BY)[number];
  /** `count(REL)`, `has(REL)`, `share(expectation-id)` or a numeric property name. */
  measure?: string;
  /** Diagram positions the user moved, by node ID. */
  positions?: Record<string, [number, number]>;
}

export class ViewpointError extends EngineError<"bad-param" | "not-found"> {
  readonly issues: string[];
  constructor(code: ViewpointError["code"], message: string, issues: string[] = []) {
    super(code, message, code);
    this.name = "ViewpointError";
    this.issues = issues;
  }
}

const ID = /^[a-z0-9][a-z0-9-]{0,62}$/;
const MEASURE = /^(?:(?:count|has|share)\(\s*[A-Za-z0-9_-]+\s*\)|[A-Za-z][A-Za-z0-9_]*)$/;

export const viewpointDir = (workspaceDir: string) => join(workspaceDir, "model", "viewpoints");
const fileOf = (workspaceDir: string, id: string) => join(viewpointDir(workspaceDir), `${id}.yaml`);

function assertId(id: string): void {
  if (!ID.test(id)) throw new ViewpointError("bad-param", `Viewpoint id ${JSON.stringify(id)} must be lowercase letters, digits and dashes.`);
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** The scope's minimum confidence in its normal form; a value that is not valid is left out (`validate` reports it). */
function minConfidenceOf(raw: unknown): { min_confidence?: number | Record<string, number> } {
  if (typeof raw === "number" && raw >= 0 && raw <= 1) return { min_confidence: raw };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const map = Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "number" && v >= 0 && v <= 1)) as Record<string, number>;
  return Object.keys(map).length > 0 ? { min_confidence: map } : {};
}

/** Read a viewpoint document into its normal form. Unknown values fall back to defaults; `validate` reports them. */
export function normalize(id: string, raw: unknown): Viewpoint {
  const doc = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const scope = (typeof doc.scope === "object" && doc.scope !== null ? doc.scope : {}) as Record<string, unknown>;
  const diagram = (typeof doc.diagram === "object" && doc.diagram !== null ? doc.diagram : {}) as Record<string, unknown>;
  const positionsRaw = (doc.positions ?? diagram.positions) as Record<string, unknown> | undefined;
  const positions: Record<string, [number, number]> = {};
  for (const [node, pair] of Object.entries(positionsRaw ?? {})) {
    if (Array.isArray(pair) && pair.length === 2 && pair.every((n) => typeof n === "number")) positions[node] = [pair[0] as number, pair[1] as number];
  }
  return {
    id,
    title: typeof doc.title === "string" ? doc.title : "",
    ...(typeof doc.question === "string" && doc.question.trim() !== "" ? { question: doc.question } : {}),
    origin: doc.origin === "agent" ? "agent" : "user",
    scope: {
      domains: strings(scope.domains),
      types: strings(scope.types),
      relations: strings(scope.relations),
      depth: typeof scope.depth === "number" ? scope.depth : 1,
      state: scope.state === "target" || scope.state === "both" ? scope.state : "baseline",
      layer: scope.layer === "core+working" ? "core+working" : "core",
      where: typeof scope.where === "object" && scope.where !== null ? (scope.where as Record<string, unknown>) : {},
      ...minConfidenceOf(scope.min_confidence),
    },
    layout: (LAYOUTS as readonly string[]).includes(doc.layout as string) ? (doc.layout as Layout) : "list",
    group_by: (GROUP_BY as readonly string[]).includes(doc.group_by as string) ? (doc.group_by as Viewpoint["group_by"]) : "none",
    ...(typeof doc.measure === "string" && doc.measure.trim() !== "" ? { measure: doc.measure.trim() } : {}),
    ...(Object.keys(positions).length > 0 ? { positions } : {}),
  };
}

/** Problems that keep a viewpoint from being saved (03: the engine validates a viewpoint on save). */
export function validate(raw: unknown, model: ModelLoadResult): string[] {
  const doc = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const issues: string[] = [];
  if (typeof doc.title !== "string" || doc.title.trim() === "") issues.push("title is required.");
  if (doc.layout !== undefined && !(LAYOUTS as readonly unknown[]).includes(doc.layout)) issues.push(`layout must be one of ${LAYOUTS.join(", ")}.`);
  if (doc.group_by !== undefined && !(GROUP_BY as readonly unknown[]).includes(doc.group_by)) issues.push(`group_by must be one of ${GROUP_BY.join(", ")}.`);
  const vp = normalize("x", raw);
  const scope = (doc.scope ?? {}) as Record<string, unknown>;
  if (scope.depth !== undefined && !(Number.isInteger(scope.depth) && (scope.depth as number) >= 1 && (scope.depth as number) <= 5)) issues.push("scope.depth must be a whole number from 1 to 5.");
  if (scope.state !== undefined && !["baseline", "target", "both"].includes(scope.state as string)) issues.push("scope.state must be baseline, target or both.");
  if (scope.layer !== undefined && !["core", "core+working"].includes(scope.layer as string)) issues.push("scope.layer must be core or core+working.");
  if (vp.scope.domains.length === 0) issues.push("scope.domains needs at least one domain.");
  for (const d of vp.scope.domains) if (!model.domains.some((x) => x.id === d)) issues.push(`Domain ${d} is not in the model.`);
  for (const t of vp.scope.types) {
    const type = model.types.find((x) => x.name === t);
    if (!type) issues.push(`Type ${t} is not in the model.`);
    else if (!vp.scope.domains.includes(type.domain)) issues.push(`Type ${t} is not in the selected domains.`);
  }
  for (const r of vp.scope.relations) if (!model.relations.some((x) => x.type === r)) issues.push(`Relation ${r} is not in the catalog.`);
  const min = scope.min_confidence;
  const share = (v: unknown) => typeof v === "number" && v >= 0 && v <= 1;
  if (min !== undefined) {
    if (typeof min === "object" && min !== null && !Array.isArray(min)) {
      for (const [r, v] of Object.entries(min)) {
        if (!model.relations.some((x) => x.type === r)) issues.push(`scope.min_confidence names relation ${r}, which is not in the catalog.`);
        if (!share(v)) issues.push(`scope.min_confidence.${r} must be a number from 0 to 1.`);
      }
    } else if (!share(min)) issues.push("scope.min_confidence must be a number from 0 to 1, or a map of relation to number.");
  }
  if (vp.measure !== undefined && !MEASURE.test(vp.measure)) issues.push("measure must be count(REL), has(REL), share(expectation-id) or a numeric property.");
  const counted = /^(?:count|has)\(\s*([A-Za-z0-9_-]+)\s*\)$/.exec(vp.measure ?? "")?.[1];
  if (counted && !vp.scope.relations.includes(counted)) issues.push(`measure counts ${counted}, which is not in scope.relations.`);
  if ((vp.layout === "diagram" || vp.layout === "matrix") && vp.scope.relations.length === 0) issues.push(`A ${vp.layout} layout needs at least one relation in scope.relations.`);
  return issues;
}

/** The YAML text of a viewpoint file. The id is the file name and is not repeated inside. */
export function toYaml(vp: Viewpoint): string {
  const { id: _id, positions, ...rest } = vp;
  const doc: Record<string, unknown> = { ...rest };
  if (positions && Object.keys(positions).length > 0) doc.diagram = { positions };
  return stringify(doc);
}

export function listViewpoints(workspaceDir: string): Viewpoint[] {
  const dir = viewpointDir(workspaceDir);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".yaml") && ID.test(name.slice(0, -5)))
    .sort()
    .map((name) => normalize(name.slice(0, -5), parse(readFileSync(join(dir, name), "utf8"))));
}

export function getViewpoint(workspaceDir: string, id: string): Viewpoint {
  assertId(id);
  const file = fileOf(workspaceDir, id);
  if (!existsSync(file)) throw new ViewpointError("not-found", `There is no viewpoint ${id}.`);
  return normalize(id, parse(readFileSync(file, "utf8")));
}

/** Validate and write a viewpoint. Renaming keeps the file id (FEAT-037). Returns the stored form and whether it is new. */
export function saveViewpoint(workspaceDir: string, model: ModelLoadResult, id: string, raw: unknown, origin: "user" | "agent"): { viewpoint: Viewpoint; created: boolean } {
  assertId(id);
  const issues = validate(raw, model);
  if (issues.length > 0) throw new ViewpointError("bad-param", `The viewpoint is not valid: ${issues.join(" ")}`, issues);
  const file = fileOf(workspaceDir, id);
  const created = !existsSync(file);
  // An agent's save keeps a user's authorship; a new file records who wrote it.
  const previous = created ? undefined : normalize(id, parse(readFileSync(file, "utf8")));
  const viewpoint = { ...normalize(id, raw), origin: previous?.origin ?? origin };
  mkdirSync(viewpointDir(workspaceDir), { recursive: true });
  writeFileSync(file, toYaml(viewpoint));
  return { viewpoint, created };
}

export function deleteViewpoint(workspaceDir: string, id: string): { id: string; deleted: true } {
  assertId(id);
  const file = fileOf(workspaceDir, id);
  if (!existsSync(file)) throw new ViewpointError("not-found", `There is no viewpoint ${id}.`);
  rmSync(file);
  return { id, deleted: true };
}

export interface ViewpointRun {
  nodes: (Pick<StoredNode, "id" | "title" | "type" | "type_label" | "domain" | "state" | "layer" | "status" | "props"> & { in_scope: boolean })[];
  edges: Pick<StoredEdge, "id" | "type" | "from" | "to" | "state" | "layer" | "confidence">[];
  truncated?: true;
}

const MAX_NODES = 500;
const RETIRED = ["deprecated", "archived"];

/**
 * Run a viewpoint: the scope's entities (its types, or every type of its domains), then up to `depth`
 * hops over its relations to the nodes they reach (marked `in_scope: false`). Retired nodes, rejected
 * and closed edges are left out; state and layer follow the scope.
 */
export async function runViewpoint(store: Store, model: ModelLoadResult, vp: Viewpoint): Promise<ViewpointRun> {
  const types = new Set(vp.scope.types.length > 0 ? vp.scope.types : model.types.filter((t) => vp.scope.domains.includes(t.domain)).map((t) => t.name));
  const stateOk = (s: string | null) => vp.scope.state === "both" || (s ?? "baseline") === vp.scope.state;
  const layerOk = (l: string) => l === "core" || vp.scope.layer === "core+working";
  const where = Object.entries(vp.scope.where).filter(([key]) => key !== "text");
  const whereOk = (n: StoredNode) => where.every(([key, value]) => ((n as unknown as Record<string, unknown>)[key] ?? n.props[key]) === value);

  // State and layer are store filters (B-1); the checks below stay as the definition.
  const scopeFilter = {
    ...(vp.scope.layer === "core+working" ? {} : { layer: "core" as const }),
    ...(vp.scope.state === "target" ? { state: "target" as const } : vp.scope.state === "baseline" ? { excludeState: "target" as const } : {}),
  };
  const relations = new Set(vp.scope.relations);
  const [all, candidates] = await Promise.all([
    store.graph.findNodes({ kind: "entity", excludeStatus: RETIRED, ...scopeFilter }),
    store.graph.findEdges(
      { current: true, excludeStatus: ["rejected"], ...scopeFilter, ...(relations.size > 0 ? { types: [...relations] } : {}) },
      { props: false },
    ),
  ]);
  const visible = all.filter((n) => stateOk(n.state) && layerOk(n.layer));
  const byId = new Map(visible.map((n) => [n.id, n]));
  const seeds = visible.filter((n) => n.layer === "core" && types.has(n.type) && whereOk(n));
  const minimum = vp.scope.min_confidence;
  const strongEnough = (e: StoredEdge) =>
    minimum === undefined ? true : typeof minimum === "number" ? meetsMinimum(e.confidence, minimum) : meetsMinimum(e.confidence, minimum[e.type] ?? 0);
  const edges = candidates.filter(
    (e) => (relations.size === 0 || relations.has(e.type)) && stateOk(e.state) && layerOk(e.layer) && byId.has(e.from) && byId.has(e.to) && strongEnough(e),
  );

  const reached = new Set(seeds.map((n) => n.id));
  let frontier = [...reached];
  for (let hop = 0; hop < vp.scope.depth && frontier.length > 0 && reached.size < MAX_NODES; hop++) {
    const next: string[] = [];
    for (const e of edges) {
      for (const [a, b] of [[e.from, e.to], [e.to, e.from]] as const) {
        if (frontier.includes(a) && !reached.has(b)) {
          reached.add(b);
          next.push(b);
        }
      }
    }
    frontier = next;
  }
  const scoped = new Set(seeds.map((n) => n.id));
  const ids = [...reached].sort((a, b) => Number(scoped.has(b)) - Number(scoped.has(a)) || a.localeCompare(b));
  const kept = new Set(ids.slice(0, MAX_NODES));
  return {
    nodes: [...kept].map((id) => {
      const n = byId.get(id)!;
      return { id: n.id, title: n.title, type: n.type, type_label: n.type_label, domain: n.domain, state: n.state, layer: n.layer, status: n.status, props: n.props, in_scope: scoped.has(id) };
    }),
    edges: edges
      .filter((e) => kept.has(e.from) && kept.has(e.to))
      .map((e) => ({ id: e.id, type: e.type, from: e.from, to: e.to, state: e.state, layer: e.layer, confidence: e.confidence }))
      .sort((a, b) => a.from.localeCompare(b.from) || a.type.localeCompare(b.type) || a.to.localeCompare(b.to)),
    ...(ids.length > MAX_NODES ? { truncated: true as const } : {}),
  };
}
