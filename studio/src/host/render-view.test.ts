/** @vitest-environment node */
import { describe, expect, it } from "vitest";
import { VIEW_IDS } from "../catalog.ts";
import { renderStudioView } from "./render-view.ts";

describe("renderStudioView", () => {
  it("renders every view in Node and omits the placeholder sentence", () => {
    for (const viewId of VIEW_IDS) {
      const html = renderStudioView(viewId);
      expect(html).not.toContain("opens in this tab");
      expect(html).toContain("<");
    }
  });

  it("renders cai-vault and omits payments-platform when that workspace is live", () => {
    const html = renderStudioView("workspace", {
      name: "cai-vault",
      path: "C:\\Users\\vandenbb\\cai-vault",
    });
    expect(html).toContain("cai-vault");
    expect(html).toContain("active");
    expect(html).not.toContain("payments-platform");
    expect(html).not.toContain("Sample data");
  });
});
