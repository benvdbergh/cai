/**
 * ELK.js for the webview, loaded on demand by the layout service in its own chunk (D55). The layout
 * runs in a web worker built inline as a blob (`worker-src blob:` in the webview policy). There is
 * no main-thread ELK.js: when the worker cannot start, the service shows a grid (AC-062.18).
 */
import ELK, { type ELK as ElkApi } from "elkjs/lib/elk-api.js";
import ElkWorker from "elkjs/lib/elk-worker.min.js?worker&inline";

export type ElkEngine = Pick<ElkApi, "layout">;

/** ELK in a web worker. A layout fails, rather than waits for ever, when the worker stops. */
export async function workerElk(): Promise<ElkEngine> {
  let stop: (error: Error) => void = () => undefined;
  const stopped = new Promise<never>((_resolve, reject) => {
    stop = reject;
  });
  stopped.catch(() => undefined);
  const elk = new ELK({
    workerFactory: () => {
      const worker = new ElkWorker();
      worker.addEventListener("error", (event) => stop(new Error(event.message || "The layout worker stopped.")));
      return worker;
    },
  });
  return { layout: (graph, args) => Promise.race([elk.layout(graph, args), stopped]) };
}
