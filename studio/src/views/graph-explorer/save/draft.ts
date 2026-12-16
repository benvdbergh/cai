/**
 * Save the explorer's filters as a viewpoint (FEAT-057): the draft viewpoint and the settings it
 * cannot hold. Pure, so it is tested without caid.
 *
 * Reads the filters (FEAT-052) and scope (FEAT-055) slices and writes nothing. The draft uses the
 * viewpoint shape of FEAT-037 as it is: no new fields (FEAT-057 · Scope · Out).
 */
import { slug, toYaml, uniqueId } from "../../viewpoints/model.ts";
import type { Viewpoint } from "../../viewpoints/types.ts";
import { termOf } from "../filters/step.ts";
import type { ExplorerGraph } from "../graph.ts";
import { NO_DOMAIN, type ModelInfo } from "../live/read.ts";
import type { ExplorerState } from "../state.ts";

/** What the model adds to the loaded graph: type names for labels, and every catalog relation. */
export type ModelHints = Pick<ModelInfo, "typeLabels" | "terms">;

export interface DraftInput {
  graph: ExplorerGraph;
  state: Pick<ExplorerState, "filters" | "scope">;
  title: string;
  question: string;
  /** Viewpoint ids already in `model/viewpoints/`, so the new file does not replace one. */
  existingIds?: readonly string[];
  /** From `GET /model` when caid is connected. Without it, type labels and the graph's relations stand in. */
  model?: ModelHints;
}

export interface ViewpointDraft {
  viewpoint: Viewpoint;
  /** The file it becomes: `model/viewpoints/<id>.yaml`. */
  path: string;
  /** The file's text, as the viewpoints view shows it. */
  yaml: string;
  /** Settings in effect that the viewpoint cannot hold (AC-057.4), one sentence each. */
  unsaved: string[];
}

/** Domains that are on. A domain whose every entity type is off is off too. */
function keptDomains(graph: ExplorerGraph, state: DraftInput["state"]): string[] {
  const { hiddenDomains, hiddenTypes } = state.filters;
  const typesIn = new Map<string, Set<string>>();
  for (const node of graph.nodes) {
    if (node.kind !== "entity") continue;
    const set = typesIn.get(node.domain) ?? new Set<string>();
    set.add(node.type);
    typesIn.set(node.domain, set);
  }
  return graph.domains
    .map((domain) => domain.id)
    .filter((id) => id !== NO_DOMAIN.id && !hiddenDomains.includes(id))
    .filter((id) => {
      const types = typesIn.get(id);
      return !types || [...types].some((type) => !hiddenTypes.includes(type));
    });
}

/** Type names of the entity types that are on in those domains; empty when none is off (every type). */
function keptTypes(graph: ExplorerGraph, state: DraftInput["state"], domains: readonly string[], model?: ModelHints): string[] {
  const { hiddenTypes } = state.filters;
  const labels = new Set<string>();
  let anyOff = false;
  for (const node of graph.nodes) {
    if (node.kind !== "entity" || !domains.includes(node.domain)) continue;
    if (hiddenTypes.includes(node.type)) anyOff = true;
    else labels.add(node.type);
  }
  if (!anyOff) return [];
  const nameOf = new Map<string, string>();
  for (const [name, label] of model?.typeLabels ?? []) if (!nameOf.has(label)) nameOf.set(label, name);
  return [...labels].map((label) => nameOf.get(label) ?? label).sort((a, b) => a.localeCompare(b));
}

/** Catalog relations whose term is on; empty when no term is off (every relation). */
function keptRelations(graph: ExplorerGraph, state: DraftInput["state"], model?: ModelHints): string[] {
  const { hiddenTerms } = state.filters;
  if (hiddenTerms.length === 0) return [];
  const termByRelation = new Map<string, string | null>();
  if (model) {
    for (const [relation, term] of model.terms) termByRelation.set(relation, termOf({ term }));
  } else {
    for (const edge of graph.edges) if (edge.layer === "core") termByRelation.set(edge.relation, termOf(edge));
  }
  return [...termByRelation]
    .filter(([, term]) => term !== null && !hiddenTerms.includes(term))
    .map(([relation]) => relation)
    .sort((a, b) => a.localeCompare(b));
}

function unsavedSettings(graph: ExplorerGraph, state: DraftInput["state"], relations: readonly string[]): string[] {
  const { filters, scope } = state;
  const out: string[] = [];
  if (filters.minConfidence > 0) out.push(`Minimum confidence ${filters.minConfidence.toFixed(2)}: the draft does not save it. Set scope.min_confidence in the viewpoint file.`);
  if (filters.asOf !== null) out.push(`As-of date ${filters.asOf}: a viewpoint shows the current graph.`);
  if (scope.mode === "local" && scope.centerId !== null) {
    const center = graph.nodes.find((node) => node.id === scope.centerId);
    out.push(`Local start node ${center ? `${center.title} (${center.id})` : scope.centerId}: a viewpoint starts from its types, not one node. The depth is saved.`);
  }
  if (filters.show.notes) out.push("Notes shown: a viewpoint holds entities, not notes.");
  if (filters.show.sources) out.push("Sources shown: a viewpoint holds entities, not sources.");
  if (!filters.show.orphans) out.push("Nodes without links hidden: a viewpoint has no such setting.");
  if (filters.hiddenTerms.length > 0 && relations.length === 0) {
    out.push("Every relation is off: a viewpoint with no relations follows them all.");
  }
  return out;
}

/** The draft viewpoint for the current filters, with the settings it leaves out (AC-057.1, AC-057.4). */
export function draftViewpoint(input: DraftInput): ViewpointDraft {
  const { graph, state, model } = input;
  const domains = keptDomains(graph, state);
  const relations = keptRelations(graph, state, model);
  const title = input.title.trim();
  const id = uniqueId(slug(title), [...(input.existingIds ?? [])]);
  const viewpoint: Viewpoint = {
    id,
    title,
    question: input.question.trim(),
    domains,
    types: keptTypes(graph, state, domains, model),
    relations,
    depth: state.scope.mode === "local" ? state.scope.depth : 1,
    state: state.filters.show.target ? "both" : "baseline",
    layer: state.filters.show.working ? "core+working" : "core",
    where: "",
    layout: "graph",
    groupBy: "none",
    measure: "",
    origin: "user",
    draft: true,
    positions: {},
  };
  // A viewpoint without a measure has no measure line (caid writes none).
  const yaml = toYaml(viewpoint)
    .split("\n")
    .filter((line) => line !== "measure: ")
    .join("\n");
  return { viewpoint, path: `model/viewpoints/${id}.yaml`, yaml, unsaved: unsavedSettings(graph, state, relations) };
}
