/** Domain dashboard model. Organization is the org chart. Strategy is the wiki. */

export const CORE_ID = /^[A-Za-z][A-Za-z0-9]*-[0-9a-fA-F]{8}-[0-9a-fA-F]{4}$/;

export type DashboardKind = "org-chart" | "wiki" | "generic";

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

export function dashboardKind(domainId: string): DashboardKind {
  const id = domainId.trim().toLowerCase();
  if (id === "organization") return "org-chart";
  if (id === "strategy") return "wiki";
  return "generic";
}

export function kindLabel(kind: DashboardKind): string {
  if (kind === "org-chart") return "Org chart";
  if (kind === "wiki") return "Strategy pages";
  return "Domain dashboard";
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
  const organization = domains.find((domain) => domain.id === "organization");
  if (organization) return organization.id;
  return domains[0]?.id ?? "";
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

export function assignments(links: readonly DomainLink[], nodeId: string, domainId: string): DomainLink[] {
  return links.filter(
    (link) =>
      link.toId === nodeId &&
      link.fromDomain !== domainId &&
      (link.term === "assignment" || link.relation === "OWNED_BY"),
  );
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
  const seen = new Set<string>();
  for (const raw of rows) {
    const row = asRecord(raw);
    const id = text(row?.id);
    // An id with two parents comes as two rows. The first row keeps its parent.
    if (id === "" || seen.has(id)) continue;
    seen.add(id);
    const type = text(row?.type);
    const parent = row?.parent_id;
    nodes.push({
      id,
      domain: domainId,
      title: text(row?.title) || id,
      type,
      label: labelOf.get(type) ?? (type || "Entity"),
      parentId: typeof parent === "string" ? parent : "",
      state: "baseline",
      folder: "",
      expectedFolder: "",
      body: [],
      retired: false,
      status: text(row?.status),
    });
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
