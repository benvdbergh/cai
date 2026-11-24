import { describe, expect, it } from "vitest";
import { feat023Operations } from "./feat-023.ts";

describe("FEAT-023 operations", () => {
  it("AC-023.11: scan, plan and apply are registered for the integrator", () => {
    // covers: AC-023.11
    expect(feat023Operations.map((op) => [op.id, op.method, op.path])).toEqual([
      ["ingest.scan", "POST", "/ingest/scan"],
      ["ingest.plan", "POST", "/ingest/plan"],
      ["ingest.apply", "POST", "/ingest/apply"],
    ]);
    const scan = feat023Operations[0];
    const plan = feat023Operations[1];
    const apply = feat023Operations[2];
    expect(scan?.tool).toBeUndefined();
    expect(plan?.tool).toMatchObject({ name: "ingest_plan", readOnly: true });
    expect(apply?.tool).toMatchObject({ name: "ingest_apply", readOnly: false });
    expect(apply?.actionClass).toBe("ingest.apply");
    expect(apply?.body?.properties?.dry_run?.default).toBe(true);
    expect(apply?.body?.required).toEqual([]);
  });
});
