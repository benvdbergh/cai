import type {
  Band,
  CatalogEntry,
  DiagramEdit,
  Domain,
  GraphEdge,
  GraphModel,
  GraphNode,
  GroupBy,
  LayerFilter,
  MatrixModel,
  NodeState,
  ScopeRow,
  StateFilter,
  TreeRow,
  Viewpoint,
  ViewpointBundle,
} from "./types.ts";
import { BOX_H, BOX_W } from "./types.ts";

export function emptyDiagram(): DiagramEdit {
  return { mode: "saved", positions: {}, added: [], addedEdges: [], retired: [], renames: [] };
}

export function domainTitle(domains: Domain[], id: string): string {
  return domains.find((domain) => domain.id === id)?.title ?? id;
}

export function slug(title: string): string {
  const value = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return value || "viewpoint";
}

export function uniqueId(base: string, ids: string[]): string {
  if (!ids.includes(base)) return base;
  let index = 2;
  while (ids.includes(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

export function missingPositionIds(positions: Record<string, [number, number]>, nodeIds: Set<string>): string[] {
  return Object.keys(positions)
    .filter((id) => !nodeIds.has(id))
    .sort();
}

export function allowedRelations(catalog: CatalogEntry[], fromType: string, toType: string): CatalogEntry[] {
  return catalog.filter((entry) => entry.from === fromType && entry.to === toType);
}

export function relationChoices(bundle: ViewpointBundle, domainIds: string[]): string[] {
  const names = new Set<string>();
  for (const entry of bundle.catalog) names.add(entry.relation);
  for (const domain of bundle.domains) {
    if (domainIds.includes(domain.id)) names.add(domain.hierarchy);
  }
  return [...names].sort();
}

export function validate(vp: Viewpoint, domains: Domain[]): string[] {
  const errors: string[] = [];
  if (!vp.title.trim()) errors.push("Title is required.");
  if (vp.domains.length === 0) errors.push("Pick at least one domain.");
  const allowed = new Set(
    domains.filter((domain) => vp.domains.includes(domain.id)).flatMap((domain) => domain.types),
  );
  for (const type of vp.types) {
    if (!allowed.has(type)) errors.push(`Type ${type} is not in the selected domains.`);
  }
  const parsed = parseMeasure(vp.measure);
  if (!parsed) {
    errors.push("Measure must be count(REL), has(REL), share(expectation-id), or a numeric property.");
  } else if ((parsed.kind === "count" || parsed.kind === "has") && !vp.relations.includes(parsed.arg)) {
    errors.push(`Measure references ${parsed.arg}, which is not in the relations to follow.`);
  }
  if ((vp.layout === "diagram" || vp.layout === "matrix") && vp.relations.length === 0) {
    const noun = vp.layout === "diagram" ? "Diagram" : "Matrix";
    errors.push(`${noun} layout needs at least one relation to follow.`);
  }
  return errors;
}

export function toYaml(vp: Viewpoint, positions?: Record<string, { x: number; y: number }>): string {
  const lines = [`id: ${vp.id}`, `title: ${quote(vp.title)}`];
  if (vp.question.trim()) lines.push(`question: ${quote(vp.question)}`);
  lines.push(
    "scope:",
    `  domains: [${vp.domains.join(", ")}]`,
    `  types: [${vp.types.join(", ")}]`,
    `  relations: [${vp.relations.join(", ")}]`,
    `  depth: ${vp.depth}`,
    `  state: ${vp.state}`,
    `  layer: ${vp.layer}`,
    `  where: ${whereYaml(vp.where)}`,
    `layout: ${vp.layout}`,
    `group_by: ${vp.groupBy}`,
    `measure: ${vp.measure}`,
  );
  const pos = positions ?? fromTuples(vp.positions);
  const ids = Object.keys(pos).sort();
  if (vp.layout === "diagram" && ids.length > 0) {
    lines.push("diagram:", "  positions:");
    for (const id of ids) {
      const point = pos[id];
      if (!point) continue;
      lines.push(`    ${id}: [${Math.round(point.x)}, ${Math.round(point.y)}]`);
    }
  }
  return lines.join("\n");
}

export function unifiedDiff(before: string, after: string): string {
  if (before === after) return "";
  const left = before.length > 0 ? before.split("\n") : [];
  const right = after.length > 0 ? after.split("\n") : [];
  const next = Array.from({ length: left.length + 1 }, () => new Array<number>(right.length + 1).fill(0));
  for (let row = left.length - 1; row >= 0; row -= 1) {
    for (let col = right.length - 1; col >= 0; col -= 1) {
      const down = next[row + 1]?.[col] ?? 0;
      const across = next[row]?.[col + 1] ?? 0;
      next[row]![col] = left[row] === right[col] ? (next[row + 1]?.[col + 1] ?? 0) + 1 : Math.max(down, across);
    }
  }
  const out: string[] = [];
  let row = 0;
  let col = 0;
  while (row < left.length && col < right.length) {
    if (left[row] === right[col]) {
      out.push(`  ${left[row] ?? ""}`);
      row += 1;
      col += 1;
    } else if ((next[row + 1]?.[col] ?? 0) >= (next[row]?.[col + 1] ?? 0)) {
      out.push(`- ${left[row] ?? ""}`);
      row += 1;
    } else {
      out.push(`+ ${right[col] ?? ""}`);
      col += 1;
    }
  }
  while (row < left.length) out.push(`- ${left[row++] ?? ""}`);
  while (col < right.length) out.push(`+ ${right[col++] ?? ""}`);
  return out.join("\n");
}

export function scopeRows(vp: Viewpoint, bundle: ViewpointBundle): ScopeRow[] {
  const byId = new Map(bundle.nodes.map((node) => [node.id, node]));
  const edges = visibleEdges(vp, bundle, byId);
  const parsed = parseMeasure(vp.measure);
  const binary = parsed?.kind === "has" || parsed?.kind === "share";
  return bundle.nodes
    .filter((node) => inScope(vp, node))
    .map((node) => {
      const value = measureValue(vp, bundle, node, edges, byId);
      const links = linkText(vp, edges, node, byId);
      return {
        id: node.id,
        name: node.name,
        type: node.type,
        domain: node.domain,
        value,
        band: bandFor(value, binary),
        group: groupLabel(vp.groupBy, node, byId, bundle.domains),
        links,
        target: node.state === "target",
        parent: node.parent,
      };
    })
    .filter((row) => whereOk(vp.where, byId.get(row.id), row.value));
}

export function treeRows(vp: Viewpoint, bundle: ViewpointBundle): TreeRow[] {
  const rows = scopeRows(vp, bundle);
  const byId = new Map(bundle.nodes.map((node) => [node.id, node]));
  const set = new Map<string, { node: GraphNode; context: boolean }>();
  for (const row of rows) {
    const node = byId.get(row.id);
    if (node) set.set(row.id, { node, context: false });
  }
  for (const row of rows) {
    let parent = byId.get(row.id)?.parent ?? "";
    while (parent) {
      const node = byId.get(parent);
      if (!node) break;
      if (!set.has(parent) && nodeVisible(vp, node)) set.set(parent, { node, context: true });
      parent = node.parent;
    }
  }
  const out: TreeRow[] = [];
  const seen = new Set<string>();
  const walk = (id: string, level: number): void => {
    if (level >= vp.depth || seen.has(id)) return;
    const entry = set.get(id);
    if (!entry) return;
    seen.add(id);
    out.push({
      id,
      name: entry.node.name,
      type: entry.node.type,
      level,
      target: entry.node.state === "target",
      context: entry.context,
    });
    for (const child of set.values()) {
      if (child.node.parent === id) walk(child.node.id, level + 1);
    }
  };
  for (const entry of set.values()) {
    if (!set.has(entry.node.parent)) walk(entry.node.id, 0);
  }
  return out;
}

export function matrixModel(vp: Viewpoint, bundle: ViewpointBundle): MatrixModel {
  const rows = scopeRows(vp, bundle).slice(0, 14);
  const byId = new Map(bundle.nodes.map((node) => [node.id, node]));
  const edges = visibleEdges(vp, bundle, byId).filter((edge) => vp.relations.includes(edge.relation));
  const columnIds: string[] = [];
  for (const row of rows) {
    for (const edge of edges) {
      if (edge.from !== row.id && edge.to !== row.id) continue;
      const other = edge.from === row.id ? edge.to : edge.from;
      if (!columnIds.includes(other)) columnIds.push(other);
    }
  }
  const columns = columnIds.slice(0, 7).map((id) => ({ id, name: byId.get(id)?.name ?? id }));
  return {
    columns,
    rows: rows.map((row) => ({
      id: row.id,
      name: row.name,
      cells: columns.map((column) => {
        const hits = edges.filter(
          (edge) =>
            (edge.from === row.id && edge.to === column.id) || (edge.from === column.id && edge.to === row.id),
        );
        return { text: hits.length > 0 ? String(hits.length) : "", on: hits.length > 0, target: hits.some((edge) => edge.state === "target") };
      }),
    })),
  };
}

export function graphModel(vp: Viewpoint, bundle: ViewpointBundle): GraphModel {
  const rows = scopeRows(vp, bundle);
  const byId = new Map(bundle.nodes.map((node) => [node.id, node]));
  const edges = visibleEdges(vp, bundle, byId).filter((edge) => vp.relations.includes(edge.relation));
  const ids = rows.slice(0, 8).map((row) => row.id);
  for (const edge of edges) {
    if (ids.length >= 11) break;
    for (const id of [edge.from, edge.to]) {
      if (ids.length >= 11) break;
      if (!ids.includes(id) && (ids.includes(edge.from) || ids.includes(edge.to))) ids.push(id);
    }
  }
  const nodes = ids.map((id, index) => {
    const node = byId.get(id);
    const angle = (index / Math.max(ids.length, 1)) * Math.PI * 2 - Math.PI / 2;
    return {
      id,
      name: node?.name ?? id,
      x: Math.round(320 + 220 * Math.cos(angle)),
      y: Math.round(160 + 110 * Math.sin(angle)),
      target: node?.state === "target",
      inScope: rows.some((row) => row.id === id),
    };
  });
  const at = new Map(nodes.map((node) => [node.id, node]));
  const lines = edges
    .filter((edge) => at.has(edge.from) && at.has(edge.to))
    .map((edge) => {
      const from = at.get(edge.from);
      const to = at.get(edge.to);
      return {
        key: `${edge.from}:${edge.relation}:${edge.to}:${edge.state}`,
        x1: from?.x ?? 0,
        y1: from?.y ?? 0,
        x2: to?.x ?? 0,
        y2: to?.y ?? 0,
        target: edge.state === "target",
      };
    });
  return { nodes, lines };
}

export interface DiagramItem {
  id: string;
  name: string;
  type: string;
  domain: string;
  state: NodeState;
  pending: boolean;
}

export function autoPositions(items: DiagramItem[], domains: Domain[]): Record<string, { x: number; y: number }> {
  const columns = domains.filter((domain) => items.some((item) => item.domain === domain.id));
  const positions: Record<string, { x: number; y: number }> = {};
  columns.forEach((domain, column) => {
    const members = items
      .filter((item) => item.domain === domain.id)
      .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
    members.forEach((item, row) => {
      positions[item.id] = { x: 24 + column * 220, y: 24 + row * (BOX_H + 16) };
    });
  });
  return positions;
}

export function pendingLines(edit: DiagramEdit, nameOf: (id: string) => string): string[] {
  const lines: string[] = [];
  const retired = new Set(edit.retired.map((item) => item.id));
  for (const node of edit.added) {
    if (!node.applied && !retired.has(node.id)) lines.push(`+ ${node.type} ${node.name} (${node.state})`);
  }
  for (const edge of edit.addedEdges) {
    if (!edge.applied) lines.push(`+ ${edge.relation}: ${nameOf(edge.from)} > ${nameOf(edge.to)}`);
  }
  for (const rename of edit.renames) {
    if (!rename.applied) lines.push(`~ rename ${rename.id}: ${rename.from} -> ${rename.to}`);
  }
  for (const item of edit.retired) {
    if (!item.applied) lines.push(`- retire ${item.name}`);
  }
  return lines;
}

export function pipelinePreview(vp: Viewpoint): string {
  return [
    "automation: ingest-for-question",
    `viewpoint: ${vp.id}`,
    `question: ${vp.question}`,
    "dry-run: true",
    "step: completeness.for-viewpoint",
    "step: gaps.to-search-plan",
    "step: ingest.pull",
    "step: extract-for-gaps",
    "step: ingest.apply",
    "step: completeness.for-viewpoint",
    "step: write reviews note",
  ].join("\n");
}

export function validPositions(
  positions: Record<string, [number, number]>,
  nodeIds: Set<string>,
): Record<string, { x: number; y: number }> {
  const out: Record<string, { x: number; y: number }> = {};
  for (const [id, pair] of Object.entries(positions)) {
    if (!pair || !nodeIds.has(id)) continue;
    out[id] = { x: pair[0], y: pair[1] };
  }
  return out;
}

export function tuplesFrom(points: Record<string, { x: number; y: number }>): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  for (const [id, point] of Object.entries(points)) {
    if (!point) continue;
    out[id] = [Math.round(point.x), Math.round(point.y)];
  }
  return out;
}

function quote(value: string): string {
  if (/^[A-Za-z0-9][A-Za-z0-9 .'-]*$/.test(value)) return value;
  return JSON.stringify(value);
}

function whereYaml(where: string): string {
  const match = /^(\w+)\s*:\s*(.+)$/.exec(where.trim());
  if (!match) return where.trim() ? `{ text: ${JSON.stringify(where.trim())} }` : "{}";
  return `{ ${match[1]}: ${match[2]?.trim() ?? ""} }`;
}

function fromTuples(positions: Record<string, [number, number]>): Record<string, { x: number; y: number }> {
  const out: Record<string, { x: number; y: number }> = {};
  for (const [id, pair] of Object.entries(positions)) {
    if (!pair) continue;
    out[id] = { x: pair[0], y: pair[1] };
  }
  return out;
}

type ParsedMeasure =
  | { kind: "count" | "has" | "share"; arg: string }
  | { kind: "prop"; arg: string };

function parseMeasure(measure: string): ParsedMeasure | null {
  const match = /^(count|has|share)\(\s*([A-Za-z0-9_-]+)\s*\)$/.exec(measure.trim());
  if (match?.[1] && match[2]) return { kind: match[1] as "count" | "has" | "share", arg: match[2] };
  if (/^[A-Za-z][A-Za-z0-9_]*$/.test(measure.trim())) return { kind: "prop", arg: measure.trim() };
  return null;
}

function stateOk(filter: StateFilter, state: NodeState): boolean {
  return filter === "both" || filter === state;
}

function layerOk(filter: LayerFilter, layer: GraphNode["layer"]): boolean {
  return layer === "core" || filter === "core+working";
}

function nodeVisible(vp: Viewpoint, node: GraphNode): boolean {
  return layerOk(vp.layer, node.layer) && stateOk(vp.state, node.state);
}

function inScope(vp: Viewpoint, node: GraphNode): boolean {
  return nodeVisible(vp, node) && vp.domains.includes(node.domain) && (vp.types.length === 0 || vp.types.includes(node.type));
}

function visibleEdges(vp: Viewpoint, bundle: ViewpointBundle, byId: Map<string, GraphNode>): GraphEdge[] {
  return bundle.edges.filter((edge) => {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    return !!from && !!to && stateOk(vp.state, edge.state) && nodeVisible(vp, from) && nodeVisible(vp, to);
  });
}

function measureValue(
  vp: Viewpoint,
  bundle: ViewpointBundle,
  node: GraphNode,
  edges: GraphEdge[],
  byId: Map<string, GraphNode>,
): number {
  const parsed = parseMeasure(vp.measure);
  if (!parsed) return 0;
  if (parsed.kind === "prop") return node.properties?.[parsed.arg] ?? 0;
  if (parsed.kind === "share") {
    if (parsed.arg !== "cap-has-owner") return 0;
    return edges.some((edge) => edge.relation === "OWNED_BY" && (edge.from === node.id || edge.to === node.id)) ? 1 : 0;
  }
  const domain = bundle.domains.find((item) => item.id === node.domain);
  const count =
    domain && parsed.arg === domain.hierarchy
      ? bundle.nodes.filter((item) => item.parent === node.id && nodeVisible(vp, item)).length
      : edges.filter((edge) => edge.relation === parsed.arg && (edge.from === node.id || edge.to === node.id)).length;
  return parsed.kind === "has" ? (count > 0 ? 1 : 0) : count;
}

function whereOk(where: string, node: GraphNode | undefined, value: number): boolean {
  if (!node) return false;
  const text = where.trim();
  if (!text) return true;
  const match = /^(\w+)\s*:\s*(.+)$/.exec(text);
  if (!match) return `${node.name} ${node.id}`.toLowerCase().includes(text.toLowerCase());
  const key = match[1]?.toLowerCase() ?? "";
  const expected = match[2]?.trim().toLowerCase() ?? "";
  if (key === "measure") return String(value) === expected;
  const field =
    key === "domain"
      ? node.domain
      : key === "name"
        ? node.name
        : key === "status"
          ? node.status
          : key === "type"
            ? node.type
            : key === "state"
              ? node.state
              : key === "id"
                ? node.id
                : undefined;
  return field !== undefined && field.toLowerCase() === expected;
}

function groupLabel(groupBy: GroupBy, node: GraphNode, byId: Map<string, GraphNode>, domains: Domain[]): string {
  if (groupBy === "parent") {
    if (!node.parent) return "(no parent)";
    return byId.get(node.parent)?.name ?? "(no parent)";
  }
  if (groupBy === "type") return node.type;
  if (groupBy === "domain") return domainTitle(domains, node.domain);
  return "All";
}

function linkText(vp: Viewpoint, edges: GraphEdge[], node: GraphNode, byId: Map<string, GraphNode>): string {
  const links = edges
    .filter((edge) => vp.relations.includes(edge.relation) && (edge.from === node.id || edge.to === node.id))
    .map((edge) =>
      edge.from === node.id
        ? `${edge.relation} > ${byId.get(edge.to)?.name ?? edge.to}`
        : `${byId.get(edge.from)?.name ?? edge.from} > ${edge.relation}`,
    );
  if (links.length === 0) return "none";
  const extra = links.length > 3 ? ` (+${links.length - 3})` : "";
  return `${links.slice(0, 3).join("; ")}${extra}`;
}

function bandFor(value: number, binary: boolean): Band {
  if (value <= 0) return "fail";
  if (value === 1 && !binary) return "warn";
  return "ok";
}

export function canvasSize(points: { x: number; y: number }[]): { width: number; height: number } {
  let width = 640;
  let height = 320;
  for (const point of points) {
    width = Math.max(width, point.x + BOX_W + 48);
    height = Math.max(height, point.y + BOX_H + 48);
  }
  return { width, height };
}
