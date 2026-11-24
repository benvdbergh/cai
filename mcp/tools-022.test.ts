import { describe, expect, it } from "vitest";
import { feat022Operations } from "../engine/api/feat-022.ts";
import { callModelChangeTool, modelChangeTools } from "./tools-022.ts";

describe("propose_model_change (FEAT-022)", () => {
  it("AC-022.7: the only tool is propose_model_change, and apply has no tool", () => {
    // covers: AC-022.7
    const tools = modelChangeTools();
    expect(tools.map((tool) => tool.name)).toEqual(["propose_model_change"]);
    expect(tools[0]).toMatchObject({ operationId: "model.propose", readOnly: false });
    expect(feat022Operations.find((op) => op.id === "model.apply")?.tool).toBeUndefined();
    expect(feat022Operations.find((op) => op.id === "model.propose")?.actionClass).toBe("proposals.queue");
    expect(feat022Operations.find((op) => op.id === "model.apply")?.actionClass).toBe("model.change");
    expect(callModelChangeTool("propose_model_change", { remove_types: [] })).toEqual({
      operationId: "model.propose",
      args: { remove_types: [] },
    });
  });
});
