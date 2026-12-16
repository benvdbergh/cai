/**
 * Domain dashboard model. The model chooses the view kind (D56): a domain whose hierarchy relation
 * has the term composition or aggregation gets the hierarchy view. A domain ID never decides it.
 */
import type { ModelLabels } from "../../graph/index.ts";

export const CORE_ID = /^[A-Za-z][A-Za-z0-9]*-[0-9a-fA-F]{8}-[0-9a-fA-F]{4}$/;

export type DashboardKind = "hierarchy" | "generic";

export const HIERARCHY_TERMS: ReadonlySet<string> = new Set(["composition", "aggregation"]);
export const ASSIGNMENT_TERM = "assignment";

export type NodeState = "baseline" | "target";

export interface DomainInfo {
  id: string;
  title: string;
  description: string;
  root: string;
  hierarchy: string;
  overlay: string;
  hub: string;
}

export interface TypeInfo {
  name: string;
  prefix: string;
  domain: string;
  label: string;
}

export interface RelationInfo {
  type: string;
  from: string[];
  to: string[];
  term: string;
  inverse?: boolean;
}

export interface EntityNode {
  id: string;
  domain: string;
  title: string;
  type: string;
  label: string;
  parentId: string;
  /** More parents over the hierarchy relation: hierarchies need not be clean trees (03). */
  otherParents?: string[];
  state: NodeState;
  folder: string;
  expectedFolder: string;
  body: string[];
  retired: boolean;
  /** The node's status column, when caid sent it. */
  status?: string;
  /** Vault-relative path to the primary linked note, when loaded from GET /node. */
  notePath?: string;
}

export interface DomainLink {
  fromId: string;
  fromTitle: string;
  fromDomain: string;
  relation: string;
  term: string;
  toId: string;
  toTitle: string;
  toDomain: string;
  state: NodeState;
  /** The stored direction runs against the term's reading (03 · Relations). */
  inverse?: boolean;
}

export interface DomainBundle {
  domains: DomainInfo[];
  types: TypeInfo[];
  relations: RelationInfo[];
  nodes: EntityNode[];
  links: DomainLink[];
}

export interface LinkGroup {
  title: string;
  links: DomainLink[];
}

export interface DashboardChoice {
  kind: DashboardKind;
  /** The domain names a hierarchy relation that the relation catalog does not have. */
  missingRelation: boolean;
}

export function dashboardKind(domain: DomainInfo, relations: readonly RelationInfo[]): DashboardChoice {
  if (domain.hierarchy === "") return { kind: "generic", missingRelation: false };
  const relation = relations.find((item) => item.type === domain.hierarchy);
  if (!relation) return { kind: "generic", missingRelation: true };
  return { kind: HIERARCHY_TERMS.has(relation.term) ? "hierarchy" : "generic", missingRelation: false };
}

export function hasDrift(node: EntityNode): boolean {
  return node.folder !== "" && node.expectedFolder !== "" && node.folder !== node.expectedFolder;
}

export function isRetiredStatus(status: string | undefined): status is "deprecated" | "archived" {
  return status === "deprecated" || status === "archived";
}

/** The link as it reads along its term: an inverse relation swaps its ends and shows the term. */
export function readLink(link: DomainLink): DomainLink {
  if (!link.inverse) return link;
  return {
    ...link,
    fromId: link.toId,
    fromTitle: link.toTitle,
    fromDomain: link.toDomain,
    toId: link.fromId,
    toTitle: link.fromTitle,
    toDomain: link.fromDomain,
    relation: link.term || link.relation,
    inverse: false,
  };
}

/**
 * Set each node's expected folder from its parent's folder. Both folders must be known:
 * an unknown folder gives no expectation, so no drift.
 */
export function markDrift(nodes: readonly EntityNode[]): EntityNode[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  return nodes.map((node) => {
    const parent = byId.get(node.parentId);
    if (node.folder === "" || !parent || parent.folder === "") return node;
    const base = parent.folder.replace(/\/$/, "");
    const expectedFolder = node.folder.startsWith(`${base}/`) ? node.folder : `${base}/${node.folder.split("/").pop() ?? ""}`;
    return { ...node, expectedFolder };
  });
}

export function slug(title: string): string {
  const text = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return text === "" ? "entity" : text;
}

export function folderUnder(parent: EntityNode, title: string): string {
  const base = parent.folder.replace(/\/$/, "");
  return `${base}/${slug(title)}`;
}

export function nextCoreId(prefix: string, used: ReadonlySet<string>): string {
  let n = 1;
  while (n < 0xfffffff) {
    const id = `${prefix}-${n.toString(16).padStart(8, "0")}-e5f6`;
    if (!used.has(id)) return id;
    n += 1;
  }
  return `${prefix}-ffffffff-e5f6`;
}

export function pickDomain(domains: readonly DomainInfo[], requested?: string): string {
  if (requested && domains.some((domain) => domain.id === requested)) return requested;
  return domains[0]?.id ?? "";
}

/** Each hierarchy edge as parent and child, for parents that are in `nodes`. */
export function hierarchyEdges(nodes: readonly EntityNode[]): { parent: string; child: string }[] {
  const ids = new Set(nodes.map((node) => node.id));
  return nodes.flatMap((node) =>
    [node.parentId, ...(node.otherParents ?? [])]
      .filter((parent) => parent !== "" && parent !== node.id && ids.has(parent))
      .map((parent) => ({ parent, child: node.id })),
  );
}

/** The nodes a reader reaches from the top through branches that are not collapsed. */
export function visibleNodes(nodes: readonly EntityNode[], folded: ReadonlySet<string>): EntityNode[] {
  const edges = hierarchyEdges(nodes);
  const below = (id: string) => edges.filter((edge) => edge.parent === id).map((edge) => edge.child);
  const reach = (start: readonly string[], into: Set<string>, stopAt: ReadonlySet<string>) => {
    const queue = [...start];
    while (queue.length > 0) {
      const id = queue.shift()!;
      if (into.has(id)) continue;
      into.add(id);
      if (!stopAt.has(id)) queue.push(...below(id));
    }
  };
  const hasParent = new Set(edges.map((edge) => edge.child));
  const shown = new Set<string>();
  reach(nodes.filter((node) => !hasParent.has(node.id)).map((node) => node.id), shown, folded);
  // A cycle has no top: start it at a node that no collapsed branch hides.
  const hidden = new Set<string>();
  for (const id of folded) {
    const under = new Set<string>();
    reach(below(id), under, new Set());
    under.delete(id);
    for (const item of under) hidden.add(item);
  }
  for (const node of nodes) if (!shown.has(node.id) && !hidden.has(node.id)) reach([node.id], shown, folded);
  return nodes.filter((node) => shown.has(node.id));
}

/** Labels for the shared graph module, from the parsed model. */
export function modelLabels(bundle: Pick<DomainBundle, "domains" | "types" | "relations">): ModelLabels {
  return {
    typeLabels: new Map(bundle.types.map((type) => [type.name, type.label])),
    domainTitles: domainTitles(bundle.domains),
    terms: new Map(bundle.relations.map((relation) => [relation.type, relation.term || null])),
    readings: new Map(),
  };
}

export function nodesIn(bundle: DomainBundle, domainId: string): EntityNode[] {
  return bundle.nodes.filter((node) => node.domain === domainId);
}

export function roots(nodes: readonly EntityNode[]): EntityNode[] {
  const ids = new Set(nodes.map((node) => node.id));
  return nodes.filter((node) => node.parentId === "" || !ids.has(node.parentId));
}

export function childrenOf(nodes: readonly EntityNode[], parentId: string): EntityNode[] {
  return nodes.filter((node) => node.parentId === parentId);
}

export function descendantIds(nodes: readonly EntityNode[], id: string): Set<string> {
  const out = new Set<string>();
  const walk = (parentId: string) => {
    for (const node of nodes) {
      if (node.parentId !== parentId || out.has(node.id)) continue;
      out.add(node.id);
      walk(node.id);
    }
  };
  walk(id);
  return out;
}

export function crumbs(nodes: readonly EntityNode[], id: string): EntityNode[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const chain: EntityNode[] = [];
  const seen = new Set<string>();
  let parent = byId.get(id)?.parentId ?? "";
  while (parent !== "" && !seen.has(parent)) {
    seen.add(parent);
    const node = byId.get(parent);
    if (!node) break;
    chain.unshift(node);
    parent = node.parentId;
  }
  return chain;
}

export function groupsByType(nodes: readonly EntityNode[]): { label: string; type: string; nodes: EntityNode[] }[] {
  const groups: { label: string; type: string; nodes: EntityNode[] }[] = [];
  for (const node of nodes) {
    const found = groups.find((group) => group.type === node.type);
    if (found) found.nodes.push(node);
    else groups.push({ label: node.label, type: node.type, nodes: [node] });
  }
  return groups;
}

function pushGroup(groups: LinkGroup[], title: string, link: DomainLink): void {
  const found = groups.find((group) => group.title === title);
  if (found) found.links.push(link);
  else groups.push({ title, links: [link] });
}

export function linkGroups(
  domainId: string,
  links: readonly DomainLink[],
  titles: ReadonlyMap<string, string>,
): { outgoing: LinkGroup[]; incoming: LinkGroup[] } {
  const outgoing: LinkGroup[] = [];
  const incoming: LinkGroup[] = [];
  for (const stored of links) {
    // Group each link along its term, so an inverse relation reads in the term direction.
    const link = readLink(stored);
    if (link.fromDomain === domainId && link.toDomain !== domainId) {
      pushGroup(outgoing, titles.get(link.toDomain) ?? link.toDomain, link);
    }
    if (link.toDomain === domainId && link.fromDomain !== domainId) {
      pushGroup(incoming, titles.get(link.fromDomain) ?? link.fromDomain, link);
    }
  }
  return { outgoing, incoming };
}

export interface AssignedItem {
  id: string;
  title: string;
  domain: string;
  relation: string;
}

/** Items in other domains whose relation to the node has the term assignment. A relation's name never counts. */
export function assignments(links: readonly DomainLink[], nodeId: string, domainId: string): AssignedItem[] {
  const items: AssignedItem[] = [];
  for (const stored of links) {
    if (stored.term !== ASSIGNMENT_TERM) continue;
    const link = readLink(stored);
    const outbound = link.fromId === nodeId;
    if (!outbound && link.toId !== nodeId) continue;
    const item = outbound
      ? { id: link.toId, title: link.toTitle, domain: link.toDomain, relation: link.relation }
      : { id: link.fromId, title: link.fromTitle, domain: link.fromDomain, relation: link.relation };
    if (item.domain === domainId || items.some((known) => known.id === item.id)) continue;
    items.push(item);
  }
  return items;
}

export function nodeLinks(links: readonly DomainLink[], nodeId: string, domainId: string): DomainLink[] {
  return links
    .map(readLink)
    .filter((link) => {
      const touches = link.fromId === nodeId || link.toId === nodeId;
      const crosses = link.fromDomain !== link.toDomain;
      const inDomain = link.fromId === nodeId ? link.fromDomain === domainId : link.toDomain === domainId;
      return touches && crosses && inDomain;
    });
}

export function wikiMatch(node: EntityNode, query: string): boolean {
  const text = query.trim().toLowerCase();
  if (text === "") return true;
  return `${node.title} ${node.id} ${node.body.join(" ")}`.toLowerCase().includes(text);
}

export function crossRelations(relations: readonly RelationInfo[], types: readonly TypeInfo[], typeName: string): RelationInfo[] {
  const domainOf = new Map(types.map((type) => [type.name, type.domain]));
  const home = domainOf.get(typeName) ?? "";
  return relations.filter((relation) => {
    if (!relation.from.includes(typeName) || relation.term === "") return false;
    return relation.to.some((name) => (domainOf.get(name) ?? "") !== home);
  });
}

export function targetDomainIds(relation: RelationInfo, types: readonly TypeInfo[], home: string): string[] {
  const domainOf = new Map(types.map((type) => [type.name, type.domain]));
  const ids = relation.to.map((name) => domainOf.get(name) ?? "").filter((id) => id !== "" && id !== home);
  return [...new Set(ids)];
}

export function domainTitles(domains: readonly DomainInfo[]): Map<string, string> {
  return new Map(domains.map((domain) => [domain.id, domain.title]));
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

function hubPath(root: string): string {
  const clean = root.replace(/\/$/, "");
  const segment = clean.split("/").pop() ?? "domain";
  return `${clean}/_${segment}.md`;
}

export function parseBundle(value: unknown): DomainBundle {
  const body = asRecord(value);
  const domains: DomainInfo[] = [];
  for (const raw of Array.isArray(body?.domains) ? body.domains : []) {
    const row = asRecord(raw);
    const id = text(row?.id);
    if (id === "") continue;
    const root = text(row?.root);
    const overlay = text(row?.overlay);
    domains.push({
      id,
      title: text(row?.title) || id,
      description: text(row?.description),
      root,
      hierarchy: text(row?.hierarchy_relation),
      overlay: overlay || `model/domains/${id}.md`,
      hub: root === "" ? "" : hubPath(root),
    });
  }
  const types: TypeInfo[] = [];
  for (const raw of Array.isArray(body?.types) ? body.types : []) {
    const row = asRecord(raw);
    const name = text(row?.name);
    if (name === "") continue;
    types.push({
      name,
      prefix: text(row?.prefix),
      domain: text(row?.domain),
      label: text(row?.label) || name,
    });
  }
  const relations: RelationInfo[] = [];
  for (const raw of Array.isArray(body?.relations) ? body.relations : []) {
    const row = asRecord(raw);
    const type = text(row?.type);
    if (type === "") continue;
    relations.push({ type, from: textList(row?.from), to: textList(row?.to), term: text(row?.vocabulary), inverse: row?.inverse === true });
  }
  return { domains, types, relations, nodes: [], links: [] };
}

/** The folder stays empty until the node's note path is read: the domain root is not the node's folder. */
export function nodesFromTree(domainId: string, rows: unknown, types: readonly TypeInfo[]): EntityNode[] {
  if (!Array.isArray(rows)) return [];
  const labelOf = new Map(types.map((type) => [type.name, type.label]));
  const nodes: EntityNode[] = [];
  const byId = new Map<string, EntityNode>();
  for (const raw of rows) {
    const row = asRecord(raw);
    const id = text(row?.id);
    if (id === "") continue;
    const type = text(row?.type);
    const parent = text(row?.parent_id);
    // An id with two parents comes as two rows: one node, the first row's parent first.
    const known = byId.get(id);
    if (known) {
      if (parent !== "" && parent !== known.parentId && !known.otherParents?.includes(parent)) {
        known.otherParents = [...(known.otherParents ?? []), parent];
      }
      continue;
    }
    const node: EntityNode = {
      id,
      domain: domainId,
      title: text(row?.title) || id,
      type,
      label: labelOf.get(type) ?? (type || "Entity"),
      parentId: parent,
      state: row?.state === "target" ? "target" : "baseline",
      folder: "",
      expectedFolder: "",
      body: [],
      retired: false,
      status: text(row?.status),
    };
    byId.set(id, node);
    nodes.push(node);
  }
  return nodes;
}

export function rowsOf(value: unknown): unknown[] {
  const rows = asRecord(value)?.rows;
  return Array.isArray(rows) ? rows : [];
}

export function withDomainNodes(bundle: DomainBundle, domainId: string, nodes: readonly EntityNode[]): DomainBundle {
  return { ...bundle, nodes: bundle.nodes.filter((node) => node.domain !== domainId).concat(nodes) };
}

export function readNodeState(value: unknown): NodeState | undefined {
  const state = asRecord(asRecord(value)?.node)?.state;
  if (state === "target" || state === "baseline") return state;
  return undefined;
}

export function notePathFromDetail(value: unknown): string {
  const notes = asRecord(value)?.notes;
  if (!Array.isArray(notes)) return "";
  let fallback = "";
  for (const raw of notes) {
    const entry = asRecord(raw);
    const path = text(entry?.path);
    if (path === "") continue;
    if (text(entry?.role) === "primary") return path;
    if (fallback === "") fallback = path;
  }
  return fallback;
}

export function folderFromDetail(value: unknown): string {
  const path = notePathFromDetail(value);
  const cut = path.lastIndexOf("/");
  return cut > 0 ? path.slice(0, cut) : "";
}

export function linksFromDetail(node: EntityNode, value: unknown, relations: readonly RelationInfo[]): DomainLink[] {
  const edges = asRecord(value)?.edges;
  if (!Array.isArray(edges)) return [];
  const termOf = new Map(relations.map((relation) => [relation.type, relation.term]));
  const inverseOf = new Map(relations.map((relation) => [relation.type, relation.inverse === true]));
  const links: DomainLink[] = [];
  for (const raw of edges) {
    const edge = asRecord(raw);
    const other = asRecord(edge?.node);
    const otherId = text(other?.id);
    // A rejected edge is not current (03 · Edges).
    if (!edge || otherId === "" || edge.status === "rejected") continue;
    const inbound = edge.direction === "in";
    const relation = text(edge.type);
    const otherTitle = text(other?.title) || otherId;
    const otherDomain = text(other?.domain);
    const state: NodeState = edge.state === "target" || other?.state === "target" ? "target" : "baseline";
    links.push({
      fromId: inbound ? otherId : node.id,
      fromTitle: inbound ? otherTitle : node.title,
      fromDomain: inbound ? otherDomain : node.domain,
      relation,
      term: termOf.get(relation) ?? "",
      toId: inbound ? node.id : otherId,
      toTitle: inbound ? node.title : otherTitle,
      toDomain: inbound ? node.domain : otherDomain,
      state,
      ...(inverseOf.get(relation) ? { inverse: true } : {}),
    });
  }
  return links;
}

export function mergeDetail(bundle: DomainBundle, nodeId: string, value: unknown): DomainBundle {
  const state = readNodeState(value);
  const notePath = notePathFromDetail(value);
  const folder = folderFromDetail(value);
  const status = text(asRecord(asRecord(value)?.node)?.status);
  const nodes = markDrift(
    bundle.nodes.map((node) => {
      if (node.id !== nodeId) return node;
      return {
        ...node,
        // Keep the status from the tree when the detail has none.
        ...(status !== "" ? { status } : {}),
        ...(state ? { state } : {}),
        ...(notePath !== "" ? { notePath } : {}),
        ...(folder !== "" ? { folder, expectedFolder: folder } : {}),
      };
    }),
  );
  const node = nodes.find((item) => item.id === nodeId);
  const links = node ? linksFromDetail(node, value, bundle.relations) : [];
  const kept = bundle.links.filter((link) => link.fromId !== nodeId && link.toId !== nodeId);
  return { ...bundle, nodes, links: kept.concat(links) };
}
