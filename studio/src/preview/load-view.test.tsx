import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadView, viewComponent } from "./load-view.ts";

describe("load view", () => {
  it("imports a view module and ignores the Vite analyzer", () => {
    const source = readFileSync(resolve("src/preview/load-view.ts"), "utf8");
    expect(source).toContain("@vite-ignore");
    expect(source).toContain("../views/${viewId}/View.tsx");
    expect(source).not.toContain("../views/${viewId}.tsx");
  });

  it("accepts a default export or a View export", () => {
    function Mark() {
      return null;
    }
    expect(viewComponent({ default: Mark })).toBe(Mark);
    expect(viewComponent({ View: Mark })).toBe(Mark);
    expect(viewComponent({})).toBeUndefined();
  });

  it("rejects a view id outside the shell list", async () => {
    await expect(loadView("connectors")).rejects.toThrow("Unknown view.");
    await expect(loadView("../catalog")).rejects.toThrow("Unknown view.");
  });
});
