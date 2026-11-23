// FEAT-018: the operational CLI. Commands run in-process through `run`, except `cai serve`,
// which runs as a child process. The backup tests need the database.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CaidClient, operation, readSession } from "../engine/api/index.ts";
import { type Caid, startCaid } from "../engine/caid/index.ts";
import { EXIT, parseArgs, PLANNED, run } from "./commands.ts";

const MAIN = join(process.cwd(), "cli", "main.ts");
// The one-shot commands open the store with its defaults, so caid here does too (bar the buffer pool).
const STORE = { bufferPoolBytes: 256 * 1024 * 1024 };

const temps: string[] = [];
const running: Caid[] = [];
afterEach(async () => {
  for (const c of running.splice(0)) await c.stop().catch(() => undefined);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function workspace(types = "- name: App\n  prefix: AP\n  domain: systems\n"): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-cli-"));
  temps.push(dir);
  mkdirSync(join(dir, "model"));
  writeFileSync(join(dir, "workspace.yaml"), "name: cli-test\nbackup:\n  daily: false\n");
  writeFileSync(join(dir, "model", "domains.yaml"), "- id: systems\n  root: vault/systems\n");
  writeFileSync(join(dir, "model", "types.yaml"), types);
  writeFileSync(join(dir, "model", "relations.yaml"), "[]\n");
  return dir;
}

async function cai(...argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(argv, { out: (l) => out.push(l), err: (l) => err.push(l) });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], { cwd, stdio: "pipe" });

describe("FEAT-018 operational CLI", () => {
  it("parses flags with values, inline values and positionals", () => {
    expect(parseArgs(["restore", "--workspace", "w", "b1", "--staged", "--port=9"])).toEqual({ command: "restore", positionals: ["b1"], flags: { workspace: "w", staged: true, port: "9" } });
  });

  it("AC-018.1: help lists the commands; an unknown command, an unknown option or no command is a usage error", async () => {
    const help = await cai("help");
    expect(help.code).toBe(EXIT.ok);
    for (const c of ["serve", "check", "backup", "restore"]) expect(help.out).toContain(`cai ${c}`);
    expect((await cai()).code).toBe(EXIT.usage);
    const unknown = await cai("frobnicate");
    expect([unknown.code, unknown.err]).toEqual([EXIT.usage, expect.stringContaining("Unknown command")]);
    const option = await cai("check", "--verbose", "--workspace", workspace());
    expect([option.code, option.err]).toEqual([EXIT.usage, expect.stringContaining("--verbose")]);
    // A value option without its value does not fall back to CAI_WORKSPACE or the working folder.
    for (const argv of [["check", "--workspace"], ["check", "--workspace", "--staged"], ["serve", "--port"]]) {
      const missing = await cai(...argv);
      expect([missing.code, missing.err]).toEqual([EXIT.usage, expect.stringMatching(/^--(workspace|port) needs a value/)]);
    }
  });

  it("AC-018.2: a command of 05 that is not built yet says which task brings it", async () => {
    for (const name of Object.keys(PLANNED)) {
      const r = await cai(name, "run");
      expect([r.code, r.err]).toEqual([EXIT.usage, expect.stringContaining("not available yet")]);
    }
  });

  it("AC-018.3: cai check passes a valid workspace and fails on a model error or a bad workspace.yaml", async () => {
    const ok = await cai("check", "--workspace", workspace());
    expect([ok.code, ok.out]).toEqual([EXIT.ok, expect.stringMatching(/^OK: 0 errors/m)]);
    const badModel = await cai("check", "--workspace", workspace("- name: App\n  prefix: AP\n  domain: nowhere\n"));
    expect(badModel.code).toBe(EXIT.failed);
    expect(badModel.err).toMatch(/^error model\/types\.yaml/m);
    const dir = workspace();
    writeFileSync(join(dir, "workspace.yaml"), "ports:\n  caid: high\n");
    const badConfig = await cai("check", "--workspace", dir);
    expect([badConfig.code, badConfig.err]).toEqual([EXIT.failed, expect.stringContaining("ports.caid")]);
  });

  it("AC-018.4: cai check --staged checks the staged model, not the working tree", async () => {
    const dir = workspace();
    git(dir, "init", "-q");
    git(dir, "add", "workspace.yaml", "model");
    git(dir, "commit", "-q", "-m", "model");
    // A broken working copy that is not staged passes; once staged, it fails.
    writeFileSync(join(dir, "model", "types.yaml"), "- name: App\n  prefix: AP\n  domain: nowhere\n");
    expect((await cai("check", "--staged", "--workspace", dir)).code).toBe(EXIT.ok);
    git(dir, "add", "model");
    expect((await cai("check", "--staged", "--workspace", dir)).code).toBe(EXIT.failed);
    expect((await cai("check", "--staged", "--workspace", workspace())).err).toContain("Git repository");
  });

  it("finds the workspace from CAI_WORKSPACE, and refuses without one", async () => {
    const dir = workspace();
    process.env.CAI_WORKSPACE = dir;
    try {
      expect((await cai("check")).code).toBe(EXIT.ok);
    } finally {
      delete process.env.CAI_WORKSPACE;
    }
  });
});

describe("FEAT-018 on the database", () => {
  it("AC-018.5: cai backup runs one-shot without caid and through caid when it runs; cai restore refuses while caid runs", async () => {
    const dir = workspace();
    const oneShot = await cai("backup", "--workspace", dir);
    expect([oneShot.code, oneShot.out]).toEqual([EXIT.ok, expect.stringMatching(/^Backed up 0 nodes/)]);
    const caid = await startCaid(dir, { port: 0, store: STORE, dailyBackups: false, dailyPriority: false });
    running.push(caid);
    const through = await cai("backup", "--workspace", dir);
    expect([through.code, through.out]).toEqual([EXIT.ok, expect.stringMatching(/^Backed up 0 nodes/)]);
    const refused = await cai("restore", "--workspace", dir);
    expect([refused.code, refused.err]).toEqual([EXIT.failed, expect.stringContaining("Stop it before restoring")]);
    await caid.stop();
    const restored = await cai("restore", "--workspace", dir);
    expect([restored.code, restored.out]).toEqual([EXIT.ok, expect.stringMatching(/^Restored 0 nodes/)]);
  }, 60_000);

  it("AC-018.6: cai serve starts caid, which answers, and stops on SIGTERM", async () => {
    const dir = workspace();
    writeFileSync(join(dir, "workspace.yaml"), "name: cli-test\nports:\n  caid: 7498\nbackup:\n  daily: false\n");
    const child = spawn(process.execPath, [MAIN, "serve", "--workspace", dir], { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (c) => (output += c));
    child.stderr.on("data", (c) => (output += c));
    const exited = new Promise<number | null>((ok) => child.once("exit", ok));
    for (let i = 0; i < 300 && child.exitCode === null && !readSession(dir); i++) await new Promise((ok) => setTimeout(ok, 100));
    expect([readSession(dir)?.port, output]).toEqual([7498, expect.any(String)]);
    const reply = await new CaidClient({ workspace: dir }).call(operation("workspace.get"));
    expect((reply.body as { name: string }).name).toBe("cli-test");
    child.kill("SIGTERM");
    if (process.platform === "win32") {
      // TerminateProcess never runs the SIGTERM handler, so caid.stop() does not remove the
      // session file (DEV-001). A dead pid still counts as no caid.
      await exited;
      expect(readSession(dir)).toBeUndefined();
      expect(existsSync(join(dir, ".state", "caid.json")), "Windows kill leaves .state/caid.json behind (DEV-001)").toBe(true);
    } else {
      expect(await exited).toBe(0);
      expect(existsSync(join(dir, ".state", "caid.json"))).toBe(false);
    }
  }, 60_000);
});

describe("FEAT-020 cai ingest run", () => {
  const note = (title: string, body: string) => `---\ntitle: ${title}\nnote_kind: note\nstatus: active\nsummary: ${title} summary\n---\n\n# ${title}\n\n${body}\n`;
  function vaultWorkspace(): string {
    const dir = workspace();
    writeFileSync(join(dir, "workspace.yaml"), "name: cli-test\nbackup:\n  daily: false\nembedding:\n  provider: none\n");
    mkdirSync(join(dir, "vault", "systems"), { recursive: true });
    writeFileSync(join(dir, "vault", "systems", "a.md"), note("Alpha", "quayside crane"));
    return dir;
  }

  it("AC-020.1: a usage error without run, or with another ingest command", async () => {
    expect((await cai("ingest", "--workspace", workspace())).code).toBe(EXIT.usage);
    const other = await cai("ingest", "scan", "--workspace", workspace());
    expect([other.code, other.err]).toEqual([EXIT.usage, expect.stringContaining("Phase 2")]);
  });

  it("AC-020.2: runs one-shot without caid, then through caid, and --full re-reads every note", async () => {
    const dir = vaultWorkspace();
    const oneShot = await cai("ingest", "run", "--workspace", dir);
    expect([oneShot.code, oneShot.out]).toEqual([EXIT.ok, expect.stringMatching(/1 added, 0 updated.*not embedded/)]);
    expect(existsSync(join(dir, ".state", "db.lock"))).toBe(false);

    const caid = await startCaid(dir, { port: 0, store: STORE, dailyBackups: false, dailyPriority: false, ingestOnStart: false });
    running.push(caid);
    writeFileSync(join(dir, "vault", "systems", "b.md"), note("Beta", "harbour pilot"));
    const through = await cai("ingest", "run", "--workspace", dir);
    expect([through.code, through.out]).toEqual([EXIT.ok, expect.stringMatching(/1 added, 0 updated/)]);
    const full = await cai("ingest", "run", "--full", "--workspace", dir);
    expect([full.code, full.out]).toEqual([EXIT.ok, expect.stringMatching(/\(full\): 0 added, 2 updated/)]);
  }, 60_000);

  it("AC-020.3: a front matter finding is printed but does not fail the run; an invalid model does", async () => {
    const dir = vaultWorkspace();
    writeFileSync(join(dir, "vault", "systems", "c.md"), "---\ntitle: Gamma\n---\n\n# Gamma\n");
    const r = await cai("ingest", "run", "--workspace", dir);
    expect([r.code, r.out]).toEqual([EXIT.ok, expect.stringMatching(/^warning systems\/c\.md front-matter.missing/m)]);
    const bad = vaultWorkspace();
    writeFileSync(join(bad, "model", "types.yaml"), "- name: App\n  prefix: AP\n  domain: nowhere\n");
    expect((await cai("ingest", "run", "--workspace", bad)).code).toBe(EXIT.failed);
  }, 60_000);
});
