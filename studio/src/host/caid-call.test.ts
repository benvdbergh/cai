import { afterEach, describe, expect, it, vi } from "vitest";
import { forwardCaidCall } from "./caid-call.ts";
import type { ConnectedCaid } from "./live-workspace.ts";

const session: ConnectedCaid = {
  name: "cai-vault",
  path: "C:\\Users\\vandenbb\\cai-vault",
  baseUrl: "http://127.0.0.1:7422",
  token: "abc123token",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("forwardCaidCall", () => {
  it("calls the session base URL with the session token", async () => {
    const fetchMock = vi.fn(async () => ({
      status: 200,
      text: async () => JSON.stringify({ domains: [{ id: "organization" }] }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await forwardCaidCall(session, "GET", "/model", undefined);
    expect(result).toMatchObject({
      kind: "ok",
      down: false,
      status: 200,
      body: { domains: [{ id: "organization" }] },
    });
    expect(typeof result.elapsedMs).toBe("number");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:7422/model",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          authorization: "Bearer abc123token",
          "cai-api-version": "1",
        }),
      }),
    );
  });

  it("distinguishes missing session and network failure as down", async () => {
    const missing = await forwardCaidCall(undefined, "GET", "/model", undefined);
    expect(missing.kind).toBe("no_session");
    expect(missing.down).toBe(true);

    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }));
    const unreachable = await forwardCaidCall(session, "POST", "/graph/query", { name: "domain-tree" });
    expect(unreachable.kind).toBe("unreachable");
    expect(unreachable.down).toBe(true);
  });

  it("reports TimeoutError and AbortError as timeout and NOT down", async () => {
    const timeoutErr = new DOMException("The operation timed out.", "TimeoutError");
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw timeoutErr;
    }));
    const timedOut = await forwardCaidCall(session, "GET", "/review", undefined);
    expect(timedOut.kind).toBe("timeout");
    expect(timedOut.down).toBe(false);
    expect(timedOut.message).toContain("GET /review");

    const abortErr = new DOMException("The operation was aborted.", "AbortError");
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw abortErr;
    }));
    const aborted = await forwardCaidCall(session, "GET", "/review", undefined);
    expect(aborted.kind).toBe("timeout");
    expect(aborted.down).toBe(false);
  });

  it("keeps an HTTP status when caid answers", async () => {
    vi.stubGlobal("fetch", async () => ({
      status: 401,
      text: async () => JSON.stringify({ error: { message: "A valid session token is required." } }),
    }));
    const result = await forwardCaidCall(session, "GET", "/model", undefined);
    expect(result.kind).toBe("http_error");
    expect(result.down).toBe(false);
    expect(result.status).toBe(401);
  });

  it("refuses a path that leaves the caid origin with blocked_path and down false", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const external = await forwardCaidCall(session, "GET", "http://127.0.0.1:9/workspace", undefined);
    expect(external.kind).toBe("blocked_path");
    expect(external.down).toBe(false);
    const schemeRelative = await forwardCaidCall(session, "GET", "//evil/model", undefined);
    expect(schemeRelative.kind).toBe("blocked_path");
    expect(schemeRelative.down).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a control path from a view with blocked_path and down false", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const path of ["/control/stop", "/Control/stop", "/%63ontrol/stop", "/control", "/control?x=1"]) {
      const result = await forwardCaidCall(session, "POST", path, {});
      expect(result.kind).toBe("blocked_path");
      expect(result.down).toBe(false);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
