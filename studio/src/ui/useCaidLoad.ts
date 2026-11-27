import { useCallback, useEffect, useState } from "react";
import { browserCall, errorText, isCaidDown, type CaidCall } from "../caid/browser.ts";

export type CaidLoadStatus = "loading" | "ready" | "error";
export type CaidLoadSource = "fixture" | "live";

export interface CaidLoadResult<T> {
  status: CaidLoadStatus;
  source: CaidLoadSource;
  data: T;
  detail: string;
  reload: () => void;
}

interface LoadState<T> {
  status: CaidLoadStatus;
  source: CaidLoadSource;
  data: T;
  detail: string;
}

/** Load one caid call. Offline and a down probe use the fixture. Live keeps the error. */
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
      : { status: "loading", source: "live", data: fixture, detail: "" },
  );
  const reload = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    if (connection === "offline") {
      setState((current) =>
        current.status === "ready" && current.source === "fixture" && current.data === fixture && current.detail === ""
          ? current
          : { status: "ready", source: "fixture", data: fixture, detail: "" },
      );
      return;
    }
    let cancel = false;
    setState((current) => (current.status === "loading" && current.detail === "" ? current : { ...current, status: "loading", detail: "" }));
    const run = call ?? browserCall;
    let pending: Promise<T>;
    try {
      pending = Promise.resolve(load(run));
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
        if (connection === "probe" && isCaidDown(error)) {
          setState({ status: "ready", source: "fixture", data: fixture, detail: "" });
          return;
        }
        setState({ status: "error", source: "live", data: fixture, detail: errorText(error) });
      },
    );
    return () => {
      cancel = true;
    };
  }, [connection, call, load, fixture, attempt, ...deps]);

  return { ...state, reload };
}
