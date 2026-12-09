/** @vitest-environment node */
import { describe, expect, it } from "vitest";
import { VIEW_IDS } from "../catalog.ts";
import { renderStudioView } from "./render-view.ts";

describe("renderStudioView", () => {
  it("renders every view in Node and omits the placeholder sentence", async () => {
    const rendered = await Promise.all(VIEW_IDS.map((viewId) => renderStudioView(viewId)));
    for (const html of rendered) {
      expect(html).not.toContain("opens in this tab");
      expect(html).toContain("<");
    }
  }, 15_000);
});
