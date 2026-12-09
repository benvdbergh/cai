// Extraction routing (FEAT-049; 01 · Where extracted content goes).
// Extracted items from one note go to the core, the working layer or the review queue.
// The note file is not changed. Nothing is moved.
import type { Decision } from "../../autonomy/index.ts";
import type { GraphSettings } from "../../graph/index.ts";
import type { ModelLoadResult } from "../../model/load.ts";
import type { Store } from "../../store/index.ts";
import { promote, remember } from "../../working/index.ts";
import type { Classification } from "../classify/index.ts";
import type { Destination, EmailSource, ExtractedItem, Extraction, ItemKind } from "./extract.ts";

/** The writer recorded on nodes that routing creates. */
export const ROUTE_WRITER = "ingest";
/** The working-edge phrase from an extracted item to the note it came from. */
export const EXTRACTED_FROM = "extracted from";

/**
 * Where one item went.
 * - `linked`: an existing core entity has this title or alias. Its use is counted.
 * - `working`: a working item (new, or the matching one updated).
 * - `review`: a working item with a promotion proposal in the review queue.
 * - `core`: autonomy let routing promote it to a new core node.
 */
export type Route = "linked" | "working" | "review" | "core";

export interface RoutedItem {
  kind: ItemKind;
  text: string;
  confidence: number;
  destination: Destination;
  heading_path: string[];
  route: Route;
  /** The node the item now is. Null in a dry run when the item would be a new node. */
  node_id: string | null;
  /** The proposed core type. Null for working items. */
  type: string | null;
  /** `target` for a planned item proposed as a target element. Null for working items. */
  state: "baseline" | "target" | null;
  reason: string;
}

export interface RouteResult {
  path: string;
  excluded: boolean;
  source: EmailSource | null;
  dry_run: boolean;
  items: RoutedItem[];
}

/** What the promotion step asks the autonomy levels. */
export interface PromotionFacts {
  type: string;
  domain: string | null;
  confidence: number;
}

export interface RouteOptions {
  /** True: plan the routes and write nothing. */
  dryRun?: boolean;
  /** Proposes a domain and type for an entity or planned item. */
  classify: (item: ExtractedItem) => Classification;
  /** The autonomy decision for `working.promote`, as an automated action. */
  decidePromotion: (facts: PromotionFacts) => Pick<Decision, "outcome" | "reason">;
  /** The note node of `path`, when the note is ingested. Working items get an edge to it. */
  noteId?: string | null;
  embed?: (text: string) => Promise<number[]>;
}

const LIVE = { excludeStatus: ["archived"] };

function base(item: ExtractedItem): Omit<RoutedItem, "route" | "node_id" | "type" | "state" | "reason"> {
  return { kind: item.kind, text: item.text, confidence: item.confidence, destination: item.destination, heading_path: [...item.headingPath] };
}

/**
 * Route the items of one extraction (01 · Where extracted content goes).
 * - A title or alias of a live core entity: linked to it.
 * - An action or an unplanned decision: the working layer, or the matching working item.
 * - An entity: a working item with a promotion proposal in the review queue, unless autonomy
 *   promotes it at its confidence. An ambiguous type always waits for a person.
 * - A planned item: the same, proposed as a target element.
 * - An entity or planned item that fits no type, or falls below `confidence.floor`: a working item.
 * Run it again on the same note and the same items are reused, not duplicated.
 */
export async function routeExtraction(store: Store, model: ModelLoadResult, settings: GraphSettings, path: string, extraction: Extraction, options: RouteOptions): Promise<RouteResult> {
  const dryRun = options.dryRun === true;
  const out: RoutedItem[] = [];
  const evidence = [path];
  const relations = options.noteId ? (confidence: number) => [{ relation: EXTRACTED_FROM, to: options.noteId!, confidence }] : () => [];
  const rememberOptions = options.embed ? { embed: options.embed } : {};

  const toWorking = async (item: ExtractedItem): Promise<{ route: "linked" | "working"; node_id: string | null }> => {
    if (dryRun) {
      const working = (await store.graph.findNodes({ layer: "working", name: item.text, ...LIVE }))[0];
      return { route: "working", node_id: working?.id ?? null };
    }
    const result = await remember(
      store,
      model,
      settings,
      { title: item.text, label: item.kind, evidence, relations: relations(item.confidence), created_by: ROUTE_WRITER },
      rememberOptions,
    );
    return { route: result.outcome === "core" ? "linked" : "working", node_id: result.node_id };
  };

  for (const item of extraction.items) {
    const core = (await store.graph.findNodes({ layer: "core", kind: "entity", name: item.text, ...LIVE }))[0];
    if (core) {
      if (!dryRun) await remember(store, model, settings, { title: item.text, evidence, created_by: ROUTE_WRITER }, rememberOptions);
      out.push({ ...base(item), route: "linked", node_id: core.id, type: core.type, state: core.state, reason: `Matches core entity ${core.id}.` });
      continue;
    }

    if (item.destination === "working") {
      const w = await toWorking(item);
      out.push({ ...base(item), ...w, type: null, state: null, reason: "A free-form item goes to the working layer." });
      continue;
    }

    const state = item.destination === "target" ? "target" : "baseline";
    const c = options.classify(item);
    if (!c.type) {
      const w = await toWorking(item);
      out.push({ ...base(item), ...w, type: null, state: null, reason: "No type reaches confidence.floor. It stays in the working layer until someone promotes it." });
      continue;
    }
    const confidence = Math.min(item.confidence, c.confidence);
    if (confidence < settings.floor) {
      const w = await toWorking(item);
      out.push({ ...base(item), ...w, type: null, state: null, reason: `Confidence ${confidence} is below confidence.floor (${settings.floor}). It stays in the working layer.` });
      continue;
    }

    const typed = { type: c.type, state } as const;
    const decision = c.ambiguous
      ? { outcome: "queue" as const, reason: "The type is ambiguous, so a person decides." }
      : options.decidePromotion({ type: c.type, domain: c.domain, confidence });
    if (decision.outcome === "refuse") {
      const w = await toWorking(item);
      out.push({ ...base(item), ...w, type: null, state: null, reason: `${decision.reason} It stays in the working layer.` });
      continue;
    }

    if (dryRun) {
      const w = await toWorking(item);
      out.push({ ...base(item), node_id: w.node_id, ...typed, route: decision.outcome === "execute" ? "core" : "review", reason: decision.reason });
      continue;
    }

    const w = await toWorking(item);
    if (w.route === "linked" || w.node_id === null) {
      out.push({ ...base(item), ...w, type: null, state: null, reason: "Matches a core entity." });
      continue;
    }
    if (decision.outcome === "execute") {
      const promoted = await promote(
        store,
        model,
        settings,
        { id: w.node_id, type: c.type, confidence, state, created_by: ROUTE_WRITER },
        undefined,
        options.embed ? { embed: options.embed } : undefined,
      );
      out.push({ ...base(item), route: "core", node_id: promoted.node_id, ...typed, reason: decision.reason });
      continue;
    }

    // Queue: the stored proposal is the review item. A pending or rejected proposal is kept as it is,
    // so a run on the same note never revives a rejected one (01 · Review queue).
    const node = await store.graph.getNode(w.node_id);
    const pending = node?.props.promotion_proposal;
    const rejectedAt = node?.props.promotion_rejected_evidence;
    const rejected = typeof rejectedAt === "number" && (node?.evidence.length ?? 0) < rejectedAt + settings.minEvidence;
    if (!pending && rejectedAt === undefined) {
      await store.graph.updateNode(w.node_id, { props: { promotion_proposal: { type: c.type, confidence, state, by: ROUTE_WRITER, evidence: c.evidence } } });
    }
    out.push({
      ...base(item),
      route: rejected ? "working" : "review",
      node_id: w.node_id,
      ...(rejected ? { type: null, state: null } : typed),
      reason: rejected ? "A person rejected this promotion. It returns when its evidence grows." : decision.reason,
    });
  }

  return { path, excluded: extraction.excluded, source: extraction.source, dry_run: dryRun, items: out };
}
