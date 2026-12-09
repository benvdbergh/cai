import { useCallback, useEffect, useState } from "react";
import { browserCall, errorText, isCaidDown, type CaidCall } from "../caid/browser.ts";

export type ConnectionMode = "offline" | "probe" | "live";
export type CaidLoadStatus = "loading" | "ready" | "error";
export type CaidLoadSource = "fixture" | "live";

type LoadState<T> =
  | { status: "ready"; source: CaidLoadSource; data: T; detail: "" }
  | { status: "loading" | "error"; source: "live"; data: undefined; detail: string };

export type CaidLoadResult<T> = LoadState<T> & { reload: () => void };

/**
 * Load one caid view payload.
 * Fixture fallback is limited to `offline` mode or a verified unreachable error in `probe` mode.
 * Timeouts, HTTP errors, and parse errors always enter `error` state.
 */
export function useCaidLoad<T>(input: {
  connection: ConnectionMode;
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
    // caid is down only when a call threw CaidUnreachableError and no call got an answer.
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
        if (connection === "probe" && !seen.answered && isCaidDown(error)) {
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
