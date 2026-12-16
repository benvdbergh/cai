/**
 * The layout service behind the 2D canvas (FEAT-062, D55). Small fixed shapes use a fixed layout;
 * layered, tree (mrtree) and box layouts use ELK.js, loaded only when a view first needs one
 * (AC-062.16) and run in a web worker (AC-062.17). There is no main-thread ELK.js: when the worker
 * cannot start or the layout fails, the nodes fall back to a grid (AC-062.18, AC-062.19).
 */
import type { LayoutOptions } from "elkjs/lib/elk-api";
import { elkLayout, type FlatEdge, type FlatNode, type PlacedNode } from "./elk-layout.ts";
import type { ElkEngine } from "./layout-worker.ts";
import { fixedLayout, type FixedLayoutKind } from "./fixed.ts";

export type ElkLayoutKind = "layered" | "mrtree" | "box";
export type LayoutKind = ElkLayoutKind | FixedLayoutKind;
export type LayoutDirection = "RIGHT" | "DOWN";

export interface LayoutRequest {
  kind: LayoutKind;
  /** A parent comes before its children, as React Flow wants. */
  nodes: readonly FlatNode[];
  edges: readonly FlatEdge[];
  direction?: LayoutDirection;
}

export interface LayoutResult {
  /** In request order. A child's position is relative to its parent. */
  nodes: PlacedNode[];
  /** Where the layout ran. "grid" is the fallback after a failure. */
  ran: "fixed" | "worker" | "grid";
  failed: boolean;
}

/** How the service reaches ELK.js. Tests pass their own; the webview loads `layout-worker.ts`. */
export interface ElkRuntime {
  worker(): Promise<ElkEngine>;
}

export interface LayoutService {
  layout(request: LayoutRequest): Promise<LayoutResult>;
}

export function isElkLayout(kind: LayoutKind): kind is ElkLayoutKind {
  return kind === "layered" || kind === "mrtree" || kind === "box";
}

export function elkOptions(kind: ElkLayoutKind, direction: LayoutDirection = "RIGHT"): LayoutOptions {
  const base: LayoutOptions = {
    "elk.direction": direction,
    "elk.spacing.nodeNode": "32",
    "elk.padding": "[top=32,left=16,bottom=16,right=16]",
    "elk.hierarchyHandling": "INCLUDE_CHILDREN",
  };
  if (kind === "layered") return { ...base, "elk.algorithm": "layered", "elk.layered.spacing.nodeNodeBetweenLayers": "72" };
  if (kind === "mrtree") return { ...base, "elk.algorithm": "mrtree" };
  return { ...base, "elk.algorithm": "box" };
}

const loadRuntime = async (): Promise<ElkRuntime> => {
  const runtime = await import("./layout-worker.ts");
  return { worker: runtime.workerElk };
};

export function createLayoutService(runtime: () => Promise<ElkRuntime> = loadRuntime): LayoutService {
  let worker: Promise<ElkEngine> | null = null;

  return {
    async layout(request) {
      const { kind } = request;
      if (!isElkLayout(kind)) return { nodes: fixedLayout(kind, request.nodes), ran: "fixed", failed: false };
      try {
        worker ??= runtime().then((r) => r.worker());
        const nodes = await elkLayout(await worker, request.nodes, request.edges, elkOptions(kind, request.direction));
        return { nodes, ran: "worker", failed: false };
      } catch {
        worker = null;
        return { nodes: fixedLayout("grid", request.nodes), ran: "grid", failed: true };
      }
    },
  };
}

/** The webview's one layout service: ELK.js loads once, the first time a view asks for it. */
export const layoutService: LayoutService = createLayoutService();
