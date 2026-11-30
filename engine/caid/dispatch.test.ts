// FEAT-016 behaviour 3 and FEAT-026 behaviour 10: caid checks a write against its operation's action class before the handler runs.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { operation } from "../api/index.ts";
import { AutonomyGate, readAutonomySettings } from "../autonomy/index.ts";
import { gateOperation } from "./dispatch.ts";
import type { RequestContext } from "./service.ts";

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function gateWith(levels: Record<string, string> = {}): AutonomyGate {
  const dir = mkdtempSync(join(tmpdir(), "cai-dispatch-"));
  temps.push(dir);
  return new AutonomyGate(readAutonomySettings({ autonomy: levels }), join(dir, "actions.jsonl"));
}

const ctx = (actor: "agent" | "user", params: Record<string, string> = {}): RequestContext => ({ params, query: {}, body: {}, actor });

describe("the autonomy gate of the dispatcher", () => {
  it("refuses an agent call to a write that has no action class, and runs a user call", async () => {
    const run = gateOperation(operation("graph.backup"), async () => ({ ran: true }), gateWith());
    await expect(run(ctx("agent"))).rejects.toMatchObject({ code: "blocked" });
    await expect(run(ctx("user"))).resolves.toEqual({ ran: true });
  });

  it("checks an agent revert as nodes.organize with the batch's file count; above ingest.bulk_limit it is bulk.change and waits", async () => {
    let ran = 0;
    const route = (files: number) => ({ facts: () => ({ files, targets: ["BATCH-1"], summary: "revert" }), run: async () => ({ batch: { id: "BATCH-1" }, ran: ++ran }) });
    const autonomy = gateWith();
    await expect(gateOperation(operation("ingest.revert"), route(1), autonomy)(ctx("agent", { id: "BATCH-1" }))).resolves.toMatchObject({ ran: 1 });
    const big = await gateOperation(operation("ingest.revert"), route(autonomy.settings.bulkLimit + 1), autonomy)(ctx("agent", { id: "BATCH-1" }));
    expect(big).toMatchObject({ status: "queued", decision: { class: "bulk.change" } });
    expect(ran).toBe(1);
  });

  it("queues an agent model apply even when model.change is auto", async () => {
    const run = gateOperation(operation("model.apply"), async () => ({ applied: true }), gateWith({ "model.change": "auto" }));
    await expect(run(ctx("agent"))).resolves.toMatchObject({ status: "queued", decision: { level: "propose" } });
    await expect(run(ctx("user"))).resolves.toEqual({ applied: true });
  });

  it("runs a read without a check", async () => {
    const run = gateOperation(operation("graph.query"), async () => ({ rows: [] }), gateWith());
    await expect(run(ctx("agent"))).resolves.toEqual({ rows: [] });
  });
});
