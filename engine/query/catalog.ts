// Named query catalog with vocabulary expansion (FEAT-004; 04 · Query layer).
// Templates are read-only Cypher written in terms of the relation vocabulary; this module
// expands them against one loaded model and runs them through GraphStore.readQuery.
// Besides engine/store/, this is the only place that holds Cypher.
import type { ModelLoadResult } from "../model/load.ts";
import { VOCABULARY } from "../model/load.ts";
import type { GraphStore } from "../store/index.ts";
import { EngineError, type ErrorCode } from "../errors.ts";

export type ParamKind = "string" | "number" | "boolean" | "string[]" | "term" | "domain";

export interface ParamSpec {
  kind: ParamKind;
  /** Used when the caller gives no value. A parameter without a default is required. */
  default?: unknown;
  description?: string;
}

export interface QueryTemplate {
  name: string;
  description: string;
  params: Record<string, ParamSpec>;
  /**
   * One read-only Cypher text. Placeholders sit in a label position, right after a colon:
   * `-[r:{term:serving}]->`, `-[:{hierarchy:$domain}]->`, `(n:{types:$domain})`.
   */
  cypher: string;
  /** Columns the rows are sorted by, in order (ascending, nulls first). */
  sort?: string[];
}

export type QueryErrorCode = "invalid-template" | "unknown-query" | "bad-param" | "no-hierarchy" | "too-many-branches";

/** Each catalog refusal as the API error caid answers with; a bad template is caid's own fault. */
const QUERY_API_CODES: Record<QueryErrorCode, ErrorCode | undefined> = {
  "invalid-template": undefined,
  "unknown-query": "unknown-query",
  "bad-param": "bad-param",
  "no-hierarchy": "no-hierarchy",
  "too-many-branches": "bad-request",
};

export class QueryError extends EngineError<QueryErrorCode> {
  constructor(code: QueryErrorCode, message: string) {
    super(code, message, QUERY_API_CODES[code]);
    this.name = "QueryError";
  }
}

export type Row = Record<string, unknown>;

/** The Cypher a template expands to for one set of structural values. */
export interface Expansion {
  /** One statement per branch; empty when a placeholder expands to nothing. */
  statements: string[];
  /** The value parameters each statement uses. */
  params: string[];
}

export const MAX_BRANCHES = 64;

const PLACEHOLDER_KINDS = ["term", "hierarchy", "types"] as const;
type PlaceholderKind = (typeof PLACEHOLDER_KINDS)[number];
const STRUCTURAL: Record<PlaceholderKind, ParamKind> = { term: "term", hierarchy: "domain", types: "domain" };

/** Any `:{word:...}` in a label position. */
const LABEL_PLACEHOLDER = /:\{(\w+):([^}]*)\}/g;
/** A directed single-hop relationship pattern whose label is a term placeholder. */
const TERM_PATTERN = /(<-|-)\[(\w*):\{term:([^}]*)\}\](->|-)/g;
const WRITE_CLAUSE = /\b(CREATE|MERGE|SET|DELETE|DETACH|REMOVE|DROP|ALTER|COPY|INSTALL|LOAD|ATTACH|CHECKPOINT|BEGIN|COMMIT|ROLLBACK)\b/i;
const NAME = /^[A-Za-z_]\w*$/;

const ident = (name: string) => `\`${name.replaceAll("`", "``")}\``;

interface Placeholder {
  kind: PlaceholderKind;
  /** A literal value (terms joined with `|`), or a structural parameter name. */
  literal?: string[];
  param?: string;
}

function parsePlaceholder(template: QueryTemplate, kind: string, body: string): Placeholder {
  const where = `Template "${template.name}"`;
  if (!(PLACEHOLDER_KINDS as readonly string[]).includes(kind)) {
    throw new QueryError("invalid-template", `${where}: unknown placeholder {${kind}:${body}}.`);
  }
  const k = kind as PlaceholderKind;
  if (body.startsWith("$")) {
    const param = body.slice(1);
    const spec = template.params[param];
    if (!spec) throw new QueryError("invalid-template", `${where}: placeholder {${kind}:${body}} uses undeclared parameter "${param}".`);
    if (spec.kind !== STRUCTURAL[k]) {
      throw new QueryError("invalid-template", `${where}: parameter "${param}" must be of kind ${STRUCTURAL[k]} to fill {${kind}:...}.`);
    }
    return { kind: k, param };
  }
  const literal = body.split("|");
  if (literal.some((v) => !NAME.test(v))) throw new QueryError("invalid-template", `${where}: placeholder {${kind}:${body}} is malformed.`);
  if (k === "term") {
    const unknown = literal.filter((t) => !(VOCABULARY as readonly string[]).includes(t));
    if (unknown.length > 0) throw new QueryError("invalid-template", `${where}: ${unknown.join(", ")} is not a standard vocabulary term.`);
  } else if (literal.length !== 1) {
    throw new QueryError("invalid-template", `${where}: placeholder {${kind}:${body}} takes one domain.`);
  }
  return { kind: k, literal };
}

/** Check a template on its own (FEAT-004 behaviour 1). Model-independent. */
export function checkTemplate(template: QueryTemplate): void {
  const where = `Template "${template.name}"`;
  if (!NAME.test(template.name.replaceAll("-", "_"))) throw new QueryError("invalid-template", `${where}: the name is malformed.`);
  const write = template.cypher.match(WRITE_CLAUSE);
  if (write) throw new QueryError("invalid-template", `${where}: named queries are read-only, but the text contains ${write[1]!.toUpperCase()}.`);
  for (const [name, spec] of Object.entries(template.params)) {
    if (!NAME.test(name)) throw new QueryError("invalid-template", `${where}: parameter name "${name}" is malformed.`);
    if (!["string", "number", "boolean", "string[]", "term", "domain"].includes(spec.kind)) {
      throw new QueryError("invalid-template", `${where}: parameter "${name}" has unknown kind "${spec.kind}".`);
    }
  }
  for (const m of template.cypher.matchAll(LABEL_PLACEHOLDER)) parsePlaceholder(template, m[1]!, m[2]!);
  // Every term placeholder must sit in a directed single-hop relationship pattern.
  const terms = [...template.cypher.matchAll(LABEL_PLACEHOLDER)].filter((m) => m[1] === "term").length;
  const patterns = [...template.cypher.matchAll(TERM_PATTERN)];
  if (patterns.length !== terms || patterns.some((m) => (m[1] === "<-") === (m[4] === "->"))) {
    throw new QueryError("invalid-template", `${where}: a {term:...} placeholder must be the label of a directed single-hop relationship pattern, -[r:{term:x}]-> or <-[r:{term:x}]-.`);
  }
  // Value parameters used in the text must be declared; structural ones may not appear as $values.
  for (const m of template.cypher.replaceAll(LABEL_PLACEHOLDER, "").matchAll(/\$(\w+)/g)) {
    const spec = template.params[m[1]!];
    if (!spec) throw new QueryError("invalid-template", `${where}: parameter "$${m[1]}" is not declared.`);
    if (spec.kind === "term" || spec.kind === "domain") {
      throw new QueryError("invalid-template", `${where}: structural parameter "${m[1]}" can only fill a placeholder.`);
    }
  }
  if (template.sort?.some((c) => !NAME.test(c))) throw new QueryError("invalid-template", `${where}: a sort column is malformed.`);
}

function valueParamsOf(template: QueryTemplate): string[] {
  const used = new Set<string>();
  for (const m of template.cypher.replaceAll(LABEL_PLACEHOLDER, "").matchAll(/\$(\w+)/g)) used.add(m[1]!);
  return [...used].sort();
}

function compare(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  const x = typeof a === "string" ? a : JSON.stringify(a);
  const y = typeof b === "string" ? b : JSON.stringify(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

export interface QueryCatalog {
  /** The templates in this catalog, by name. */
  readonly templates: ReadonlyMap<string, QueryTemplate>;
  /** Expand a template for the given parameters (cached per structural values). */
  expand(name: string, params?: Record<string, unknown>): Expansion;
  /** Expand and run a named query read-only; rows from several branches are merged and sorted. */
  run(store: GraphStore, name: string, params?: Record<string, unknown>): Promise<Row[]>;
}

/**
 * Prepare the named query catalog for one loaded model (FEAT-004). Checks every template;
 * the expansion of each is computed on first use and cached.
 */
export function prepareQueries(model: ModelLoadResult, templates: QueryTemplate[]): QueryCatalog {
  const byName = new Map<string, QueryTemplate>();
  for (const t of templates) {
    if (byName.has(t.name)) throw new QueryError("invalid-template", `Template "${t.name}" is declared twice.`);
    checkTemplate(t);
    byName.set(t.name, t);
  }
  const domains = new Map(model.domains.map((d) => [d.id, d]));
  const cache = new Map<string, Expansion>();

  const resolveParams = (template: QueryTemplate, given: Record<string, unknown>): Record<string, unknown> => {
    const where = `Query "${template.name}"`;
    for (const k of Object.keys(given)) {
      if (!template.params[k]) throw new QueryError("bad-param", `${where} has no parameter "${k}".`);
    }
    const out: Record<string, unknown> = {};
    for (const [name, spec] of Object.entries(template.params)) {
      const v = given[name] === undefined ? spec.default : given[name];
      if (v === undefined) throw new QueryError("bad-param", `${where} needs parameter "${name}".`);
      const bad = (what: string) => new QueryError("bad-param", `${where}: parameter "${name}" ${what}.`);
      switch (spec.kind) {
        case "string":
          if (typeof v !== "string") throw bad("must be a string");
          break;
        case "number":
          if (typeof v !== "number" || !Number.isFinite(v)) throw bad("must be a finite number");
          break;
        case "boolean":
          if (typeof v !== "boolean") throw bad("must be true or false");
          break;
        case "string[]":
          if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) throw bad("must be a list of strings");
          break;
        case "term":
          if (typeof v !== "string" || !(VOCABULARY as readonly string[]).includes(v)) throw bad(`must be a vocabulary term (${VOCABULARY.join(", ")})`);
          break;
        case "domain":
          if (typeof v !== "string" || !domains.has(v)) throw bad(`names domain ${JSON.stringify(v)}, which the model does not declare`);
          break;
      }
      out[name] = v;
    }
    return out;
  };

  const expandResolved = (template: QueryTemplate, values: Record<string, unknown>): Expansion => {
    const structural = Object.entries(template.params)
      .filter(([, s]) => s.kind === "term" || s.kind === "domain")
      .map(([n]) => [n, values[n]]);
    const key = `${template.name}\u0000${JSON.stringify(structural)}`;
    const hit = cache.get(key);
    if (hit) return hit;

    const valueOf = (p: Placeholder) => p.literal ?? [values[p.param!] as string];
    // Hierarchy and types placeholders have one expansion each.
    let empty = false;
    const text = template.cypher.replaceAll(LABEL_PLACEHOLDER, (whole, kind: string, body: string) => {
      const p = parsePlaceholder(template, kind, body);
      if (p.kind === "term") return whole;
      const domain = valueOf(p)[0]!;
      if (p.kind === "hierarchy") {
        const rel = domains.get(domain)?.hierarchy_relation;
        if (!rel) throw new QueryError("no-hierarchy", `Query "${template.name}": domain "${domain}" has no hierarchy relation.`);
        return `:${ident(rel)}`;
      }
      const types = model.types.filter((t) => t.domain === domain).map((t) => t.name).sort();
      if (types.length === 0) empty = true;
      return `:${types.map(ident).join(":")}`;
    });

    // Term placeholders: each occurrence has a forward set and an inverse set (behaviour 2).
    const occurrences: { forward: string[]; inverse: string[] }[] = [];
    for (const m of text.matchAll(TERM_PATTERN)) {
      const terms = new Set(valueOf(parsePlaceholder(template, "term", m[3]!)));
      const rels = model.relations.filter((r) => r.vocabulary && terms.has(r.vocabulary));
      const forward = rels.filter((r) => !r.inverse).map((r) => r.type).sort();
      const inverse = rels.filter((r) => r.inverse).map((r) => r.type).sort();
      if (forward.length + inverse.length === 0) empty = true;
      occurrences.push({ forward, inverse });
    }
    const params = valueParamsOf(template);
    if (empty) {
      const out = { statements: [], params };
      cache.set(key, out);
      return out;
    }
    let branches = 1;
    for (const o of occurrences) branches *= (o.forward.length > 0 ? 1 : 0) + (o.inverse.length > 0 ? 1 : 0);
    if (branches > MAX_BRANCHES) {
      throw new QueryError("too-many-branches", `Query "${template.name}" expands to ${branches} branches; the limit is ${MAX_BRANCHES}.`);
    }
    // Each branch picks, per occurrence, the forward or the inverse set.
    let choices: boolean[][] = [[]];
    for (const o of occurrences) {
      const opts = [...(o.forward.length > 0 ? [false] : []), ...(o.inverse.length > 0 ? [true] : [])];
      choices = choices.flatMap((c) => opts.map((x) => [...c, x]));
    }
    const statements = choices.map((choice) => {
      let i = 0;
      return text.replaceAll(TERM_PATTERN, (_w, left: string, variable: string, _body: string, right: string) => {
        const o = occurrences[i]!;
        const reversed = choice[i++];
        const labels = (reversed ? o.inverse : o.forward).map(ident).join("|");
        const forwardArrow = left === "-" && right === "->";
        const pointsRight = reversed ? !forwardArrow : forwardArrow;
        return pointsRight ? `-[${variable}:${labels}]->` : `<-[${variable}:${labels}]-`;
      });
    });
    const out = { statements, params };
    cache.set(key, out);
    return out;
  };

  const template = (name: string) => {
    const t = byName.get(name);
    if (!t) throw new QueryError("unknown-query", `There is no named query "${name}".`);
    return t;
  };

  return {
    templates: byName,
    expand(name, params = {}) {
      const t = template(name);
      return expandResolved(t, resolveParams(t, params));
    },
    async run(store, name, params = {}) {
      const t = template(name);
      const values = resolveParams(t, params);
      const expansion = expandResolved(t, values);
      const args = Object.fromEntries(expansion.params.map((p) => [p, values[p]]));
      const rows: Row[] = [];
      for (const statement of expansion.statements) rows.push(...(await store.readQuery(statement, args)));
      if (t.sort) {
        const cols = t.sort;
        rows.sort((a, b) => {
          for (const c of cols) {
            const d = compare(a[c], b[c]);
            if (d !== 0) return d;
          }
          return 0;
        });
      }
      return rows;
    },
  };
}
