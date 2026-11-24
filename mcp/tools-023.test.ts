import { describe, expect, it } from "vitest";
import { feat023Tools } from "./tools-023.ts";

describe("FEAT-023 MCP tools", () => {
  it("AC-023.11: the tools are ingest_plan and ingest_apply", () => {
    // covers: AC-023.11
    const tools = feat023Tools();
    expect(tools.map((tool) => tool.name)).toEqual(["ingest_plan", "ingest_apply"]);
    expect(tools[0]?.readOnly).toBe(true);
    expect(tools[0]?.inputSchema.properties?.dry_run).toBeUndefined();
    expect(tools[1]?.readOnly).toBe(false);
    expect(tools[1]?.inputSchema.properties?.dry_run).toMatchObject({ type: "boolean", default: true });
    expect(tools[1]?.op.path).toBe("/ingest/apply");
    expect(tools[0]?.op.path).toBe("/ingest/plan");
  });
});
