/**
 * As-of on live data (FEAT-052, AC-052.3): the loaded graph holds only today's edges, so a past
 * date re-reads the graph from caid through FEAT-051's `explorer-graph` query. Explorer state
 * (selection, filters, layout) stays as it is; only the graph underneath changes.
 */
import { useEffect, useState } from "react";
import { errorText } from "../../../caid/browser.ts";
import type { ExplorerGraph } from "../graph.ts";

/** Reads the graph as it was at the end of a day (`YYYY-MM-DD`). */
export type ReadAsOf = (date: string) => Promise<ExplorerGraph>;

export type AsOfRead =
  | { status: "idle" }
  | { status: "loading"; date: string }
  | { status: "ready"; date: string }
  | { status: "error"; date: string; detail: string };

export const IDLE_AS_OF: AsOfRead = { status: "idle" };

/**
 * The graph to filter: the loaded one for today or without `readAsOf` (sample data, where the
 * filter step's validity check is the whole as-of filter), otherwise the graph read for `asOf`.
 * While a read runs, or when it fails, the loaded graph stays and the filter step still drops
 * edges that had not started by then.
 */
export function useAsOfGraph(
  loaded: ExplorerGraph,
  asOf: string | null,
  readAsOf: ReadAsOf | undefined,
): { graph: ExplorerGraph; read: AsOfRead } {
  const [result, setResult] = useState<{ date: string; graph: ExplorerGraph } | null>(null);
  const [read, setRead] = useState<AsOfRead>(IDLE_AS_OF);

  useEffect(() => {
    if (!readAsOf || asOf === null) {
      setRead(IDLE_AS_OF);
      return;
    }
    let current = true;
    setRead({ status: "loading", date: asOf });
    readAsOf(asOf).then(
      (graph) => {
        if (!current) return;
        setResult({ date: asOf, graph });
        setRead({ status: "ready", date: asOf });
      },
      (error: unknown) => {
        if (!current) return;
        setRead({ status: "error", date: asOf, detail: errorText(error) });
      },
    );
    return () => {
      current = false;
    };
  }, [asOf, readAsOf]);

  const graph = readAsOf && asOf !== null && result?.date === asOf ? result.graph : loaded;
  return { graph, read };
}
