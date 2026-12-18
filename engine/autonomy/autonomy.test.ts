import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ACTION_CLASSES, type Action, AutonomyGate, decide, readAutonomySettings } from "./index.ts";

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const defaults = readAutonomySettings({});
const agent = (a: Omit<Action, "actor">): Action => ({ actor: "agent", ...a });

describe("autonomy-level enforcement (FEAT-006)", () => {
  it("AC-006.1: with no settings, every class gets its default level and outcome", () => {
    const got = Object.fromEntries(ACTION_CLASSES.map((c) => {
      const d = decide(defaults, agent({ class: c, confidence: 0.9, files: 1 }));
      return [c, `${d.level}/${d.outcome}`];
    }));
    expect(got).toEqual({
      "notes.edit": "auto/execute",
      "nodes.organize": "auto/execute",
      "core.write": "propose/queue",
      "working.write": "auto/execute",
      "proposals.queue": "auto/execute",
      "ingest.apply": "propose/queue",
      "ingest.run": "propose/queue",
      "review.decide": "notify/execute",
      "edge.supersede": "propose/queue",
      "working.promote": "propose/queue",
      "working.merge": "propose/queue",
      "node.retire": "notify/execute",
      "bulk.change": "propose/queue",
      "model.change": "propose/queue",
      "viewpoint.change": "notify/execute",
      "target.realize": "propose/queue",
      "external.write": "blocked/refuse",
    });
    expect(decide(defaults, agent({ class: "node.retire" })).notify).toBe(true);
    expect(decide(defaults, agent({ class: "notes.edit", files: 1 })).notify).toBe(false);
  });

  it("refuses a confidence that is not finite, and a file change without a file count", () => {
    for (const confidence of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(decide(defaults, agent({ class: "core.write", confidence })).outcome).toBe("refuse");
      expect(decide(defaults, agent({ class: "ingest.apply", confidence })).outcome).toBe("refuse");
    }
    for (const c of ["notes.edit", "nodes.organize"] as const) {
      expect(decide(defaults, agent({ class: c })).outcome).toBe("refuse");
      expect(decide(defaults, agent({ class: c, files: 1.5 })).outcome).toBe("refuse");
      expect(decide(defaults, agent({ class: c, files: 0 })).outcome).toBe("execute");
    }
  });

  it("AC-006.2: ingest.apply at auto applies items at or above classifier.auto_apply_score and queues the rest", () => {
    const s = readAutonomySettings({ autonomy: { "ingest.apply": "auto" } });
    expect(decide(s, agent({ class: "ingest.apply", confidence: 0.9 })).outcome).toBe("execute");
    expect(decide(s, agent({ class: "ingest.apply", confidence: 0.6 })).outcome).toBe("queue");
    const lower = readAutonomySettings({ autonomy: { "ingest.apply": "auto" }, confidence: { auto: 0.5 } });
    expect(decide(lower, agent({ class: "ingest.apply", confidence: 0.6 })).outcome).toBe("execute");
    const renamed = readAutonomySettings({ autonomy: { "ingest.apply": "auto" }, classifier: { auto_apply_score: 0.5 } });
    expect(decide(renamed, agent({ class: "ingest.apply", confidence: 0.6 })).outcome).toBe("execute");
  });

  it("AC-006.3: more files than the bulk limit is decided as bulk.change", () => {
    const big = decide(defaults, agent({ class: "nodes.organize", files: 26 }));
    expect([big.class, big.level, big.outcome]).toEqual(["bulk.change", "propose", "queue"]);
    expect(decide(defaults, agent({ class: "nodes.organize", files: 25 })).outcome).toBe("execute");
  });

  it("AC-006.4: a domain override applies only in its domain", () => {
    const s = readAutonomySettings({ autonomy: { "core.write": "auto", overrides: [{ class: "core.write", domain: "finance", level: "propose" }] } });
    expect(decide(s, agent({ class: "core.write", domain: "finance" })).outcome).toBe("queue");
    expect(decide(s, agent({ class: "core.write", domain: "fleet" })).outcome).toBe("execute");
  });

  it("AC-006.5: the most specific override wins; a tie goes to the more restrictive level", () => {
    const s = readAutonomySettings({
      autonomy: {
        overrides: [
          { class: "review.decide", profile: "general", level: "propose" },
          { class: "review.decide", profile: "general", domain: "fleet", level: "auto" },
          { class: "review.decide", input_type: "email", level: "notify" },
          { class: "review.decide", domain: "ops", level: "blocked" },
        ],
      },
    });
    expect(decide(s, agent({ class: "review.decide", domain: "fleet" })).level).toBe("auto");
    expect(decide(s, agent({ class: "review.decide", domain: "strategy" })).level).toBe("propose");
    expect(decide(s, agent({ class: "review.decide", domain: "ops" })).level).toBe("blocked");
    expect(decide(s, agent({ class: "review.decide", profile: "curator", input_type: "email" })).level).toBe("notify");
  });

  it("AC-006.6: superseding an edge waits for a person by default, at any confidence (FEAT-060)", () => {
    expect(decide(defaults, agent({ class: "edge.supersede", confidence: 0.95 })).outcome).toBe("queue");
    const s = readAutonomySettings({ autonomy: { "edge.supersede": "notify" } });
    const low = decide(s, agent({ class: "edge.supersede", confidence: 0.2 }));
    expect([low.outcome, low.notify]).toEqual(["execute", true]);
  });

  it("AC-006.7: a merge into the core always waits for a person", () => {
    for (const level of ["auto", "notify"]) {
      const s = readAutonomySettings({ autonomy: { "working.merge": level } });
      expect(decide(s, agent({ class: "working.merge", confidence: 0.99 }))).toMatchObject({ level: "propose", outcome: "queue" });
    }
  });

  it("AC-006.8: invalid autonomy settings are refused, naming the setting", () => {
    expect(() => readAutonomySettings({ autonomy: { "external.write": "auto" } })).toThrow(/external\.write is blocked in v1/);
    expect(() => readAutonomySettings({ autonomy: { overrides: [{ class: "external.write", domain: "x", level: "notify" }] } })).toThrow(/external\.write is blocked in v1/);
    expect(() => readAutonomySettings({ autonomy: { "jira.sync": "auto" } })).toThrow(/autonomy\.jira\.sync is not an action class/);
    expect(() => readAutonomySettings({ autonomy: { "notes.edit": "sometimes" } })).toThrow(/autonomy\.notes\.edit must be one of auto, notify, propose, blocked/);
    expect(() => readAutonomySettings({ autonomy: { overrides: [{ class: "notes.edit", level: "auto" }] } })).toThrow(/overrides\[0\] needs at least one of profile/);
  });

  it("AC-060.13: an agent's core write follows its level, not its confidence", () => {
    expect(decide(defaults, agent({ class: "core.write", confidence: 0.95 })).outcome).toBe("queue");
    const auto = readAutonomySettings({ autonomy: { "core.write": "auto" } });
    expect(decide(auto, agent({ class: "core.write", confidence: 0.1 })).outcome).toBe("execute");
    expect(decide(auto, agent({ class: "core.write" })).outcome).toBe("execute");
  });

  it("AC-070.10: at auto, promotion and core writes follow the level alone; old confidence keys no longer gate them", () => {
    const s = readAutonomySettings({ autonomy: { "working.promote": "auto", "core.write": "auto" }, promotion: { auto_confidence: 0.95, per_type: { Competitor: { auto_confidence: 0.95 } } } });
    expect(decide(s, agent({ class: "working.promote", confidence: 0.1, target_type: "Competitor" })).outcome).toBe("execute");
    expect(decide(s, agent({ class: "core.write", confidence: 0.3 }))).toMatchObject({ level: "auto", outcome: "execute" });
  });

  it("AC-006.10: every decision is logged; a user action executes with level user", () => {
    const dir = mkdtempSync(join(tmpdir(), "cai-autonomy-"));
    temps.push(dir);
    const log = join(dir, ".state", "logs", "actions.jsonl");
    const gate = new AutonomyGate(defaults, log);
    gate.check(agent({ class: "external.write", targets: ["JIRA-1"], summary: "Close the ticket" }));
    expect(gate.check({ actor: "user", class: "external.write" })).toMatchObject({ level: "user", outcome: "execute" });
    const lines = readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ actor: "agent", profile: "general", class: "external.write", level: "blocked", outcome: "refuse", targets: ["JIRA-1"], summary: "Close the ticket" });
    expect(lines[0].reason).toEqual(expect.any(String));
    expect(lines[1]).toMatchObject({ actor: "user", profile: null, level: "user", outcome: "execute" });
  });
});
