// Seed templates of the named query catalog (FEAT-004). Written in terms of the relation
// vocabulary and the model's domains, never a workspace's own type or relation names.
import type { QueryTemplate } from "./catalog.ts";

const NEIGHBOUR_FILTER = "WHERE $include_working OR (e.layer = 'core' AND b.layer = 'core')";
const NEIGHBOUR_COLUMNS = "b.id AS id, b.title AS title, b.kind AS kind, b.type AS type, b.domain AS domain, b.layer AS layer, e.type AS relation";

export const SEED_TEMPLATES: QueryTemplate[] = [
  {
    name: "neighborhood",
    description: "The nodes one edge away from a node, with the edge type and its direction, over the generic projection.",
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
    sort: ["direction", "relation", "id"],
  },
  {
    name: "related",
    description: "The nodes a node reaches over relations of one vocabulary term, in the term's reading (source to target).",
    params: {
      node_id: { kind: "string" },
      term: { kind: "term" },
    },
    cypher: [
      "MATCH (a {id: $node_id})-[r:{term:$term}]->(b)",
      "RETURN DISTINCT b.id AS id, b.title AS title, b.type AS type, b.domain AS domain, label(r) AS relation",
    ].join("\n"),
    sort: ["relation", "id"],
  },
  {
    name: "domain-tree",
    description: "Every entity of a domain with its parent over the domain's hierarchy relation (child to parent); no parent for a top-level entity.",
    params: {
      domain: { kind: "domain" },
    },
    cypher: [
      "MATCH (n:{types:$domain})",
      "OPTIONAL MATCH (n)-[:{hierarchy:$domain}]->(p)",
      "RETURN n.id AS id, n.title AS title, n.type AS type, p.id AS parent_id",
    ].join("\n"),
    sort: ["id", "parent_id"],
  },
];
