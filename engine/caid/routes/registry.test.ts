// Phase 2 registration: each operation id is in the registry and in the handler map.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { AutonomyGate } from "../../autonomy/index.ts";
import { operation, OPERATIONS } from "../../api/index.ts";
import type { GraphSettings } from "../../graph/index.ts";
import type { ModelLoadResult } from "../../model/load.ts";
import type { Store } from "../../store/index.ts";
import { help, PLANNED, run } from "../../../cli/commands.ts";
import { listTools } from "../../../mcp/server.ts";
import type { Route } from "../dispatch.ts";
import type { Caid } from "../index.ts";
import { startCaid } from "../index.ts";
import { modelProposalHandlers } from "./model.ts";
import { ingestPlanHandlers } from "./ingest.ts";
import { ingestBatchHandlers } from "./ingest-batch.ts";
import { reviewHandlers } from "./review.ts";
import { inboxHandlers } from "./ingest-inbox.ts";

const IDS = [
  "model.propose",
  "model.apply",
  "ingest.scan",
  "ingest.plan",
  "ingest.apply",
  "ingest.batches",
  "ingest.revert",
  "review.list",
  "review.decide",
  "ingest.items.list",
  "ingest.items.paste",
] as const;

const OPTS = { dimensions: 4, bufferPoolBytes: 64 * 1024 * 1024 };
const temps: string[] = [];
const running: Caid[] = [];

afterEach(async () => {
  for (const caid of running.splice(0)) await caid.stop().catch(() => undefined);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function workspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-phase2-"));
  temps.push(dir);
  mkdirSync(join(dir, "model"));
  mkdirSync(join(dir, "vault"));
  writeFileSync(join(dir, "workspace.yaml"), "name: phase2\nembedding:\n  provider: none\nbackup:\n  daily: false\n");
  writeFileSync(join(dir, "model", "domains.yaml"), "- id: systems\n  root: vault/systems\n");
  writeFileSync(join(dir, "model", "types.yaml"), "- name: App\n  prefix: AP\n  domain: systems\n  label: Application\n");
  writeFileSync(join(dir, "model", "relations.yaml"), "[]\n");
  return dir;
}

describe("Phase 2 operation registration", () => {
  it("puts each operation id in the registry and the handler map", async () => {
    for (const id of IDS) expect(OPERATIONS.some((op) => op.id === id)).toBe(true);
    expect(operation("model.propose").tool?.name).toBe("propose_model_change");
    expect(operation("model.apply").tool).toBeUndefined();
    expect(operation("ingest.scan").tool).toBeUndefined();
    expect(operation("ingest.plan").tool?.name).toBe("ingest_plan");
    expect(operation("ingest.apply").tool?.name).toBe("ingest_apply");
    expect(operation("ingest.batches").tool).toBeUndefined();
    expect(operation("ingest.revert").tool?.name).toBe("revert_ingest_batch");
    expect(operation("review.list").tool?.name).toBe("list_review_items");
    expect(operation("review.decide").tool?.name).toBe("resolve_review_item");
    expect(operation("ingest.items.list").tool?.name).toBe("list_ingest_items");
    expect(operation("ingest.items.paste").tool).toBeUndefined();

    const names = listTools().map((tool) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "propose_model_change",
        "ingest_plan",
        "ingest_apply",
        "revert_ingest_batch",
        "list_review_items",
        "resolve_review_item",
        "list_ingest_items",
      ]),
    );

    const handlers = {
      ...modelProposalHandlers({ workspaceDir: "ws", autonomy: {} as AutonomyGate, nodesOfType: async () => [] }),
      ...ingestPlanHandlers({ workspace: "ws", model: {} as ModelLoadResult, store: {} as Store, autonomy: {} as AutonomyGate }),
      ...ingestBatchHandlers({ workspaceDir: "ws" }),
      ...reviewHandlers({ store: {} as Store, model: {} as ModelLoadResult, settings: {} as GraphSettings, autonomy: {} as AutonomyGate }),
      ...inboxHandlers({
        vaultRoot: "vault",
        model: {} as ModelLoadResult,
        classify: () => ({ domain: "", type: "", folder: "", entity: "", confidence: 0, evidence: [] }),
      }),
    };
    // A route is a handler, or a gated handler whose `run` the dispatcher calls after the autonomy gate.
    for (const id of IDS) {
      const route = handlers[id] as Route;
      expect(typeof route === "function" ? route : route.run).toBeTypeOf("function");
    }

    const caid = await startCaid(workspace(), {
      port: 0,
      store: OPTS,
      dailyBackups: false,
      dailyPriority: false,
      ingestOnStart: false,
      embedder: false,
    });
    running.push(caid);
  }, 60_000);

  it("registers cai session record and cai sync-agents", async () => {
    expect(PLANNED).not.toHaveProperty("session");
    expect(PLANNED).not.toHaveProperty("sync-agents");
    const text = help();
    const planned = text.split("Not available yet:")[1] ?? "";
    expect(text).toContain("cai session record");
    expect(text).toContain("cai sync-agents");
    expect(planned).not.toContain("session");
    expect(planned).not.toContain("sync-agents");

    const dir = workspace();
    const lines: string[] = [];
    const io = { out: (line: string) => lines.push(line), err: (line: string) => lines.push(line) };
    expect(await run(["session", "record", "--workspace", dir, "--path", "vault/a.md"], io)).toBe(0);
    expect(await run(["sync-agents", "--help"], io)).toBe(0);
  });
});
