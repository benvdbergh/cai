// Seed templates of the named query catalog (FEAT-004). Written in terms of the relation
// vocabulary and the model's domains, never a workspace's own type or relation names.
import type { QueryTemplate } from "./catalog.ts";

// Proposed edges and nodes (FEAT-060) wait for a person: no named query returns them.
// Proposed, rejected and superseded items are not in effect (FEAT-060).
const NOT_PROPOSED = (alias: string) => `(${alias}.status IS NULL OR NOT ${alias}.status IN ['proposed', 'rejected', 'superseded'])`;
// FEAT-075: the traversal queries walk current edges only; a closed edge (valid_to set) is history.
const CURRENT = (alias: string) => `${alias}.valid_to IS NULL`;
const NEIGHBOUR_FILTER = `WHERE ${CURRENT("e")} AND ${NOT_PROPOSED("e")} AND ${NOT_PROPOSED("b")} AND ($include_working OR (e.layer = 'core' AND b.layer = 'core'))`;
const NEIGHBOUR_COLUMNS = "b.id AS id, b.title AS title, b.kind AS kind, b.type AS type, b.domain AS domain, b.layer AS layer, e.type AS relation, e.id AS edge_id, e.confidence AS confidence";

export const SEED_TEMPLATES: QueryTemplate[] = [
  {
    name: "neighborhood",
    description: "The nodes one current edge away from a node, with the edge's ID, type, confidence and direction, over the generic projection.",
    params: {
      node_id: { kind: "string" },
      include_working: { kind: "boolean", default: false },
    },
    cypher: [
      `MATCH (a:Node {id: $node_id})-[e:Edge]->(b:Node) ${NEIGHBOUR_FILTER}`,
      `RETURN ${NEIGHBOUR_COLUMNS}, 'out' AS direction`,
      "UNION ALL",
      `MATCH (a:Node {id: $node_id})<-[e:Edge]-(b:Node) ${NEIGHBOUR_FILTER}`,
      `RETURN ${NEIGHBOUR_COLUMNS}, 'in' AS direction`,
    ].join("\n"),
    sort: ["direction", "relation", "id", "edge_id"],
  },
  {
    name: "related",
    description: "The nodes a node reaches over current edges of one vocabulary term, in the term's reading (source to target), with each edge's ID and confidence.",
    params: {
      node_id: { kind: "string" },
      term: { kind: "term" },
    },
    cypher: [
      "MATCH (a {id: $node_id})-[r:{term:$term}]->(b)",
      `WHERE ${CURRENT("r")} AND ${NOT_PROPOSED("r")} AND ${NOT_PROPOSED("b")}`,
      "RETURN DISTINCT b.id AS id, b.title AS title, b.type AS type, b.domain AS domain, label(r) AS relation, r.id AS edge_id, r.confidence AS confidence",
    ].join("\n"),
    sort: ["relation", "id", "edge_id"],
  },
  {
    name: "domain-tree",
    description: "Every entity of a domain with its parent over current edges of the domain's hierarchy relation (child to parent); no parent for a top-level entity.",
    params: {
      domain: { kind: "domain" },
    },
    cypher: [
      "MATCH (n:{types:$domain})",
      `WHERE ${NOT_PROPOSED("n")}`,
      `OPTIONAL MATCH (n)-[h:{hierarchy:$domain}]->(p) WHERE ${CURRENT("h")} AND ${NOT_PROPOSED("h")}`,
      "RETURN n.id AS id, n.title AS title, n.type AS type, p.id AS parent_id",
    ].join("\n"),
    sort: ["id", "parent_id"],
  },
];
