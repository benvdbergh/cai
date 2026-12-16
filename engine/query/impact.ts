// The relation vocabulary and the `impact` query (FEAT-011; 03 · Relations and the relation
// vocabulary, Impact semantics). Impact walks the typed tables hop by hop through two
// read-only catalog templates, so the vocabulary expansion of FEAT-004 does the per-workspace work.
import { type ModelLoadResult, VOCABULARY, type VocabularyTerm } from "../model/load.ts";
import type { GraphStore } from "../store/index.ts";
import { type QueryCatalog, QueryError, type QueryTemplate } from "./catalog.ts";

/** How `impact` travels over each term, in the term's reading (03 · Impact semantics). */
export type Travel = "source-to-target" | "target-to-source";

/** The dependency-bearing terms impact follows by default (D21; to be confirmed against the benchmark). */
export const IMPACT_TRAVEL: Partial<Record<VocabularyTerm, Travel>> = {
  serving: "source-to-target",
  realization: "source-to-target",
  flow: "source-to-target",
  triggering: "source-to-target",
  access: "target-to-source",
  composition: "target-to-source",
  aggregation: "target-to-source",
};

/**
 * Terms impact can follow when a caller names them. Assignment answers ownership questions
 * (01 · Understand: "ownership questions follow assignment"): what a team is responsible for.
 */
export const OPTIONAL_TRAVEL: Partial<Record<VocabularyTerm, Travel>> = {
  assignment: "source-to-target",
};

export const READS_AS: Record<VocabularyTerm, string> = {
  composition: "is part of (strongly)",
  aggregation: "is part of (loosely)",
  assignment: "is responsible for or performs",
  realization: "implements",
  serving: "provides functionality to",
  access: "reads or writes",
  flow: "passes information to",
  triggering: "passes control to",
  influence: "affects",
  specialization: "is a kind of",
  association: "is related to",
};

export interface VocabularyEntry {
  term: VocabularyTerm;
  reads_as: string;
  /** How impact travels over the term by default; null when impact does not follow it. */
  impact: Travel | null;
  relations: { type: string; from: string[]; to: string[]; cardinality: string; inverse: boolean }[];
}

/** The catalog by vocabulary term, plus the relations without a term (unmapped). */
export function relationVocabulary(model: ModelLoadResult): { terms: VocabularyEntry[]; unmapped: string[] } {
  const terms = VOCABULARY.map((term) => ({
    term,
    reads_as: READS_AS[term],
    impact: IMPACT_TRAVEL[term] ?? null,
    relations: model.relations
      .filter((r) => r.vocabulary === term)
      .map((r) => ({ type: r.type, from: r.from, to: r.to, cardinality: r.cardinality, inverse: r.inverse === true }))
      .sort((a, b) => (a.type < b.type ? -1 : 1)),
  }));
  return { terms, unmapped: [...model.unmapped].sort() };
}

const HOP_FILTER = [
  "WHERE a.id IN $ids AND r.valid_to IS NULL",
  "AND (r.status IS NULL OR NOT r.status IN ['rejected', 'proposed', 'superseded'])",
  // FEAT-070: a minimum above 0 leaves unrated edges out; at 0 every edge is followed.
  "AND ($min_confidence <= 0 OR r.confidence >= $min_confidence)",
  "AND (r.state = 'baseline' OR $include_target)",
  "AND (b.state IS NULL OR b.state = 'baseline' OR $include_target)",
  "AND (b.status IS NULL OR b.status <> 'archived')",
  // FEAT-071: impact does not pass through a note or a source.
  "AND NOT label(b) IN ['Note', 'Source']",
].join(" ");
const HOP_COLUMNS =
  "a.id AS via, b.id AS id, b.title AS title, b.type AS type, b.type_label AS type_label, b.domain AS domain, b.state AS state, label(r) AS relation, r.id AS edge_id";
const HOP_PARAMS = {
  term: { kind: "term" },
  ids: { kind: "string[]" },
  min_confidence: { kind: "number", default: 0.7 },
  include_target: { kind: "boolean", default: false },
} as const;

/** One impact hop in the term's reading (source to target), and one against it. */
export const IMPACT_TEMPLATES: QueryTemplate[] = [
  {
    name: "impact-hop",
    description: "One hop from a set of nodes over current edges of one vocabulary term, in the term's reading (source to target).",
    params: { ...HOP_PARAMS },
    cypher: `MATCH (a)-[r:{term:$term}]->(b) ${HOP_FILTER} RETURN ${HOP_COLUMNS}`,
    sort: ["id", "via", "edge_id"],
  },
  {
    name: "impact-hop-back",
    description: "One hop from a set of nodes over current edges of one vocabulary term, against the term's reading (target to source).",
    params: { ...HOP_PARAMS },
    cypher: `MATCH (a)<-[r:{term:$term}]-(b) ${HOP_FILTER} RETURN ${HOP_COLUMNS}`,
    sort: ["id", "via", "edge_id"],
  },
];

export const MAX_IMPACT_DEPTH = 5;

export interface ImpactRequest {
  node_id: string;
  /** `dependents` (default): what is affected if the node changes; `dependencies`: what it depends on. */
  direction?: "dependents" | "dependencies";
  depth?: number;
  include_target?: boolean;
  min_confidence?: number;
  terms?: VocabularyTerm[];
}

export interface ImpactNode {
  id: string;
  title: string;
  type: string;
  type_label: string | null;
  domain: string | null;
  state: string | null;
  /** Hops from the start node. */
  distance: number;
  /** The node it was reached from, and over which relation and edge. */
  via: string;
  relation: string;
  edge_id: string;
}

export interface ImpactResult {
  node_id: string;
  direction: "dependents" | "dependencies";
  depth: number;
  groups: { term: VocabularyTerm; travel: Travel; nodes: ImpactNode[] }[];
}

const KEYS = new Set(["node_id", "direction", "depth", "include_target", "min_confidence", "terms"]);

/** Check an untrusted impact request (`POST /graph/query` with name `impact`). */
export function parseImpactRequest(body: unknown, defaultMinimum: number): Required<ImpactRequest> {
  const bad = (m: string) => new QueryError("bad-param", `Query "impact": ${m}`);
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw bad("params must be an object.");
  const p = body as Record<string, unknown>;
  for (const k of Object.keys(p)) if (!KEYS.has(k)) throw bad(`there is no parameter "${k}".`);
  if (typeof p.node_id !== "string" || p.node_id === "") throw bad('needs parameter "node_id".');
  const direction = p.direction ?? "dependents";
  if (direction !== "dependents" && direction !== "dependencies") throw bad('direction must be "dependents" or "dependencies".');
  const depth = p.depth ?? 3;
  if (typeof depth !== "number" || !Number.isInteger(depth) || depth < 1 || depth > MAX_IMPACT_DEPTH) throw bad(`depth must be a whole number from 1 to ${MAX_IMPACT_DEPTH}.`);
  const includeTarget = p.include_target ?? false;
  if (typeof includeTarget !== "boolean") throw bad("include_target must be true or false.");
  const min = p.min_confidence ?? defaultMinimum;
  if (typeof min !== "number" || !(min >= 0 && min <= 1)) throw bad("min_confidence must be a number from 0 to 1.");
  const followable = { ...IMPACT_TRAVEL, ...OPTIONAL_TRAVEL };
  const terms = p.terms ?? Object.keys(IMPACT_TRAVEL);
  if (!Array.isArray(terms) || terms.length === 0 || !terms.every((t) => typeof t === "string" && t in followable)) {
    throw bad(`terms must be a list of ${Object.keys(followable).join(", ")}.`);
  }
  return { node_id: p.node_id, direction, depth, include_target: includeTarget, min_confidence: min, terms: [...new Set(terms)] as VocabularyTerm[] };
}

/**
 * What depends on a node (or what it depends on), grouped by the vocabulary term of the edge
 * that reached each node (05 · Tool notes). Breadth first up to `depth` hops; a node is listed
 * once, at its shortest distance. The catalog must hold IMPACT_TEMPLATES.
 */
export async function impact(catalog: QueryCatalog, store: GraphStore, request: Required<ImpactRequest>): Promise<ImpactResult> {
  if (!(await store.getNode(request.node_id))) throw new QueryError("bad-param", `Query "impact": there is no node "${request.node_id}".`);
  const followable = { ...IMPACT_TRAVEL, ...OPTIONAL_TRAVEL };
  const seen = new Set([request.node_id]);
  const byTerm = new Map<VocabularyTerm, ImpactNode[]>();
  let frontier = [request.node_id];
  for (let distance = 1; distance <= request.depth && frontier.length > 0; distance++) {
    const next: string[] = [];
    for (const term of request.terms) {
      const travel = followable[term]!;
      const forward = (travel === "source-to-target") === (request.direction === "dependents");
      const rows = await catalog.run(store, forward ? "impact-hop" : "impact-hop-back", {
        term,
        ids: frontier,
        min_confidence: request.min_confidence,
        include_target: request.include_target,
      });
      for (const r of rows) {
        const id = r.id as string;
        if (seen.has(id)) continue;
        seen.add(id);
        next.push(id);
        const list = byTerm.get(term) ?? [];
        list.push({
          id,
          title: r.title as string,
          type: r.type as string,
          type_label: (r.type_label as string | null) ?? null,
          domain: (r.domain as string | null) ?? null,
          state: (r.state as string | null) ?? null,
          distance,
          via: r.via as string,
          relation: r.relation as string,
          edge_id: r.edge_id as string,
        });
        byTerm.set(term, list);
      }
    }
    frontier = next;
  }
  const groups = request.terms
    .filter((t) => byTerm.has(t))
    .map((term) => ({ term, travel: followable[term]!, nodes: byTerm.get(term)!.sort((a, b) => a.distance - b.distance || (a.id < b.id ? -1 : 1)) }));
  return { node_id: request.node_id, direction: request.direction, depth: request.depth, groups };
}

/** The impact answer as rows of `POST /graph/query`: one per reached node, grouped by term in the order of the groups. */
export function impactRows(result: ImpactResult): Record<string, unknown>[] {
  return result.groups.flatMap((g) => g.nodes.map((n) => ({ term: g.term, travel: g.travel, ...n })));
}
