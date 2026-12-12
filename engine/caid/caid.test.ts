import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OPERATIONS } from "../api/operations.ts";
import { readSession } from "../api/client.ts";
import { type Caid, startCaid } from "./index.ts";
import { capRows, QUERY_ROW_CAP, writeSessionFile } from "./service.ts";

const FIXTURE = join(process.cwd(), "tests/fixtures/kestrel-bay-ferries");
const STORE = { dimensions: 4, bufferPoolBytes: 64 * 1024 * 1024 };

const temps: string[] = [];
const running: Caid[] = [];
afterEach(async () => {
  for (const c of running.splice(0)) await c.stop().catch(() => undefined);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A copy of the fixture's workspace.yaml and model, without its vault. */
function fixtureWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-caid-"));
  temps.push(dir);
  cpSync(join(FIXTURE, "workspace.yaml"), join(dir, "workspace.yaml"));
  cpSync(join(FIXTURE, "model"), join(dir, "model"), { recursive: true });
  return dir;
}

async function start(dir: string): Promise<Caid> {
  const caid = await startCaid(dir, { port: 0, store: STORE });
  running.push(caid);
  return caid;
}

const tokenOf = (caid: Caid) => (JSON.parse(readFileSync(caid.sessionFile, "utf8")) as { token: string }).token;

function windowsUser(): { name: string; sid: string } {
  const csv = execFileSync("whoami", ["/user", "/fo", "csv", "/nh"], { encoding: "utf8", windowsHide: true }).replace(/^\uFEFF/, "").trim();
  const match = /^"([^"]+)","(S-\d+(?:-\d+)+)"/.exec(csv);
  const name = match?.[1];
  const sid = match?.[2];
  if (!name || !sid) throw new Error(`whoami did not report the current user: ${csv}`);
  return { name, sid };
}

/** icacls listing → ACEs. The first line may start with the file path. */
function sessionAces(file: string, listing: string): { identity: string; rights: string }[] {
  const wanted = file.replaceAll("/", "\\").toLowerCase();
  const aces: { identity: string; rights: string }[] = [];
  for (const raw of listing.split(/\r?\n/)) {
    let line = raw.trim();
    if (line.toLowerCase().startsWith(wanted)) line = line.slice(file.length).trim();
    const mark = line.lastIndexOf(":(");
    if (mark <= 0 || !line.endsWith(")")) continue;
    aces.push({ identity: line.slice(0, mark).trim(), rights: line.slice(mark + 1) });
  }
  return aces;
}

interface Reply {
  status: number;
  body: any;
}

function call(caid: Caid, method: string, path: string, options: { token?: string | null; headers?: Record<string, string>; body?: string } = {}): Promise<Reply> {
  const token = options.token === undefined ? tokenOf(caid) : options.token;
  const headers: Record<string, string> = { ...(token ? { authorization: `Bearer ${token}` } : {}), ...options.headers };
  return new Promise((ok, fail) => {
    const req = request({ host: "127.0.0.1", port: caid.port, method, path, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        ok({ status: res.statusCode ?? 0, body: text ? JSON.parse(text) : undefined });
      });
    });
    req.on("error", fail);
    if (options.body !== undefined) req.write(options.body);
    req.end();
  });
}

const query = (caid: Caid, body: unknown) => call(caid, "POST", "/graph/query", { body: JSON.stringify(body), headers: { "content-type": "application/json" } });

describe("caid service skeleton (FEAT-005)", () => {
  it("AC-005.1: caid starts, writes its session file and serves GET /workspace", async () => {
    const dir = fixtureWorkspace();
    const caid = await start(dir);
    const session = JSON.parse(readFileSync(join(dir, ".state", "caid.json"), "utf8"));
    expect(session).toMatchObject({ pid: process.pid, port: caid.port });
    expect(session.token).toMatch(/^[0-9a-f]{64}$/);
    const reply = await call(caid, "GET", "/workspace");
    expect(reply.status).toBe(200);
    expect(reply.body).toMatchObject({ name: "kestrel-bay-ferries", path: dir, model: { domains: 5, types: 10, relations: 11 } });
  }, 30_000);

  it("FEAT-005 behaviour 9: the session file is readable only by the current user", async (ctx) => {
    const caid = await start(fixtureWorkspace());
    const file = caid.sessionFile;
    expect(JSON.parse(readFileSync(file, "utf8")).token, "the current user must still be able to read the session token").toMatch(/^[0-9a-f]{64}$/);
    if (process.platform === "win32") {
      let listing: string;
      try {
        listing = execFileSync("icacls", [file], { encoding: "utf8", windowsHide: true });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") ctx.skip("icacls is not installed; cannot verify the user-only DACL on .state/caid.json");
        throw e;
      }
      const aces = sessionAces(file, listing);
      const me = windowsUser();
      const allowed = new Set([me.name.toLowerCase(), me.sid.toLowerCase()]);
      expect(aces, `the session file DACL must name only the current user; icacls said:\n${listing}`).toHaveLength(1);
      expect(aces[0]?.rights.includes("(I)"), `inherited access would let other workspace readers open the token; icacls said:\n${listing}`).toBe(false);
      expect(allowed.has(aces[0]?.identity.toLowerCase() ?? ""), `ACE ${aces[0]?.identity} is not ${me.name} (${me.sid}); icacls said:\n${listing}`).toBe(true);
      expect(/\(R|,R|\(M\)|\(F\)/.test(aces[0]?.rights ?? ""), `the current user must keep read access; icacls said:\n${listing}`).toBe(true);
      return;
    }
    expect(statSync(file).mode & 0o777, "the session file mode must stay 0o600").toBe(0o600);
  }, 30_000);

  it("AC-005.2: an invalid model stops start-up at the model step and leaves no lock or session file", async () => {
    const dir = fixtureWorkspace();
    writeFileSync(join(dir, "model", "types.yaml"), "- { name: Orphan, prefix: OR, domain: nowhere }\n");
    await expect(startCaid(dir, { port: 0, store: STORE })).rejects.toMatchObject({ step: "model", message: expect.stringMatching(/^The model is invalid: \w+\.yaml: /) });
    expect(existsSync(join(dir, ".state", "db.lock"))).toBe(false);
    expect(existsSync(join(dir, ".state", "caid.json"))).toBe(false);
  });

  it("AC-005.3: a missing workspace.yaml or a bad ports.caid is refused", async () => {
    const empty = mkdtempSync(join(tmpdir(), "cai-caid-"));
    temps.push(empty);
    mkdirSync(join(empty, "model"));
    await expect(startCaid(empty, { port: 0 })).rejects.toMatchObject({ step: "workspace", message: expect.stringMatching(/workspace\.yaml does not exist/) });
    const dir = fixtureWorkspace();
    writeFileSync(join(dir, "workspace.yaml"), "name: x\nports:\n  caid: seventy\n");
    await expect(startCaid(dir)).rejects.toMatchObject({ step: "workspace", message: expect.stringMatching(/ports\.caid must be a port number/) });
  });

  it("AC-005.4: a second caid on the same workspace refuses and the first keeps serving", async () => {
    const dir = fixtureWorkspace();
    const first = await start(dir);
    await expect(startCaid(dir, { port: 0, store: STORE })).rejects.toMatchObject({ step: "store", message: expect.stringMatching(/already has this workspace's database open/) });
    expect((await call(first, "GET", "/workspace")).status).toBe(200);
  }, 30_000);

  it("AC-005.5: a request without the token or with a wrong one gets 401", async () => {
    const caid = await start(fixtureWorkspace());
    for (const token of [null, "0".repeat(64), "short"]) {
      const reply = await call(caid, "GET", "/workspace", { token });
      expect(reply.status).toBe(401);
      expect(reply.body.error.code).toBe("unauthorized");
    }
  });

  it("AC-005.6: non-local origins and hosts get 403; a VS Code webview origin is served", async () => {
    const caid = await start(fixtureWorkspace());
    const origin = await call(caid, "GET", "/workspace", { headers: { origin: "https://evil.example" } });
    expect(origin.status).toBe(403);
    expect(origin.body.error.code).toBe("forbidden");
    const host = await call(caid, "GET", "/workspace", { headers: { host: `evil.example:${caid.port}` } });
    expect(host.status).toBe(403);
    expect((await call(caid, "GET", "/workspace", { headers: { origin: "vscode-webview://abc123" } })).status).toBe(200);
    expect((await call(caid, "GET", "/workspace", { headers: { origin: `http://localhost:${caid.port}` } })).status).toBe(200);
  });

  it("AC-005.7: POST /graph/query runs a named query and reports unknown queries and bad parameters", async () => {
    const caid = await start(fixtureWorkspace());
    const ok = await query(caid, { name: "domain-tree", params: { domain: "organization" } });
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ rows: [] });
    const unknown = await query(caid, { name: "no-such-query" });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.code).toBe("unknown-query");
    const missing = await query(caid, { name: "domain-tree" });
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe("bad-param");
    const malformed = await call(caid, "POST", "/graph/query", { body: "{not json" });
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe("bad-request");
  });

  it("AC-005.8: GET /model returns the model as loaded", async () => {
    const caid = await start(fixtureWorkspace());
    const reply = await call(caid, "GET", "/model");
    expect(reply.status).toBe(200);
    expect(reply.body.domains.map((d: { id: string }) => d.id)).toEqual(["strategy", "organization", "services", "operations", "fleet"]);
    expect(reply.body.types).toHaveLength(10);
    expect(reply.body.relations.find((r: { type: string }) => r.type === "SAILS")).toMatchObject({ vocabulary: "serving" });
  });

  it("AC-005.9: stopping closes the port and removes the session file and lock", async () => {
    const dir = fixtureWorkspace();
    const caid = await startCaid(dir, { port: 0, store: STORE });
    await caid.stop();
    expect(existsSync(join(dir, ".state", "caid.json"))).toBe(false);
    expect(existsSync(join(dir, ".state", "db.lock"))).toBe(false);
    await expect(call(caid, "GET", "/workspace", { token: "x" })).rejects.toThrow();
    const again = await start(dir);
    expect((await call(again, "GET", "/workspace")).status).toBe(200);
  });

  it("AC-005.10: unknown path, wrong method and an oversized body get 404, 405 and 413", async () => {
    const caid = await start(fixtureWorkspace());
    const missing = await call(caid, "GET", "/nope");
    expect([missing.status, missing.body.error.code]).toEqual([404, "not-found"]);
    const method = await call(caid, "DELETE", "/workspace");
    expect([method.status, method.body.error.code]).toEqual([405, "method-not-allowed"]);
    const big = await call(caid, "POST", "/graph/query", { body: JSON.stringify({ name: "x".repeat(1024 * 1024 + 10) }) });
    expect([big.status, big.body.error.code]).toEqual([413, "too-large"]);
  });
  it("AC-048.20: POST /control/stop runs caid.stop for the session token", async () => {
    // covers: AC-048.20
    expect(OPERATIONS.some((op) => op.path === "/control/stop")).toBe(false);
    const dir = fixtureWorkspace();
    const caid = await start(dir);
    const file = caid.sessionFile;
    const denied = await call(caid, "POST", "/control/stop", { token: "not-the-token" });
    expect(denied.status).toBe(401);
    expect(existsSync(file)).toBe(true);
    const reply = await call(caid, "POST", "/control/stop");
    expect(reply.status).toBe(200);
    expect(reply.body).toEqual({ stopping: true });
    for (let i = 0; i < 50 && existsSync(file); i++) {
      await new Promise((done) => setTimeout(done, 20));
    }
    expect(existsSync(file)).toBe(false);
  });

  it("FEAT-005 behaviour 9: the session file is restricted while it is still empty, before the token is written", () => {
    const dir = fixtureWorkspace();
    mkdirSync(join(dir, ".state"));
    const file = join(dir, ".state", "caid.json");
    writeFileSync(file, "stale");
    const seen: string[] = [];
    writeSessionFile(file, { pid: 1, port: 2, token: "t", started_at: "now" }, (f) => seen.push(readFileSync(f, "utf8")));
    expect(seen).toEqual([""]);
    expect(JSON.parse(readFileSync(file, "utf8"))).toMatchObject({ pid: 1, port: 2, token: "t" });
    expect(() => writeSessionFile(file, { pid: 1, port: 2, token: "t", started_at: "now" }, () => { throw new Error("icacls failed"); })).toThrow(/cannot be restricted/);
    expect(readFileSync(file, "utf8")).toBe("");
  });

  it("AC-005.9: stop waits for a request in flight before it closes the store", async () => {
    let release!: () => void;
    const gate = new Promise<void>((ok) => (release = ok));
    let embedding!: () => void;
    const started = new Promise<void>((ok) => (embedding = ok));
    const embedder = { url: "http://127.0.0.1:0", dimensions: 4, embed: async (texts: string[]) => (embedding(), await gate, texts.map(() => [1, 0, 0, 0])) };
    const dir = fixtureWorkspace();
    const caid = await startCaid(dir, { port: 0, store: STORE, embedder, dailyBackups: false, dailyPriority: false, ingestOnStart: false });
    running.push(caid);
    const reply = call(caid, "POST", "/working", { body: JSON.stringify({ title: "Harbor idea", evidence: ["session:1"] }), headers: { "content-type": "application/json" } });
    await started;
    const stopped = caid.stop();
    await new Promise((ok) => setTimeout(ok, 50));
    release();
    expect((await reply).status).toBe(200);
    await stopped;
    expect(existsSync(join(dir, ".state", "caid.json"))).toBe(false);
  }, 30_000);

  it("FEAT-016 behaviour 8: POST /graph/query answers at most 500 rows and sets truncated", () => {
    const rows = Array.from({ length: QUERY_ROW_CAP + 1 }, (_, i) => ({ id: i }));
    expect(capRows(rows)).toEqual({ rows: rows.slice(0, QUERY_ROW_CAP), truncated: true });
    expect(capRows(rows.slice(0, 2))).toEqual({ rows: rows.slice(0, 2) });
  });

  it("readSession refuses pid 0, a port outside 1..65535 and a blank token", () => {
    const dir = fixtureWorkspace();
    mkdirSync(join(dir, ".state"));
    const write = (s: unknown) => writeFileSync(join(dir, ".state", "caid.json"), JSON.stringify(s));
    for (const bad of [{ pid: 0, port: 7421, token: "t" }, { pid: process.pid, port: 0, token: "t" }, { pid: process.pid, port: 70000, token: "t" }, { pid: process.pid, port: 1.5, token: "t" }, { pid: process.pid, port: 7421, token: " " }]) {
      write(bad);
      expect(readSession(dir), JSON.stringify(bad)).toBeUndefined();
    }
    write({ pid: process.pid, port: 7421, token: "t" });
    expect(readSession(dir)).toEqual({ pid: process.pid, port: 7421, token: "t" });
  });

  it("B-9: a changed workspace.yaml applies on the next request without a restart; an invalid edit keeps the last good settings", async () => {
    const dir = fixtureWorkspace();
    const caid = await start(dir);
    const file = join(dir, "workspace.yaml");
    const original = readFileSync(file, "utf8");
    writeFileSync(file, `${original.replace(/^name:.*$/m, "")}\nname: Renamed live workspace\nautonomy:\n  core.write: blocked\n`);
    expect((await call(caid, "GET", "/workspace")).body.name).toBe("Renamed live workspace");
    expect(caid.autonomy.settings.levels["core.write"]).toBe("blocked");
    writeFileSync(file, `${original.replace(/^name:.*$/m, "")}\nname: Broken edit\nautonomy:\n  core.write: sometimes\n`);
    const reply = await call(caid, "GET", "/workspace");
    expect(reply.status).toBe(200);
    expect(reply.body.name).toBe("Renamed live workspace");
  });

  it("AC-006.8: caid refuses to start on invalid autonomy settings, at the workspace step", async () => {
    const dir = fixtureWorkspace();
    writeFileSync(join(dir, "workspace.yaml"), "name: x\nautonomy:\n  external.write: auto\n");
    await expect(startCaid(dir, { port: 0, store: STORE })).rejects.toMatchObject({ step: "workspace", message: expect.stringMatching(/external\.write is blocked in v1/) });
  });

  it("AC-022.11, AC-022.13: an applied model change migrates the live database, and a changed model migrates on start", async () => {
    // covers: AC-022.11, AC-022.13
    const dir = fixtureWorkspace();
    mkdirSync(join(dir, "vault"));
    const options = { port: 0, store: STORE, dailyBackups: false, dailyPriority: false, ingestOnStart: false };
    let caid = await startCaid(dir, options);
    running.push(caid);
    const json = { "content-type": "application/json" };
    const relation = { type: "SERVES", from: ["FerryRoute"], to: ["FerryGoal"], cardinality: "many", vocabulary: "association" };
    const proposed = await call(caid, "POST", "/model/propose", { body: JSON.stringify({ relation }), headers: json });
    expect(proposed.status).toBe(200);
    const applied = await call(caid, "POST", "/model/apply", { body: JSON.stringify({ id: proposed.body.id }), headers: json });
    expect(applied.status).toBe(200);
    expect(applied.body.migration).toMatchObject({ added_tables: ["SERVES"], removed_tables: [], backup: expect.stringContaining("-migration") });
    expect(existsSync(join(applied.body.migration.backup, "manifest.json"))).toBe(true);
    // caid serves the new model without a restart.
    expect((await call(caid, "GET", "/model")).body.relations.map((r: { type: string }) => r.type)).toContain("SERVES");

    // A model file changed while caid was stopped migrates the database when caid starts.
    await caid.stop();
    const types = readFileSync(join(dir, "model", "types.yaml"), "utf8");
    writeFileSync(join(dir, "model", "types.yaml"), `${types.trimEnd()}\n- name: FerryDock\n  prefix: FD\n  domain: ${/domain: (\S+)/.exec(types)![1]}\n  label: Dock\n`);
    caid = await startCaid(dir, options);
    running.push(caid);
    expect((await call(caid, "GET", "/model")).body.types.map((t: { name: string }) => t.name)).toContain("FerryDock");
  });
});
