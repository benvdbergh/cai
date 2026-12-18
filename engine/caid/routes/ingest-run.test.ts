// caid's ingest.run for agents (FEAT-075): one review batch by default, a direct run on request, re-read by path.
// Runs on LadybugDB, against temporary workspaces only.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { STORE_OPTIONS, testWorkspace } from "../../graph/testing.ts";
import { type Caid, startCaid } from "../index.ts";

const temps: string[] = [];
const running: Caid[] = [];
afterEach(async () => {
  for (const c of running.splice(0)) await c.stop().catch(() => undefined);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function workspace(yaml = "name: ingest-run-test\n"): string {
  const dir = testWorkspace(yaml);
  temps.push(dir);
  mkdirSync(join(dir, "vault"));
  return dir;
}

/** Write a note with the required front matter; `links` is extra front matter lines. */
function note(dir: string, path: string, title: string, links = "", body = "Body text."): void {
  const file = join(dir, "vault", ...path.split("/"));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `---\ntitle: ${title}\nnote_kind: entity\nstatus: active\nsummary: ${title} in short.\n${links}---\n\n# ${title}\n\n${body}\n`);
}

async function start(dir: string): Promise<Caid> {
  const caid = await startCaid(dir, { port: 0, store: STORE_OPTIONS, embedder: false, dailyBackups: false, dailyPriority: false, ingestOnStart: false });
  running.push(caid);
  return caid;
}

function call(caid: Caid, method: string, path: string, body?: unknown, actor: "agent" | "user" = "agent"): Promise<{ status: number; body: any }> {
  const token = (JSON.parse(readFileSync(caid.sessionFile, "utf8")) as { token: string }).token;
  return new Promise((ok, fail) => {
    const req = request({ host: "127.0.0.1", port: caid.port, method, path, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(actor === "agent" ? { "cai-actor": "agent" } : {}) } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        ok({ status: res.statusCode ?? 0, body: text ? JSON.parse(text) : undefined });
      });
    });
    req.on("error", fail);
    if (body !== undefined) req.write(JSON.stringify(body));
    req.end();
  });
}

const run = (caid: Caid, body: unknown = {}, actor: "agent" | "user" = "agent") => call(caid, "POST", "/ingest/run", body, actor);
const queue = async (caid: Caid) => (await call(caid, "GET", "/review", undefined, "user")).body as { items: any[]; batches?: any[] };
const titles = async (caid: Caid) => ((await call(caid, "GET", "/notifications", undefined, "user")).body.items as { title: string }[]).map((n) => n.title);

function actions(dir: string): { class: string; actor: string; level: string; outcome: string; notify: boolean; targets: string[] }[] {
  const file = join(dir, ".state", "logs", "actions.jsonl");
  return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
}
const agentRuns = (dir: string) => actions(dir).filter((a) => a.class === "ingest.run" && a.actor === "agent");

/** Harborline: a team note and an app note, ingested once by a person. */
async function harborline(yaml?: string): Promise<{ dir: string; caid: Caid }> {
  const dir = workspace(yaml);
  note(dir, "org/harbour-ops.md", "Harbour operations", "entity_id: TM-1\n");
  note(dir, "systems/berth-planner.md", "Berth planner", "entity_id: AP-1\n");
  const caid = await start(dir);
  const first = await run(caid, {}, "user");
  expect(first.status).toBe(200);
  expect(first.body.ingest.entities_created.sort()).toEqual(["AP-1", "TM-1"]);
  return { dir, caid };
}

const LINKED = "entity_id: AP-1\nrelated_entity_ids: [TM-1]\n";

async function waitFor(ready: () => Promise<boolean>, ms = 30_000): Promise<void> {
  const until = Date.now() + ms;
  while (!(await ready())) {
    if (Date.now() > until) throw new Error("Timed out waiting.");
    await new Promise((r) => setTimeout(r, 100));
  }
}

describe("agent re-ingest (FEAT-075)", { timeout: 60_000 }, () => {
  it("AC-075.1: at the default levels an agent's run indexes the text and files new links and entities as one batch", async () => {
    const { dir, caid } = await harborline();
    note(dir, "systems/berth-planner.md", "Berth planner", LINKED, "Edited by an agent.");
    note(dir, "systems/crane-feed.md", "Crane feed", "entity_id: AP-2\n");
    const r = await run(caid, { paths: ["systems/berth-planner.md", "systems/crane-feed.md"] });
    expect(r.status).toBe(200);
    expect(r.body.mode).toBe("batch");
    expect(r.body.decision).toMatchObject({ class: "ingest.run", level: "propose" });
    expect(r.body.ingest.updated).toEqual(["systems/berth-planner.md"]);
    expect(r.body.ingest.added).toEqual(["systems/crane-feed.md"]);
    expect(r.body.ingest.chunks).toBeGreaterThan(0);
    expect(r.body.ingest.entities_created).toEqual([]);
    expect(r.body.ingest.edges_added).toBe(0);
    expect(r.body.ingest.proposed).toContain("AP-2");
    expect(r.body.ingest.proposed).toHaveLength(3);
    expect(typeof r.body.ingest.review_batch).toBe("string");

    const q = await queue(caid);
    const mine = q.items.filter((i) => i.batch === r.body.ingest.review_batch);
    expect(mine.map((i) => i.kind).sort()).toEqual(["edge", "edge", "node"]);
    expect(mine.find((i) => i.kind === "node").target_id).toBe("AP-2");
    expect(q.batches).toEqual([expect.objectContaining({ id: r.body.ingest.review_batch, source_kind: "agent_ingest", created_by: "agent" })]);
    expect(agentRuns(dir)).toEqual([expect.objectContaining({ level: "propose", outcome: "queue", notify: false, targets: ["systems/berth-planner.md", "systems/crane-feed.md"] })]);
  });

  it("AC-075.2: with direct and ingest.run at notify the links apply and the run is reported; at auto it is only logged", async () => {
    const { dir, caid } = await harborline("name: ingest-run-test\nautonomy:\n  ingest.run: notify\n");
    note(dir, "systems/berth-planner.md", "Berth planner", LINKED);
    const direct = await run(caid, { paths: ["systems/berth-planner.md"], direct: true });
    expect(direct.status).toBe(200);
    expect(direct.body.mode).toBe("direct");
    expect(direct.body.ingest.edges_added).toBe(1);
    expect(direct.body.ingest.proposed).toBeUndefined();
    expect(agentRuns(dir)).toEqual([expect.objectContaining({ level: "notify", outcome: "execute", notify: true })]);
    expect(await titles(caid)).toContain("Notes re-read");
    // Without direct, notify still files the batch.
    note(dir, "systems/crane-feed.md", "Crane feed", "entity_id: AP-2\n");
    const batch = await run(caid, { paths: ["systems/crane-feed.md"] });
    expect(batch.body.mode).toBe("batch");
    expect(batch.body.ingest.proposed).toHaveLength(2);
    expect(batch.body.decision.reason).toMatch(/did not ask for a direct run/);

    const auto = await harborline("name: ingest-run-test\nautonomy:\n  ingest.run: auto\n");
    note(auto.dir, "systems/berth-planner.md", "Berth planner", LINKED);
    const quiet = await run(auto.caid, { paths: ["systems/berth-planner.md"], direct: true });
    expect(quiet.body.ingest.edges_added).toBe(1);
    expect(agentRuns(auto.dir)).toEqual([expect.objectContaining({ level: "auto", outcome: "execute", notify: false })]);
    expect(await titles(auto.caid)).not.toContain("Notes re-read");
  });

  it("AC-075.3: paths re-reads only the listed notes, and the next change check still reads the rest", async () => {
    const { dir, caid } = await harborline();
    note(dir, "org/quay-crew.md", "Quay crew");
    note(dir, "org/harbour-ops.md", "Harbour operations", "entity_id: TM-1\n", "Second text.");
    note(dir, "systems/berth-planner.md", "Berth planner", "entity_id: AP-1\n", "Second text.");
    const r = await run(caid, { paths: ["org/harbour-ops.md", "systems/berth-planner.md"] });
    expect(r.body.ingest.updated).toEqual(["org/harbour-ops.md", "systems/berth-planner.md"]);
    expect(r.body.ingest.added).toEqual([]);
    const next = await run(caid, {}, "user");
    expect(next.body.ingest.added).toEqual(["org/quay-crew.md"]);
  });

  it("AC-075.4: a path outside the vault or in an excluded folder is refused; a path that is no file is reported", async () => {
    const { dir, caid } = await harborline("name: ingest-run-test\nexcluded_folders: [private]\n");
    note(dir, "private/salaries.md", "Private");
    for (const path of ["../workspace.yaml", "private/salaries.md", ".state/x.md"]) {
      const r = await run(caid, { paths: [path] });
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe("bad-param");
    }
    expect((await run(caid, { paths: [] })).status).toBe(400);
    expect((await run(caid, { paths: ["org/harbour-ops.md"], full: true })).status).toBe(400);
    rmSync(join(dir, "vault", "systems", "berth-planner.md"));
    const r = await run(caid, { paths: ["systems/berth-planner.md"] });
    expect(r.status).toBe(200);
    expect(r.body.ingest.findings).toEqual([expect.objectContaining({ path: "systems/berth-planner.md", rule: "path.not-file" })]);
    expect(r.body.ingest.archived).toEqual([]);
    expect(agentRuns(dir)).toHaveLength(1);
  });

  it("AC-075.9: direct at propose still files the batch and says why; blocked refuses and runs nothing", async () => {
    const { dir, caid } = await harborline();
    note(dir, "systems/berth-planner.md", "Berth planner", LINKED);
    const r = await run(caid, { paths: ["systems/berth-planner.md"], direct: true });
    expect(r.body.mode).toBe("batch");
    expect(r.body.ingest.proposed).toHaveLength(1);
    expect(r.body.ingest.edges_added).toBe(0);
    expect(r.body.decision.reason).toMatch(/ingest.run at propose does not allow a direct run/);

    const blocked = await harborline("name: ingest-run-test\nautonomy:\n  ingest.run: blocked\n");
    const before = (await call(blocked.caid, "GET", "/ingest/run", undefined, "user")).body.ingest.finished_at;
    const refused = await run(blocked.caid, { paths: ["systems/berth-planner.md"], direct: true });
    expect(refused.status).toBe(403);
    expect(refused.body.error.code).toBe("blocked");
    expect((await call(blocked.caid, "GET", "/ingest/run", undefined, "user")).body.ingest.finished_at).toBe(before);
    expect(agentRuns(blocked.dir)).toEqual([expect.objectContaining({ level: "blocked", outcome: "refuse" })]);
  });

  it("AC-075.10: a batch run that finds no link change creates no review run", async () => {
    const { dir, caid } = await harborline();
    note(dir, "systems/berth-planner.md", "Berth planner", "entity_id: AP-1\n", "Only the text changed.");
    const r = await run(caid, { paths: ["systems/berth-planner.md"] });
    expect(r.body.mode).toBe("batch");
    expect(r.body.ingest.updated).toEqual(["systems/berth-planner.md"]);
    expect(r.body.ingest.proposed).toEqual([]);
    expect(r.body.ingest.review_batch).toBeUndefined();
    expect((await queue(caid)).batches ?? []).toEqual([]);
  });

  it("AC-075.11: a batch run proposes a dropped link's retire and a role change, and lists a deleted note as not applied", async () => {
    const { dir, caid } = await harborline();
    note(dir, "systems/berth-planner.md", "Berth planner", LINKED);
    note(dir, "systems/crane-feed.md", "Crane feed", "entity_id: AP-2\n");
    expect((await run(caid, {}, "user")).body.ingest.edges_added).toBe(2);
    note(dir, "systems/berth-planner.md", "Berth planner", "entity_id: AP-1\n");
    note(dir, "systems/crane-feed.md", "Crane feed", "related_entity_ids: [AP-2]\n");
    rmSync(join(dir, "vault", "org", "harbour-ops.md"));
    const r = await run(caid);
    expect(r.body.mode).toBe("batch");
    expect(r.body.ingest).toMatchObject({ edges_closed: 0, edges_added: 0, archived: [] });
    expect(r.body.ingest.proposed).toHaveLength(2);
    const mine = (await queue(caid)).items.filter((i) => i.batch === r.body.ingest.review_batch);
    expect(mine.map((i) => (i.proposal.retire ? `retire ${i.proposal.to}` : `role ${i.proposal.to} ${i.proposal.role}`)).sort()).toEqual(["retire TM-1", "role AP-2 supporting"]);
    const left = r.body.ingest.not_applied as { path: string; to: string; edge_id: string; reason: string }[];
    expect(left).toEqual([expect.objectContaining({ path: "org/harbour-ops.md", to: "TM-1", reason: expect.stringMatching(/note file is deleted/) })]);
    // The cursor stayed: a person's run archives the deleted note, and leaves the batch's proposals to review.
    const person = await run(caid, {}, "user");
    expect(person.body.ingest).toMatchObject({ archived: ["org/harbour-ops.md"], edges_closed: 1, edges_added: 0 });
    expect((await queue(caid)).items.filter((i) => i.batch === r.body.ingest.review_batch)).toHaveLength(2);
  });

  it("AC-075.13: a person's run and caid's catch-up leave an agent batch's open and rejected link proposals to review", async () => {
    // covers: AC-013.15, AC-075.1
    const { dir, caid } = await harborline();
    note(dir, "systems/berth-planner.md", "Berth planner", LINKED);
    note(dir, "systems/crane-feed.md", "Crane feed", "related_entity_ids: [TM-1]\n");
    const batch = await run(caid);
    expect(batch.body.ingest.proposed).toHaveLength(2);
    const [berth, crane] = (await queue(caid)).items.filter((i) => i.kind === "edge").sort((a, b) => a.evidence[0].localeCompare(b.evidence[0]));
    expect((await call(caid, "POST", `/review/${encodeURIComponent(crane.id)}/decide`, { decision: "reject" }, "user")).status).toBe(200);
    const person = await run(caid, {}, "user");
    expect(person.body.ingest.edges_added).toBe(0);
    expect(person.body.ingest.findings).toEqual([expect.objectContaining({ path: "systems/crane-feed.md", rule: "link.rejected" })]);
    expect((await queue(caid)).items.filter((i) => i.kind === "edge").map((i) => i.id)).toEqual([berth.id]);
    await caid.stop();
    note(dir, "systems/berth-planner.md", "Berth planner", LINKED, "Edited while caid was stopped.");
    const restarted = await startCaid(dir, { port: 0, store: STORE_OPTIONS, embedder: false, dailyBackups: false, dailyPriority: false, ingestOnStart: true });
    running.push(restarted);
    await waitFor(async () => (await call(restarted, "GET", "/ingest/run", undefined, "user")).body.ingest !== null);
    expect((await call(restarted, "GET", "/ingest/run", undefined, "user")).body.ingest.report).toMatchObject({ updated: ["systems/berth-planner.md"], edges_added: 0 });
    expect((await queue(restarted)).items.filter((i) => i.kind === "edge").map((i) => i.id)).toEqual([berth.id]);
  });

  it("AC-075.11: a link a person rejected stays rejected when a batch run reads the note again, and is listed as not applied", async () => {
    const { dir, caid } = await harborline();
    note(dir, "systems/berth-planner.md", "Berth planner", LINKED);
    const first = await run(caid, { paths: ["systems/berth-planner.md"] });
    const [edgeId] = first.body.ingest.proposed;
    const decided = await call(caid, "POST", `/review/${encodeURIComponent(`edge:${edgeId}`)}/decide`, { decision: "reject" }, "user");
    expect(decided.status).toBe(200);
    note(dir, "systems/berth-planner.md", "Berth planner", LINKED, "Edited again.");
    const again = await run(caid, { paths: ["systems/berth-planner.md"] });
    expect(again.body.ingest.proposed).toEqual([]);
    expect(again.body.ingest.not_applied).toEqual([expect.objectContaining({ path: "systems/berth-planner.md", to: "TM-1", edge_id: edgeId, reason: expect.stringMatching(/rejected this link/) })]);
    expect((await queue(caid)).items.filter((i) => i.kind === "edge")).toEqual([]);
  });

  it("AC-075.12: a user's run applies link changes as before", async () => {
    const { dir, caid } = await harborline("name: ingest-run-test\nautonomy:\n  ingest.run: blocked\n");
    note(dir, "systems/berth-planner.md", "Berth planner", LINKED);
    const added = await run(caid, {}, "user");
    expect(added.status).toBe(200);
    expect(added.body).toMatchObject({ mode: "direct" });
    expect(added.body.decision).toBeUndefined();
    expect(added.body.ingest).toMatchObject({ edges_added: 1, edges_closed: 0 });
    expect(added.body.ingest.proposed).toBeUndefined();
    note(dir, "systems/berth-planner.md", "Berth planner", "entity_id: AP-1\n");
    expect((await run(caid, { paths: ["systems/berth-planner.md"] }, "user")).body.ingest).toMatchObject({ edges_added: 0, edges_closed: 1 });
    expect((await queue(caid)).items).toEqual([]);
  });
});
