// Graph operations: search, node reads, named queries, edges, entity create and retire, and
// backups (FEAT-004, FEAT-008 to FEAT-010, FEAT-013, FEAT-035; 05 · HTTP API and MCP tools).
import { anyObject, bool, list, nullableNum, nullableStr, object, str, type JsonSchema } from "../schema.ts";
import type { Operation } from "../types.ts";
import { confidence, EDGE_RESULT, evidence, FRONT_MATTER_WRITES, includeTarget, includeWorking, kind, layer, nodeId, state, studioNodeId, USER_ASKS, USER_ASKS_RETIRE } from "./common.ts";

/** The generic projection of a node (03 · Columns), as every endpoint returns it. */
export const NODE: JsonSchema = object(
  {
    id: str,
    kind,
    layer,
    type: str,
    type_label: nullableStr,
    domain: nullableStr,
    state,
    title: str,
    summary: nullableStr,
    aliases: list(str),
    confidence: nullableNum,
    status: nullableStr,
    evidence: list(str),
    created_by: nullableStr,
    created_at: nullableStr,
    last_modified: nullableStr,
    last_seen: nullableStr,
    use_count: { type: "integer" },
    priority: nullableNum,
    props: anyObject,
  },
  undefined,
);

/** The other end of an edge, as get_node lists it, with its type label and state (FEAT-063). */
const NODE_REF: JsonSchema = object({ id: str, kind, layer, type: str, type_label: nullableStr, title: str, domain: nullableStr, state });

const SEARCH_HIT: JsonSchema = object(
  {
    id: str,
    kind,
    layer,
    type: str,
    type_label: nullableStr,
    domain: nullableStr,
    state,
    title: str,
    summary: nullableStr,
    confidence: nullableNum,
    flagged: bool,
    path: str,
    matched_by: list({ type: "string", enum: ["text", "vector"] }),
    fused_score: { type: "number" },
    priority: { type: "number" },
    rank: { type: "number" },
  },
  ["id", "kind", "layer", "type", "type_label", "domain", "state", "title", "summary", "confidence", "flagged", "matched_by", "fused_score", "priority", "rank"],
);

const FINDING: JsonSchema = { type: "object", required: ["severity", "file", "item", "rule", "message"] };

/** A passage: one heading section of a note (FEAT-013). */
const CHUNK_HIT: JsonSchema = object(
  {
    id: str,
    node_id: str,
    path: str,
    title: str,
    heading_path: list(str),
    text_ref: str,
    entity_ids: list(str),
    matched_by: list({ type: "string", enum: ["text", "vector"] }),
    fused_score: { type: "number" },
    priority: { type: "number" },
    rank: { type: "number" },
  },
  ["id", "node_id", "title", "heading_path", "text_ref", "entity_ids", "matched_by", "fused_score", "priority", "rank"],
);

/** The new values of `propose_change` and of a change in `propose_change_set` (FEAT-060, FEAT-072, FEAT-073). */
const CHANGE_VALUES: JsonSchema = object(
  {
    confidence: {
      type: ["number", "null"],
      minimum: 0,
      maximum: 1,
      description: "The new confidence, as an absolute value: an edge's strength or an entity's relevance. null makes the item unrated.",
    },
    state: { type: "string", enum: ["baseline", "target"] },
    type: { type: "string", minLength: 1, description: "Edges: another catalog relation." },
    from: { ...nodeId, description: "Edges: another from node." },
    to: { ...nodeId, description: "Edges: another to node." },
    role: { type: "string", enum: ["primary", "supporting"], description: "Note links (DESCRIBES) only: the new role, primary (entity_id) or supporting (related_entity_ids)." },
    retire: { type: "boolean", enum: [true], description: "Edges only: the relation no longer holds. Accepting closes the edge with no successor. Give no other value with it." },
    title: { type: "string", minLength: 1, description: "Nodes: a new title." },
    summary: { type: ["string", "null"], description: "Nodes: a new summary." },
    props: { type: "object", description: "Nodes: typed properties to set." },
  },
  [],
);

/** The most items (new nodes, changes and new edges together) one change set holds (FEAT-073 AC-073.11). */
export const MAX_CHANGE_SET_ITEMS = 100;

/** `ref:<ref>` names a new node of the same change set; any other value is a node ID. */
const changeSetEnd: JsonSchema = { type: "string", minLength: 1, description: "A node ID, or ref:<ref> for a new node of this change set." };

const CHANGE_SET_ITEM: JsonSchema = object(
  {
    list: { type: "string", enum: ["nodes", "changes", "edges"] },
    index: { type: "integer", minimum: 0, description: "The item's position in its list, from 0." },
    outcome: { type: "string", enum: ["proposed", "unchanged", "refused"], description: "proposed: the item waits in the review queue; unchanged: its values equal the item as it is, so nothing was filed; refused: see reason." },
    id: { ...str, description: "The proposal's node or edge ID." },
    ref: str,
    proposes: { ...str, description: "The current node or edge a change names." },
    replaced: { ...list(str), description: "Your earlier open proposals for the same edge, which this one replaced." },
    rule: { ...str, description: "Refused: the rule, for example endpoint-not-allowed or unknown-ref." },
    reason: str,
  },
  ["list", "index", "outcome", "reason"],
);

export const graphOperations: Operation[] = [
  {
    id: "search",
    method: "POST",
    path: "/search",
    summary: "Hybrid search over nodes and passages, ranked by fused score, layer weight and priority (FEAT-008, FEAT-013).",
    body: object(
      {
        text: { type: "string", minLength: 1, description: "What to search for, in plain words." },
        kind,
        layer,
        type: { type: "string", description: "Only nodes of this entity type." },
        domain: { type: "string", description: "Only nodes of this domain." },
        folder: { type: "string", description: "Only notes under this vault folder." },
        min_confidence: {
          type: "number",
          minimum: 0,
          maximum: 1,
          description: "Only entities at or above this confidence (relevance). Above 0 it leaves unrated entities out. Notes and sources have no confidence and are not filtered.",
        },
        flag_below: {
          type: "number",
          minimum: 0,
          maximum: 1,
          description: "Flag core entities rated below this confidence. Default: the workspace's minimum_confidence.search_flag. Unrated entities are not flagged.",
        },
        include_working: includeWorking,
        include_target: includeTarget,
        limit: { type: "integer", minimum: 1, maximum: 100, default: 10 },
      },
      ["text"],
    ),
    response: object({ nodes: list(SEARCH_HIT), chunks: list(CHUNK_HIT) }),
    tool: {
      name: "search_context",
      description:
        "Search the company knowledge graph. Returns the best-matching nodes (entities, notes, sources) with their IDs, type, domain and rank, and the best-matching passages (heading sections of notes) with their note's ID, vault path and line range; cite the IDs in answers. By default only typed core knowledge in its current (baseline) state is searched; set include_working for free-form working memory and include_target for planned state. Filter by domain, type, kind, layer, vault folder or minimum confidence.",
      readOnly: true,
    },
  },
  {
    id: "node.get",
    method: "GET",
    path: "/node/{id}",
    summary: "One node with the notes that describe it, its sources and its other edges: current links unless history is asked for, filtered by relation and paged per list (FEAT-074).",
    pathParams: { id: nodeId },
    query: {
      include_working: includeWorking,
      include_target: includeTarget,
      include_history: { type: "boolean", default: false, description: "Also return closed links: edges and note links that an accepted change, a successor or a retire ended. A closed link has a valid_to." },
      relation: { type: "string", minLength: 1, description: "Only links of this relation: DESCRIBES for note links, HAS_SOURCE for source links, or a catalog relation or working phrase for edges." },
      limit: { type: "integer", minimum: 1, maximum: 500, description: "The most rows to return per list (notes, sources and edges). Default: all. totals counts every row." },
      offset: { type: "integer", minimum: 0, default: 0, description: "Rows to skip per list before limit, in the stable order: relation, then the other end's ID." },
    },
    response: object({
      node: NODE,
      notes: list(
        object({
          id: str,
          title: str,
          path: nullableStr,
          role: { ...nullableStr, description: "primary (the note's entity_id) or supporting (related_entity_ids)." },
          edge_id: { ...str, description: "The note's DESCRIBES edge: the target for propose_change." },
          confidence: nullableNum,
          valid_from: nullableStr,
          valid_to: { ...nullableStr, description: "When the link stopped holding; null while it is current." },
        }),
      ),
      sources: list(object({ id: str, title: str, source_kind: nullableStr, locator: nullableStr, direction: nullableStr })),
      edges: list(
        object({
          id: str,
          type: str,
          direction: { type: "string", enum: ["out", "in"] },
          layer,
          state,
          confidence: nullableNum,
          flagged: bool,
          status: nullableStr,
          role: { ...nullableStr, description: "A note link's role on a DESCRIBES edge: primary or supporting. Null on other relations." },
          evidence: { ...list(str), description: "Vault paths, source locators, or NOTE- and SRC- node IDs that support the edge." },
          valid_from: { ...nullableStr, description: "When the edge started to hold, or null when unknown." },
          valid_to: { ...nullableStr, description: "When the edge stopped holding; null while it is current." },
          replaces: { ...nullableStr, description: "The edge this one replaced, when an accepted change or a cardinality-one successor closed it (FEAT-070)." },
          superseded_by: { ...nullableStr, description: "The edge that replaced this one, when it was closed by a replacement." },
          node: object({
            id: str,
            kind,
            layer,
            type: str,
            type_label: nullableStr,
            title: str,
            domain: nullableStr,
            state,
            path: { ...nullableStr, description: "A note's vault path, when the other end is a note (FEAT-071)." },
            source_kind: { ...nullableStr, description: "A source's kind, when the other end is a source." },
            locator: { ...nullableStr, description: "A source's locator, when the other end is a source." },
          }, ["id", "kind", "layer", "type", "type_label", "title", "domain", "state"]),
        }),
      ),
      totals: object({ notes: { type: "integer" }, sources: { type: "integer" }, edges: { type: "integer" } }, undefined, { description: "Rows per list after the visibility rules and the relation filter, before limit and offset." }),
    }),
    tool: {
      name: "get_node",
      description:
        "Get one node by ID: its columns (type, domain, layer, state, confidence, priority, properties), the notes that describe it with their vault paths, its source links, and its edges to other nodes with the relation type and direction; a catalog relation to a note or a source carries the note's path or the source's locator. Only links that hold now are returned; set include_history to add closed ones, which carry valid_to. Each note row carries its link's edge_id, role (primary or supporting) and confidence, so you can pass the edge_id to propose_change without another call. An entity's confidence is its relevance to the organization and an edge's is the relation's strength; null means unrated, and notes and sources have none. An edge names the edge it replaced (replaces). For a node with many links, filter by relation (DESCRIBES for note links) and page each list with limit and offset; totals counts every row. Use it to follow a search hit or a cited ID.",
      readOnly: true,
    },
  },
  {
    id: "graph.query",
    method: "POST",
    path: "/graph/query",
    summary: "Run a read-only named query from the catalog (FEAT-004).",
    body: object({ name: { type: "string", minLength: 1 }, params: anyObject }, ["name"]),
    response: object({ rows: list(anyObject), truncated: { ...bool, description: "True when the query had more rows than its bound: 500 rows for most queries; explorer-graph keeps at most 5000 nodes and 20000 edges." } }, ["rows"]),
    readOnly: true,
  },
  {
    id: "edges.set",
    method: "PUT",
    path: "/nodes/{id}/edges",
    summary: "Propose edges from a node; each is reconciled as add, update, supersede or ignore (FEAT-010).",
    pathParams: { id: nodeId },
    body: object({
      edges: list(
        object(
          {
            type: { type: "string", minLength: 1, description: "A catalog relation (or DESCRIBES, HAS_SOURCE) for a core edge; a free-text phrase for a working edge." },
            to: nodeId,
            confidence: { ...confidence, description: "The relation's strength in the organization. Leave it out when you cannot judge it: the edge is then unrated." },
            state: { type: "string", enum: ["baseline", "target"], description: "Core edges only; default baseline." },
            layer: { ...layer, description: "Default core." },
            role: { type: "string", enum: ["primary", "supporting"], description: "DESCRIBES from a note only: primary (the note's entity_id) or supporting (related_entity_ids). Default supporting." },
            evidence,
          },
          ["type", "to"],
        ),
      ),
    }),
    response: object({ results: list(EDGE_RESULT), front_matter: FRONT_MATTER_WRITES }, ["results"]),
    tool: {
      name: "set_edges",
      description:
        `Add typed relations from a node to other nodes. Use a catalog relation from get_model between the types it allows, with evidence. An end can be a note or a source only when the relation lists Note or Source (add a source for a URL with create_source). Propose a note's DESCRIBES link to an entity here, with its role (primary or supporting); caid writes the note's front matter when the link applies, so do not edit entity_id or related_entity_ids in the file. Confidence is the strength of the relation in the organization, set from the evidence: low when two topics are only mentioned together, near 1 for organization-wide practice. Leave it out when you cannot judge it; the edge is then unrated. Your autonomy level, never the confidence, decides whether an edge is written or stored as a proposal that waits in the review queue; an existing edge at another confidence gets a proposed change. Each edge answers its outcome. Free-text relations belong in remember, not here. ${USER_ASKS}`,
      readOnly: false,
    },
    actionClass: "core.write",
    gatesItems: true,
  },
  {
    id: "graph.backup",
    method: "POST",
    path: "/graph/backup",
    summary: "Take a manual graph backup (FEAT-009).",
    body: object({}, []),
    response: object({
      backup: object({ name: str, path: str, created_at: str, trigger: { type: "string", enum: ["daily", "manual"] }, nodes: { type: "integer" }, edges: { type: "integer" }, chunks: { type: "integer" } }),
    }),
  },
  {
    id: "nodes.create",
    method: "POST",
    path: "/nodes",
    summary: "Create a core entity of a declared type, without a note (02 · Domains).",
    body: object(
      {
        type: { type: "string", minLength: 1, description: "An entity type from get_model." },
        title: { type: "string", minLength: 1 },
        summary: str,
        state: { type: "string", enum: ["baseline", "target"], default: "baseline" },
        confidence: { type: "number", minimum: 0, maximum: 1, description: "The entity's relevance to the organization. Leave it out when you cannot judge it: the entity is then unrated." },
        evidence: list({ type: "string", minLength: 1 }),
        props: { type: "object", description: "Typed properties of the new node." },
        created_by: str,
      },
      ["type", "title"],
    ),
    response: object({ node_id: str, proposed: bool, status: str, decision: { type: "object" } }, []),
    tool: {
      name: "create_node",
      description:
        `Create a typed core entity with a title, for example a stub an expectation needs. Use a type from get_model and give evidence. Confidence is the entity's relevance to the organization; leave it out when you cannot judge it. Search first so you do not duplicate a node; free-form knowledge belongs in remember. Your autonomy level decides whether the node is created or stored as a proposal that waits in the review queue (proposed: true). A change set (propose_change_set) adds a new node with its links in one batch. ${USER_ASKS}`,
      readOnly: false,
      destructive: false,
    },
    actionClass: "core.write",
    gatesItems: true,
  },
  {
    id: "sources.create",
    method: "POST",
    path: "/sources",
    summary: "Create a source node for an external location, such as a web page or a dashboard (FEAT-071).",
    body: object(
      {
        title: { type: "string", minLength: 1 },
        source_kind: { type: "string", minLength: 1, description: "What the location is, such as web, dashboard or confluence." },
        locator: { type: "string", minLength: 1, description: "Where it is: a URL. A source with the same locator (exact match after trimming) is not created again." },
        summary: str,
        evidence: list({ type: "string", minLength: 1 }),
      },
      ["title", "source_kind", "locator"],
    ),
    response: object({ node_id: str, proposed: bool, existing: bool, status: str, decision: { type: "object" } }, []),
    tool: {
      name: "create_source",
      description:
        `Add a source for an external location (a URL), such as a web page, a Power BI dashboard or a Confluence page, so you can relate it to entities with set_edges through catalog relations that list Source. A source has no domain and no confidence. When a source with the same locator already exists, current or proposed, it is returned (existing: true) and nothing new is created. Your autonomy level decides whether the source is created or stored as a proposal (proposed: true). ${USER_ASKS}`,
      readOnly: false,
      destructive: false,
    },
    actionClass: "core.write",
    gatesItems: true,
  },
  {
    id: "nodes.retire",
    method: "POST",
    path: "/nodes/{id}/retire",
    summary: "Retire a core entity: status deprecated or archived, current edges closed (03 · Retire versus delete).",
    pathParams: { id: studioNodeId },
    body: object({ status: { type: "string", enum: ["deprecated", "archived"], default: "deprecated" } }, []),
    response: object({ id: str, status: str, closed_edges: list(str), decision: { type: "object" } }, []),
    tool: {
      name: "retire_node",
      description:
        `Retire a core entity that no longer exists or applies: its status becomes deprecated (default) or archived and its current edges are closed. Nothing is deleted. Run impact first to see what depends on it. ${USER_ASKS_RETIRE}`,
      readOnly: false,
    },
    actionClass: "node.retire",
  },
  {
    id: "proposals.change",
    method: "POST",
    path: "/proposals",
    summary: "Propose a change to a current core node or edge, or the retire of an edge: a proposed copy with the new values waits in the review queue (FEAT-060, FEAT-072).",
    body: object(
      {
        target: { type: "string", minLength: 1, description: "The ID of the current core entity or edge (EDG-…) to change." },
        values: CHANGE_VALUES,
        evidence,
        rationale: { type: "string", description: "Why: what the evidence says. Stored with the proposal." },
      },
      ["target", "values"],
    ),
    response: object(
      {
        kind: { type: "string", enum: ["edge", "node"] },
        id: str,
        proposes: str,
        replaced: { ...list(str), description: "Your earlier open proposals for the same edge, which this one replaced." },
        outcome: str,
        reason: str,
        finding: { type: "object" },
      },
      [],
    ),
    tool: {
      name: "propose_change",
      description:
        "Propose a change to an existing core entity or edge, for example a lower or higher confidence because new evidence came to light, another relation, or a new title. Give the full new value (not a difference), evidence and a short rationale. For an edge that no longer holds, send retire: true alone; accepting closes it with no successor (retire_node retires an entity). For a note link (DESCRIBES), role changes it between primary and supporting; caid writes the note's front matter when the change applies. The change waits in the review queue; accepting it applies the values. Search or get_node first to find the item's ID. One change per call: for related changes, or new nodes with their links, use propose_change_set. A second proposal from you for the same edge replaces your first (replaced).",
      readOnly: false,
    },
    actionClass: "proposals.queue",
  },
  {
    id: "proposals.edit",
    method: "PATCH",
    path: "/proposals/{id}",
    summary: "Change a proposed node or edge before it is accepted; a new relation or end writes the proposal again under a new ID (FEAT-060).",
    pathParams: { id: { type: "string", minLength: 1, description: "The proposal's edge or node ID (the review item's target_id)." } },
    body: object(
      {
        type: { type: "string", minLength: 1, description: "Edges: a catalog relation." },
        from: { ...nodeId, description: "Edges: the from node." },
        to: { ...nodeId, description: "Edges: the to node." },
        state: { type: "string", enum: ["baseline", "target"] },
        confidence: { type: ["number", "null"], minimum: 0, maximum: 1, description: "An edge's strength or an entity's relevance. null clears it back to unrated." },
        role: { type: "string", enum: ["primary", "supporting"], description: "Note links (DESCRIBES) only: primary (entity_id) or supporting (related_entity_ids)." },
        title: { type: "string", minLength: 1, description: "Nodes." },
        summary: { type: ["string", "null"], description: "Nodes." },
        props: { type: "object", description: "Nodes: typed properties to set." },
      },
      [],
    ),
    response: object({ id: str, kind: { type: "string", enum: ["edge", "node"] }, replaced: { type: ["string", "null"] } }),
    tool: {
      name: "edit_proposal",
      description:
        "Change a proposal in the review queue before a person accepts it: an edge's relation, ends, state, confidence or note-link role, or a node's title, summary, state, confidence or properties. A refused relation or end leaves the proposal unchanged. A retire proposal has no values to change.",
      readOnly: false,
    },
    actionClass: "review.decide",
  },
  {
    id: "proposals.set",
    method: "POST",
    path: "/proposals/set",
    summary: "File an agent change set: new nodes, changes and new edges as proposals in one review batch, all or nothing (FEAT-073).",
    body: object(
      {
        title: { type: "string", minLength: 1, description: "A short title for the batch, as the reviewer sees it." },
        rationale: { type: "string", minLength: 1, description: "Why: what the evidence says and how the changes belong together. Shown with the batch." },
        evidence: { ...evidence, description: "Evidence every item shares: vault file paths, source locators, NOTE- and SRC- node IDs. Each item can add its own." },
        nodes: {
          ...list(
            object(
              {
                ref: { type: "string", minLength: 1, description: "A name for the new node, unique in this set. Edges and changes name it as ref:<ref>." },
                type: { type: "string", minLength: 1, description: "An entity type from get_model." },
                title: { type: "string", minLength: 1 },
                summary: str,
                state: { type: "string", enum: ["baseline", "target"], default: "baseline" },
                confidence: { ...confidence, description: "The entity's relevance to the organization. Leave it out when you cannot judge it." },
                props: { type: "object", description: "Typed properties of the new node." },
                evidence,
              },
              ["ref", "type", "title"],
            ),
          ),
          maxItems: MAX_CHANGE_SET_ITEMS,
          description: "New core entities. Each is a node proposal.",
        },
        changes: {
          ...list(
            object(
              {
                target: { type: "string", minLength: 1, description: "The ID of the current core entity or edge (EDG-…) to change." },
                values: { ...CHANGE_VALUES, description: "As in propose_change: new values, a note link's role, or retire: true alone. from and to can be ref:<ref>." },
                evidence,
                rationale: { type: "string", description: "Why this item, when it differs from the set's rationale." },
              },
              ["target", "values"],
            ),
          ),
          maxItems: MAX_CHANGE_SET_ITEMS,
          description: "Changes to current core entities and edges.",
        },
        edges: {
          ...list(
            object(
              {
                from: changeSetEnd,
                type: { type: "string", minLength: 1, description: "A catalog relation, or DESCRIBES for a note link." },
                to: changeSetEnd,
                confidence: { ...confidence, description: "The relation's strength in the organization. Leave it out when you cannot judge it." },
                state: { type: "string", enum: ["baseline", "target"], description: "Default baseline." },
                role: { type: "string", enum: ["primary", "supporting"], description: "DESCRIBES from a note only: primary (entity_id) or supporting (related_entity_ids). Default supporting." },
                evidence,
              },
              ["from", "type", "to"],
            ),
          ),
          maxItems: MAX_CHANGE_SET_ITEMS,
          description: "New core edges.",
        },
        dry_run: { type: "boolean", default: false, description: "Check every item and report its outcome; write nothing." },
      },
      ["title", "rationale"],
    ),
    response: object(
      {
        dry_run: bool,
        run_id: { ...nullableStr, description: "The review run: list_review_items with batch set to it lists the batch. Null for a dry run or when nothing was filed." },
        refs: { type: "object", description: "Each new node's ref and the ID of its node proposal." },
        items: list(CHANGE_SET_ITEM),
      },
      ["dry_run", "run_id", "refs", "items"],
    ),
    tool: {
      name: "propose_change_set",
      description: `The default way for an agent to change the core: file related changes as one change set that a person reviews as one batch. Every item becomes a proposal, whatever your core.write level. A set holds new nodes (each with a ref, a type from get_model and a title), changes to current entities and edges (as in propose_change: new values, a note link's role, or retire: true alone) and new edges with evidence. An edge or a change names a new node of the set as ref:<ref>. Give a title and a rationale for the batch; put the reasoning in rationale, and note paths or node IDs in evidence. All or nothing: when any item is refused, nothing is written and each refused item is named by its list and position. Send dry_run: true first to check the items. An item equal to the graph is reported unchanged. At most ${MAX_CHANGE_SET_ITEMS} items. The answer maps each ref to its node ID and gives the run_id of the batch.`,
      readOnly: false,
    },
    actionClass: "proposals.queue",
  },
];
