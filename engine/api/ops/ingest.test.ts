import { describe, expect, it } from "vitest";
import { operation } from "../operations.ts";

describe("FEAT-023 operations", () => {
  it("AC-023.11: scan, plan and apply are in the registry", () => {
    // covers: AC-023.11
    const scan = operation("ingest.scan");
    const plan = operation("ingest.plan");
    const apply = operation("ingest.apply");
    expect([scan, plan, apply].map((op) => [op.id, op.method, op.path])).toEqual([
      ["ingest.scan", "POST", "/ingest/scan"],
      ["ingest.plan", "POST", "/ingest/plan"],
      ["ingest.apply", "POST", "/ingest/apply"],
    ]);
    expect(scan.tool).toBeUndefined();
    expect(plan.tool).toMatchObject({ name: "ingest_plan", readOnly: true });
    expect(apply.tool).toMatchObject({ name: "ingest_apply", readOnly: false });
    expect(apply.actionClass).toBe("ingest.apply");
    expect(apply.body?.properties?.dry_run?.default).toBe(true);
    expect(apply.body?.required).toEqual([]);
  });
});
