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
    expect(result).toEqual({ down: false, status: 200, body: { domains: [{ id: "organization" }] } });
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

  it("reports down when the session is missing or the network fails", async () => {
    expect((await forwardCaidCall(undefined, "GET", "/model", undefined)).down).toBe(true);
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }));
    expect((await forwardCaidCall(session, "POST", "/graph/query", { name: "domain-tree" })).down).toBe(true);
  });

  it("keeps an HTTP status when caid answers", async () => {
    vi.stubGlobal("fetch", async () => ({
      status: 401,
      text: async () => JSON.stringify({ error: { message: "A valid session token is required." } }),
    }));
    const result = await forwardCaidCall(session, "GET", "/model", undefined);
    expect(result.down).toBe(false);
    expect(result.status).toBe(401);
  });

  it("refuses a path that leaves the caid origin", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect((await forwardCaidCall(session, "GET", "http://127.0.0.1:9/workspace", undefined)).down).toBe(true);
    expect((await forwardCaidCall(session, "GET", "//evil/model", undefined)).down).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a control path from a view", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const path of ["/control/stop", "/Control/stop", "/%63ontrol/stop", "/control", "/control?x=1"]) {
      expect((await forwardCaidCall(session, "POST", path, {})).down).toBe(true);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
