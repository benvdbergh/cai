/** Relation catalog and impact rows. The view calls GET /model and POST /graph/query. */

export const CORE_ID = /^[A-Za-z][A-Za-z0-9]*-[0-9a-fA-F]{8}-[0-9a-fA-F]{4}$/;

export type Direction = "dependents" | "dependencies";

export type NodeState = "baseline" | "target";

export interface TermRow {
  term: string;
  readsAs: string;
  example: string;
}

export interface PairRow {
  type: string;
  term: string;
  example: string;
}

export interface PairGroup {
  pair: string;
  rows: PairRow[];
}

export interface UnmappedRow {
  type: string;
  between: string;
  domains: string;
}

export interface Catalog {
  terms: TermRow[];
  pairs: PairGroup[];
  unmapped: UnmappedRow[];
  domains: { id: string; title: string }[];
}

export interface ImpactRow {
  id: string;
  title: string;
  domain: string;
  term: string;
  relation: string;
  via: string;
  distance: number;
  state: NodeState;
}

export interface ImpactGroup {
  domain: string;
  rows: ImpactRow[];
}

interface TypeRef {
  name: string;
  domain: string;
}

interface RelationRef {
  type: string;
  from: string[];
  to: string[];
  term: string;
  inverse: boolean;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function textList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

/** The example reads along the term. An inverse relation swaps its ends and shows the term. */
function exampleOf(from: readonly string[], type: string, to: readonly string[], inverse = false, term = ""): string {
  const left = from[0] ?? "entity";
  const right = to[0] ?? "entity";
  if (inverse) return `${right} ${term || type} ${left}`;
  return `${left} ${type} ${right}`;
}

function pairLabel(from: readonly string[], to: readonly string[], types: readonly TypeRef[], titles: ReadonlyMap<string, string>): string {
  const domainOf = new Map(types.map((type) => [type.name, type.domain]));
  const side = (names: readonly string[]) => {
    const labels = [...new Set(names.map((name) => titles.get(domainOf.get(name) ?? "") ?? domainOf.get(name) ?? "").filter((label) => label !== ""))];
    labels.sort();
    return labels.join(" and ");
  };
  const left = side(from);
  const right = side(to);
  if (left === "" && right === "") return "Unknown pair";
  if (left === right) return `${left} (within domain)`;
  return `${left} to ${right}`;
}

export function catalogEmpty(catalog: Catalog): boolean {
  return catalog.terms.length === 0 && catalog.pairs.length === 0 && catalog.unmapped.length === 0;
}

export function readCatalog(value: unknown): Catalog {
  const body = asRecord(value);
  const domains = (Array.isArray(body?.domains) ? body.domains : []).flatMap((raw) => {
    const row = asRecord(raw);
    const id = text(row?.id);
    if (id === "") return [];
    return [{ id, title: text(row?.title) || id }];
  });
  const titles = new Map(domains.map((domain) => [domain.id, domain.title]));
  const types: TypeRef[] = (Array.isArray(body?.types) ? body.types : []).flatMap((raw) => {
    const row = asRecord(raw);
    const name = text(row?.name);
    if (name === "") return [];
    return [{ name, domain: text(row?.domain) }];
  });
  const relations: RelationRef[] = (Array.isArray(body?.relations) ? body.relations : []).flatMap((raw) => {
    const row = asRecord(raw);
    const type = text(row?.type);
    if (type === "") return [];
    return [{ type, from: textList(row?.from), to: textList(row?.to), term: text(row?.vocabulary), inverse: row?.inverse === true }];
  });
  const vocab = Array.isArray(body?.vocabulary) ? body.vocabulary : [];
  const terms: TermRow[] = [];
  for (const raw of vocab) {
    const row = asRecord(raw);
    const term = text(row?.term);
    if (term === "") continue;
    const listed = Array.isArray(row?.relations) ? row.relations : [];
    const first = asRecord(listed[0]);
    const from = textList(first?.from);
    const to = textList(first?.to);
    const type = text(first?.type);
    terms.push({
      term,
      readsAs: text(row?.reads_as),
      example: type === "" ? "none" : exampleOf(from.length > 0 ? from : ["entity"], type, to, first?.inverse === true, term),
    });
  }
  const pairs: PairGroup[] = [];
  for (const relation of relations) {
    if (relation.term === "") continue;
    const pair = pairLabel(relation.from, relation.to, types, titles);
    const row = { type: relation.type, term: relation.term, example: exampleOf(relation.from, relation.type, relation.to, relation.inverse, relation.term) };
    const found = pairs.find((group) => group.pair === pair);
    if (found) found.rows.push(row);
    else pairs.push({ pair, rows: [row] });
  }
  const unmappedNames = Array.isArray(body?.unmapped) ? body.unmapped.filter((item): item is string => typeof item === "string") : [];
  const unmapped = unmappedNames.map((type) => {
    const relation = relations.find((item) => item.type === type);
    return {
      type,
      between: relation ? `${relation.from.join(", ")} to ${relation.to.join(", ")}` : type,
      domains: relation ? pairLabel(relation.from, relation.to, types, titles) : "Unknown pair",
    };
  });
  return { terms, pairs, unmapped, domains };
}

export function readImpactRows(value: unknown): ImpactRow[] {
  const rows = asRecord(value)?.rows;
  if (!Array.isArray(rows)) return [];
  const out: ImpactRow[] = [];
  for (const raw of rows) {
    const row = asRecord(raw);
    const id = text(row?.id);
    if (id === "") continue;
    out.push({
      id,
      title: text(row?.title) || id,
      domain: text(row?.domain),
      term: text(row?.term),
      relation: text(row?.relation),
      via: text(row?.via),
      distance: typeof row?.distance === "number" ? row.distance : 0,
      state: row?.state === "target" ? "target" : "baseline",
    });
  }
  return out;
}

export function groupImpact(rows: readonly ImpactRow[], titles: ReadonlyMap<string, string>): ImpactGroup[] {
  const groups: ImpactGroup[] = [];
  for (const row of rows) {
    const domain = titles.get(row.domain) ?? (row.domain || "Unknown domain");
    const found = groups.find((group) => group.domain === domain);
    if (found) found.rows.push(row);
    else groups.push({ domain, rows: [row] });
  }
  return groups;
}
