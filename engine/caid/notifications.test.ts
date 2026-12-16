// Notifications endpoint (GET /notifications, operation `notifications.list`).
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CaidClient, operation, validate } from "../api/index.ts";
import { appendPendingBatch } from "../ingest/batch/batch.ts";
import { describeAction, listNotifications, markSeen, nameTargets } from "./notifications.ts";
import { type Caid, startCaid } from "./service.ts";

const STORE_OPTS = { dimensions: 4, bufferPoolBytes: 64 * 1024 * 1024 };
const temps: string[] = [];
const running: Caid[] = [];

afterEach(async () => {
  for (const caid of running.splice(0)) await caid.stop().catch(() => undefined);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function makeWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-notifications-"));
  temps.push(dir);
  mkdirSync(join(dir, "model"));
  mkdirSync(join(dir, "vault"));
  writeFileSync(join(dir, "workspace.yaml"), "name: notify-test\nembedding:\n  provider: none\nbackup:\n  daily: false\n");
  writeFileSync(join(dir, "model", "domains.yaml"), "- id: systems\n  root: vault/systems\n");
  writeFileSync(join(dir, "model", "types.yaml"), "- name: App\n  prefix: AP\n  domain: systems\n  label: Application\n");
  writeFileSync(join(dir, "model", "relations.yaml"), "[]\n");
  return dir;
}

describe("notifications (notifications.list)", () => {
  it("returns an empty list when no workspace logs, batches, or ingest runs exist", () => {
    const dir = makeWorkspace();
    expect(listNotifications({ workspaceDir: dir })).toEqual([]);
  });

  it("aggregates notify actions, executed decisions, batches, and ingest runs sorted newest-first", () => {
    const dir = makeWorkspace();
    const logDir = join(dir, ".state", "logs");
    mkdirSync(logDir, { recursive: true });
    const logPath = join(logDir, "actions.jsonl");
    const entries = [
      // Notify-level action by agent -> kind: "notify"
      {
        at: "2026-12-09T10:00:00.000Z",
        actor: "agent",
        profile: "general",
        requested_class: "edge.supersede",
        class: "edge.supersede",
        level: "notify",
        outcome: "execute",
        notify: true,
        reason: "Default for edge.supersede at confidence 0.9.",
        targets: ["AP-1", "NOTE-2", "vault/systems/app.md", "edge:EDG-1"],
        summary: "Superseded edge on AP-1",
      },
      // Queued action -> excluded from notifications
      {
        at: "2026-12-09T11:00:00.000Z",
        actor: "agent",
        profile: "general",
        requested_class: "working.promote",
        class: "working.promote",
        level: "propose",
        outcome: "queue",
        notify: false,
        reason: "Waits for review.",
        targets: ["MEM-1"],
        summary: "promote MEM-1",
      },
      // Executed user review decision -> kind: "result"
      {
        at: "2026-12-09T12:00:00.000Z",
        actor: "user",
        profile: null,
        requested_class: "review.decide",
        class: "review.decide",
        level: "user",
        outcome: "execute",
        notify: false,
        reason: "A user action needs no autonomy level.",
        targets: ["promotion:MEM-9", "note:NOTE-5"],
        summary: "confirm promotion:MEM-9",
      },
    ];
    writeFileSync(logPath, `${entries.map((e) => JSON.stringify(e)).join("\n")}\nnot-json-line\n`);

    const batch = appendPendingBatch(dir, ["vault/systems/app.md"], new Date("2026-12-09T11:30:00.000Z"));

    const items = listNotifications({
      workspaceDir: dir,
      actionLogPath: logPath,
      lastIngest: () => ({
        finished_at: "2026-12-09T13:00:00.000Z",
        report: {
          mode: "hash",
          full: false,
          added: ["vault/systems/new.md"],
          updated: [],
          renamed: [],
          archived: [],
          needs_text: [],
          relinked: [],
          unlinked: [],
          entities_created: ["AP-2"],
          edges_added: 1,
          edges_closed: 0,
          chunks: 2,
          embedded: false,
          findings: [],
        },
      }),
    });

    expect(items.map((item) => [item.kind, item.at])).toEqual([
      ["result", "2026-12-09T13:00:00.000Z"],
      ["result", "2026-12-09T12:00:00.000Z"],
      ["result", "2026-12-09T11:30:00.000Z"],
      ["notify", "2026-12-09T10:00:00.000Z"],
    ]);

    expect(items[0]).toMatchObject({
      title: "Vault ingest completed",
      detail: "1 added, 1 entities created, 1 edges added",
      targets: [{ kind: "file", path: "vault/systems/new.md" }],
    });
    expect(items[1]).toMatchObject({
      ref: "NT-0003",
      title: "Promotion confirmed",
      detail: "You confirmed this promotion in the review queue.",
      seen: false,
      targets: [
        { kind: "node", id: "MEM-9" },
        { kind: "note", id: "NOTE-5" },
      ],
    });
    expect(items[2]).toMatchObject({
      id: `batch:applied:${batch.id}`,
      targets: [{ kind: "file", path: "vault/systems/app.md" }],
    });
    expect(items[3]).toMatchObject({
      title: "Edge superseded",
      detail: "Agent general: Superseded edge on AP-1. It ran at notify level, so no review item was opened.",
      targets: [
        { kind: "node", id: "AP-1" },
        { kind: "note", id: "NOTE-2" },
        { kind: "file", path: "vault/systems/app.md" },
        { kind: "edge", id: "EDG-1" },
      ],
    });
    expect(validate(operation("notifications.list").response, { items, unseen: items.length, total: items.length })).toEqual([]);
  });

  it("serves GET /notifications over HTTP with empty and populated states", async () => {
    const dir = makeWorkspace();
    const caid = await startCaid(dir, {
      port: 0,
      store: STORE_OPTS,
      dailyBackups: false,
      dailyPriority: false,
      ingestOnStart: false,
      embedder: false,
    });
    running.push(caid);

    const client = new CaidClient({ workspace: dir });
    const op = operation("notifications.list");

    const empty = await client.call(op, {});
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual({ items: [], unseen: 0, total: 0 });
    expect(validate(op.response, empty.body)).toEqual([]);

    // Record a real notify-level action and a batch, then query again.
    caid.autonomy.check({
      class: "node.retire",
      actor: "agent",
      targets: ["AP-1"],
      summary: "Retired AP-1",
    });
    appendPendingBatch(dir, ["vault/systems/app.md"], new Date("2026-12-09T09:00:00.000Z"));
    // Append a malformed line to ensure resilient parsing.
    appendFileSync(caid.autonomy.logPath, "{bad json\n");

    const populated = await client.call(op, {});
    expect(populated.status).toBe(200);
    expect(validate(op.response, populated.body)).toEqual([]);
    const body = populated.body as { items: { id: string; kind: string; title: string; at: string }[] };
    expect(body.items).toHaveLength(2);
    expect(body.items[0]?.kind).toBe("notify");
    expect(body.items[0]?.title).toBe("Node retired");
    expect(body.items[1]?.kind).toBe("result");
    expect(Date.parse(body.items[0]!.at)).toBeGreaterThanOrEqual(Date.parse(body.items[1]!.at));
    expect(populated.body).toMatchObject({ unseen: 2, total: 2 });

    // covers: AC-062.4, AC-062.5
    const seen = operation("notifications.seen");
    const one = await client.call(seen, { ids: [body.items[1]!.id] });
    expect([one.status, one.body]).toEqual([200, { unseen: 1 }]);
    const all = await client.call(seen, { all: true });
    expect([all.status, all.body]).toEqual([200, { unseen: 0 }]);
    const after = await client.call(op, {});
    expect(after.body).toMatchObject({ unseen: 0, total: 2 });
  }, 60_000);

  it("titles a review decision in plain words, without the action class or the gate reason", () => {
    // covers: AC-062.1
    expect(describeAction("review.decide", "confirm edge:EDG-44bd", undefined, false)).toEqual({
      title: "Edge confirmed",
      detail: "You confirmed this edge in the review queue.",
    });
    expect(describeAction("node.retire", "retire AP-1", "general", true).title).toBe("Node retired");
    expect(describeAction("review.decide", "bulk-accept above 0.9", undefined, false).title).toBe("Review items accepted in bulk");
  });

  it("names node, note and edge targets from the graph and keeps the id when the graph has none", async () => {
    // covers: AC-062.2
    const dir = makeWorkspace();
    const logPath = join(dir, "actions.jsonl");
    writeFileSync(
      logPath,
      `${JSON.stringify({ at: "2026-12-09T10:00:00.000Z", actor: "user", class: "review.decide", outcome: "execute", notify: false, targets: ["edge:EDG-1", "AP-9"], summary: "confirm edge:EDG-1" })}\n`,
    );
    const items = listNotifications({ workspaceDir: dir, actionLogPath: logPath });
    await nameTargets(items, {
      nodes: async (ids) => ids.filter((id) => id !== "AP-9").map((id) => ({ id, title: id === "AP-1" ? "Payments" : "Ledger" })),
      edge: async (id) => ({ id, type: "DEPENDS_ON", from: "AP-1", to: "AP-2" }),
    });
    expect(items[0]?.targets).toEqual([
      { kind: "edge", id: "EDG-1", from: "AP-1", label: "Payments DEPENDS_ON Ledger" },
      { kind: "node", id: "AP-9" },
    ]);
  });

  it("marks one item or every item seen; a later item is unseen again", () => {
    // covers: AC-062.4, AC-062.5, AC-062.6
    const dir = makeWorkspace();
    const logPath = join(dir, "actions.jsonl");
    const line = (at: string) =>
      JSON.stringify({ at, actor: "agent", class: "node.retire", outcome: "execute", notify: true, targets: ["AP-1"], summary: "retire AP-1" });
    writeFileSync(logPath, `${line("2026-12-09T10:00:00.000Z")}\n${line("2026-12-09T11:00:00.000Z")}\n`);
    const ctx = { workspaceDir: dir, actionLogPath: logPath };
    const [newest] = listNotifications(ctx);
    expect(markSeen(ctx, { ids: [newest!.id, "unknown"] })).toBe(1);
    expect(listNotifications(ctx).map((item) => item.seen)).toEqual([true, false]);
    expect(markSeen(ctx, { all: true })).toBe(0);
    appendFileSync(logPath, `${line("2026-12-09T12:00:00.000Z")}\n`);
    expect(listNotifications(ctx).map((item) => item.seen)).toEqual([false, true, true]);
  });
});
