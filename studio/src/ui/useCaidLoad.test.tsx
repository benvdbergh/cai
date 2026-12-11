import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CaidError, CaidTimeoutError, CaidUnreachableError, type CaidCall } from "../caid/browser.ts";
import { CAID_DOWN_DETAIL } from "../samples.ts";
import { useCaidLoad } from "./useCaidLoad.ts";

const fixture = { id: "fixture" };

describe("useCaidLoad", () => {
  it("skips the call when the connection is offline", () => {
    const call = vi.fn<CaidCall>(async () => ({ id: "live" }));
    const load = vi.fn(async () => ({ id: "live" }));
    const { result } = renderHook(() =>
      useCaidLoad({ connection: "offline", call, load, fixture }),
    );
    expect(result.current.status).toBe("ready");
    expect(result.current.source).toBe("fixture");
    expect(result.current.data).toEqual(fixture);
    expect(call).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
  });

  it("returns the fixture when a probe gets CaidUnreachableError", async () => {
    const call = vi.fn<CaidCall>(async () => {
      throw new CaidUnreachableError("caid is down");
    });
    const load = (run: CaidCall) => run("GET", "/model");
    const { result } = renderHook(() =>
      useCaidLoad({ connection: "probe", call, load, fixture }),
    );
    expect(result.current.status).toBe("loading");
    await waitFor(() => {
      expect(result.current.status).toBe("ready");
    });
    expect(result.current.source).toBe("fixture");
    expect(result.current.data).toEqual(fixture);
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("says caid is not running when a probe gets CaidUnreachableError and the build has no sample", async () => {
    const call = vi.fn<CaidCall>(async () => {
      throw new CaidUnreachableError("caid is down");
    });
    const load = async (run: CaidCall) => (await run("GET", "/model")) as { id: string };
    const { result } = renderHook(() => useCaidLoad({ connection: "probe", call, load }));
    await waitFor(() => {
      expect(result.current.status).toBe("error");
    });
    expect(result.current.detail).toBe(CAID_DOWN_DETAIL);
    expect(result.current.data).toBeUndefined();
  });

  it("enters error state on CaidTimeoutError even in probe mode and never falls back to fixture", async () => {
    const call = vi.fn<CaidCall>(async () => {
      throw new CaidTimeoutError("caid did not respond to GET /review within 15s.", 15_000);
    });
    const load = (run: CaidCall) => run("GET", "/review");
    const { result } = renderHook(() =>
      useCaidLoad({ connection: "probe", call, load, fixture }),
    );
    await waitFor(() => {
      expect(result.current.status).toBe("error");
    });
    expect(result.current.source).toBe("live");
    expect(result.current.data).toBeUndefined();
    expect(result.current.detail).toContain("did not respond");
  });

  it("enters error state on CaidError in probe mode", async () => {
    const call = vi.fn<CaidCall>(async () => {
      throw new CaidError(500, "Internal error");
    });
    const load = (run: CaidCall) => run("GET", "/model");
    const { result } = renderHook(() =>
      useCaidLoad({ connection: "probe", call, load, fixture }),
    );
    await waitFor(() => {
      expect(result.current.status).toBe("error");
    });
    expect(result.current.detail).toBe("Internal error");
  });

  it("enters error state on CaidUnreachableError when connection is live", async () => {
    const call = vi.fn<CaidCall>(async () => {
      throw new CaidUnreachableError("caid is down");
    });
    const load = (run: CaidCall) => run("GET", "/model");
    const { result } = renderHook(() =>
      useCaidLoad({ connection: "live", call, load, fixture }),
    );
    await waitFor(() => {
      expect(result.current.status).toBe("error");
    });
    expect(result.current.source).toBe("live");
    expect(result.current.data).toBeUndefined();
  });

  it("returns an error when a live call rejects", async () => {
    const call = vi.fn<CaidCall>(async () => {
      throw new Error("The model is invalid.");
    });
    const load = (run: CaidCall) => run("GET", "/model");
    const { result } = renderHook(() =>
      useCaidLoad({ connection: "live", call, load, fixture }),
    );
    await waitFor(() => {
      expect(result.current.status).toBe("error");
    });
    expect(result.current.detail).toBe("The model is invalid.");
    expect(result.current.source).toBe("live");
    expect(result.current.data).toBeUndefined();
  });

  it("shows the error and not the fixture when the parser throws TypeError after caid answered", async () => {
    // covers: FEAT-047 behaviour 32
    const call = vi.fn<CaidCall>(async () => ({ domains: null }));
    const load = async (run: CaidCall) => {
      const body = (await run("GET", "/model")) as { domains: unknown[] };
      return { id: `live-${body.domains.length}` };
    };
    const { result } = renderHook(() => useCaidLoad({ connection: "probe", call, load, fixture }));
    await waitFor(() => {
      expect(result.current.status).toBe("error");
    });
    expect(result.current.source).toBe("live");
    expect(result.current.data).toBeUndefined();
  });

  it("stays loading while the call is pending", () => {
    const call = vi.fn<CaidCall>(() => new Promise(() => undefined));
    const load = (run: CaidCall) => run("GET", "/model");
    const { result } = renderHook(() =>
      useCaidLoad({ connection: "live", call, load, fixture }),
    );
    expect(result.current.status).toBe("loading");
    expect(call).toHaveBeenCalledTimes(1);
  });
});
