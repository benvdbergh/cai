// One-time confidence migration (FEAT-070, AC-070.3, AC-070.4). Before FEAT-070 the confidence
// column also served as an existence flag: notes, sources, front matter links and entities that
// ingest made were written at 1, and an edge a person accepted under D49 was set to 1. Those values
// only said that the item exists, so they are cleared: notes and sources have no confidence, and
// the rest become unrated. A value that a person or an agent wrote stays, and so does a value that a
// person accepted from a proposal. caid runs this once per workspace, before it serves requests.
import { PROPOSED, type Store, type StoredEdge, type StoredNode } from "../store/index.ts";

/** The writer ingest and extraction routing record (engine/ingest). Kept here so the graph does not import ingest. */
const INGEST_WRITER = "ingest";

export interface ConfidenceMigrationOptions {
  /**
   * When this workspace started to keep a proposal's own confidence on accept (FEAT-060): the time
   * the FEAT-060 conversion ran. An edge accepted before it was set to 1 by D49. Without it no
   * accepted edge is cleared.
   */
  proposalsSince?: string;
}

export interface ConfidenceMigrationReport {
  /** Notes and sources whose confidence was cleared. */
  notes_and_sources: number;
  /** Entities that ingest made at 1, now unrated. */
  entities: number;
  /** DESCRIBES links that ingest wrote at 1, now unrated. */
  links: number;
  /** Edges a person accepted at 1 under D49, now unrated. */
  accepted_edges: number;
  /** Promotion and ingest proposals whose classifier score moved from `confidence` to `score`. */
  proposals: number;
}

const has = (props: Record<string, unknown>, key: string) => props[key] !== undefined && props[key] !== null;

/** An item ingest wrote at the engine default, with no proposal or accept history. */
function ingestDefault(item: { confidence: number | null; created_by: string | null; status: string | null; props: Record<string, unknown> }): boolean {
  return (
    item.confidence === 1 &&
    item.created_by === INGEST_WRITER &&
    item.status !== PROPOSED &&
    !has(item.props, "accepted_at") &&
    !has(item.props, "previous_version") &&
    !has(item.props, "proposes")
  );
}

/** An edge a person accepted under D49: accept set it to 1, before proposals kept their own confidence. */
function acceptedUnderD49(e: StoredEdge, since: string | undefined): boolean {
  if (since === undefined || e.confidence !== 1) return false;
  const at = e.props.accepted_at;
  return typeof at === "string" && at < since;
}

/** Move a classifier score stored as `confidence` on a pipeline's proposal to `score`. */
function scoreMoved(node: StoredNode): Record<string, unknown> | undefined {
  const out: Record<string, unknown> = {};
  for (const key of ["promotion_proposal", "ingest_proposal"]) {
    const raw = node.props[key];
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) continue;
    const p = raw as Record<string, unknown>;
    // A promotion an agent or a person proposed keeps its confidence: that is the relevance they set.
    if (key === "promotion_proposal" && p.by !== INGEST_WRITER) continue;
    if (typeof p.confidence !== "number" || p.score !== undefined) continue;
    const { confidence, ...rest } = p;
    out[key] = { ...rest, score: confidence };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Clear the existence-flag values (FEAT-070). Safe to run again: a second run finds nothing. */
export async function migrateConfidence(store: Store, options: ConfidenceMigrationOptions = {}): Promise<ConfidenceMigrationReport> {
  const report: ConfidenceMigrationReport = { notes_and_sources: 0, entities: 0, links: 0, accepted_edges: 0, proposals: 0 };
  return store.graph.atomic(async () => {
    const all = { proposals: "include" as const };
    for (const kind of ["note", "source"] as const) {
      for (const n of await store.graph.findNodes({ kind, ...all })) {
        const moved = scoreMoved(n);
        if (n.confidence === null && !moved) continue;
        await store.graph.updateNode(n.id, { ...(n.confidence !== null ? { confidence: null } : {}), ...(moved ? { props: moved } : {}) });
        if (n.confidence !== null) report.notes_and_sources++;
        if (moved) report.proposals++;
      }
    }
    for (const n of await store.graph.findNodes({ kind: "entity", layer: "core", ...all })) {
      if (!ingestDefault(n)) continue;
      await store.graph.updateNode(n.id, { confidence: null });
      report.entities++;
    }
    for (const n of await store.graph.findNodes({ kind: "entity", layer: "working" })) {
      const moved = scoreMoved(n);
      if (!moved) continue;
      await store.graph.updateNode(n.id, { props: moved });
      report.proposals++;
    }
    for (const e of await store.graph.findEdges({ layer: "core", ...all })) {
      if (e.type === "DESCRIBES" && ingestDefault(e)) {
        await store.graph.updateEdge(e.id, { confidence: null });
        report.links++;
      } else if (acceptedUnderD49(e, options.proposalsSince)) {
        await store.graph.updateEdge(e.id, { confidence: null });
        report.accepted_edges++;
      }
    }
    return report;
  });
}
