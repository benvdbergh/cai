import { afterEach, describe, expect, it, vi } from "vitest";
import { CAID_ORIGIN, CaidError, browserCall, installCaidBridge, isCaidDown, openStudioView, resetCaidBridge, showProblems } from "./browser.ts";
import { isOpenView, isShowProblems } from "./protocol.ts";

afterEach(() => {
  resetCaidBridge();
  vi.unstubAllGlobals();
  delete (globalThis as { __CAI_CAID__?: string }).__CAI_CAID__;
  delete (globalThis as { __CAI_TOKEN__?: string }).__CAI_TOKEN__;
});

describe("browserCall", () => {
  it("calls the preview origin when no host bridge is installed", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ name: "preview" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(browserCall("GET", "/workspace")).resolves.toEqual({ name: "preview" });
    expect(fetchMock).toHaveBeenCalledWith(
      `${CAID_ORIGIN}/workspace`,
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("uses the host bridge and skips the preview origin", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    (globalThis as { __CAI_CAID__?: string }).__CAI_CAID__ = "http://127.0.0.1:1";
    installCaidBridge({
      postMessage(message) {
        const call = message as { id: number; path: string };
        window.dispatchEvent(
          new MessageEvent("message", {
            data: { type: "cai-result", id: call.id, down: false, status: 200, body: { path: call.path } },
          }),
        );
      },
    });
    await expect(browserCall("GET", "/model")).resolves.toEqual({ path: "/model" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts a view filter only when one is given, and a Problems request", () => {
    const postMessage = vi.fn();
    expect(openStudioView("health")).toBe(false);
    installCaidBridge({ postMessage });
    expect(openStudioView("completeness")).toBe(true);
    expect(openStudioView("completeness", "systems")).toBe(true);
    expect(showProblems("orphan-nodes")).toBe(true);
    expect(postMessage.mock.calls.map(([message]) => message)).toEqual([
      { type: "cai-open-view", view: "completeness" },
      { type: "cai-open-view", view: "completeness", filter: "systems" },
      { type: "cai-show-problems", check: "orphan-nodes" },
    ]);
    expect(isOpenView({ type: "cai-open-view", view: "completeness", filter: "" })).toBe(false);
    expect(isOpenView({ type: "cai-open-view", view: "viewpoints", filter: "x" })).toBe(true);
    expect(isShowProblems({ type: "cai-show-problems", check: "" })).toBe(false);
  });

  it("treats a host down reply as caid down", async () => {
    installCaidBridge({
      postMessage(message) {
        const call = message as { id: number };
        window.dispatchEvent(
          new MessageEvent("message", {
            data: { type: "cai-result", id: call.id, down: true, status: 0, body: {} },
          }),
        );
      },
    });
    const error = await browserCall("GET", "/model").then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect(isCaidDown(error)).toBe(true);
  });

  it("keeps an HTTP error when caid answers", async () => {
    installCaidBridge({
      postMessage(message) {
        const call = message as { id: number };
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              type: "cai-result",
              id: call.id,
              down: false,
              status: 401,
              body: { error: { message: "A valid session token is required." } },
            },
          }),
        );
      },
    });
    const error = await browserCall("GET", "/model").then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(CaidError);
    expect(isCaidDown(error)).toBe(false);
    expect((error as CaidError).status).toBe(401);
  });
});
