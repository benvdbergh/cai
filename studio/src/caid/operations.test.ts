import { describe, expect, it, vi } from "vitest";
import type { CaidCall } from "./browser.ts";
import { callOperation, operationRequest } from "./operations.ts";

describe("typed caid operations", () => {
  it("fills path parameters and sends the rest as the body", () => {
    expect(operationRequest("viewpoints.run", { id: "cap map" })).toEqual({ method: "POST", path: "/viewpoints/cap%20map/run", body: {} });
    expect(operationRequest("viewpoints.save", { id: "cap-map", viewpoint: { title: "Capabilities" } })).toEqual({
      method: "PUT",
      path: "/viewpoints/cap-map",
      body: { viewpoint: { title: "Capabilities" } },
    });
  });

  it("puts a GET's arguments in the query string", () => {
    expect(operationRequest("node.get", { id: "APP-1", include_working: true })).toEqual({ method: "GET", path: "/node/APP-1?include_working=true" });
  });

  it("calls through the view's caller", async () => {
    const run = vi.fn<CaidCall>(async () => ({ viewpoints: [] }));
    const answer = await callOperation(run, "viewpoints.list");
    expect(run).toHaveBeenCalledWith("GET", "/viewpoints", undefined);
    expect(answer.viewpoints).toEqual([]);
  });
});
