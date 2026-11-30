import { useCallback, useEffect, useState } from "react";
import { browserCall, errorText, isCaidDown, type CaidCall } from "../caid/browser.ts";

export type CaidLoadStatus = "loading" | "ready" | "error";
export type CaidLoadSource = "fixture" | "live";

type LoadState<T> =
  | { status: "ready"; source: CaidLoadSource; data: T; detail: "" }
  | { status: "loading" | "error"; source: "live"; data: undefined; detail: string };

export type CaidLoadResult<T> = LoadState<T> & { reload: () => void };

/** Load one caid call. Offline and a down probe use the fixture. Live keeps the error and no data. */
export function useCaidLoad<T>(input: {
  connection: "offline" | "probe" | "live";
  call?: CaidCall;
  load: (call: CaidCall) => Promise<T>;
  fixture: T;
  deps?: readonly unknown[];
}): CaidLoadResult<T> {
  const { connection, call, load, fixture, deps = [] } = input;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState<T>>(() =>
    connection === "offline"
      ? { status: "ready", source: "fixture", data: fixture, detail: "" }
      : { status: "loading", source: "live", data: undefined, detail: "" },
  );
  const reload = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    if (connection === "offline") {
      setState((current) =>
        current.status === "ready" && current.source === "fixture" && current.data === fixture
          ? current
          : { status: "ready", source: "fixture", data: fixture, detail: "" },
      );
      return;
    }
    let cancel = false;
    setState((current) =>
      current.status === "loading" ? current : { status: "loading", source: "live", data: undefined, detail: "" },
    );
    const run = call ?? browserCall;
    // caid is down only when a call failed on the network and no call got an answer.
    const seen = { answered: false, down: false };
    const tracked: CaidCall = async (method, path, body) => {
      try {
        const answer = await run(method, path, body);
        seen.answered = true;
        return answer;
      } catch (error) {
        if (isCaidDown(error)) seen.down = true;
        else seen.answered = true;
        throw error;
      }
    };
    let pending: Promise<T>;
    try {
      pending = Promise.resolve(load(tracked));
    } catch (error) {
      pending = Promise.reject(error);
    }
    pending.then(
      (data) => {
        if (cancel) return;
        setState({ status: "ready", source: "live", data, detail: "" });
      },
      (error: unknown) => {
        if (cancel) return;
        if (connection === "probe" && seen.down && !seen.answered) {
          setState({ status: "ready", source: "fixture", data: fixture, detail: "" });
          return;
        }
        setState({ status: "error", source: "live", data: undefined, detail: errorText(error) });
      },
    );
    return () => {
      cancel = true;
    };
  }, [connection, call, load, fixture, attempt, ...deps]);

  return { ...state, reload };
}
