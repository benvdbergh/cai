// FEAT-028 session recorder. Temp workspaces only. The log must not hold note text.
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { EXIT, run, type Io } from "../../cli/session-record.ts";
import { listSessionTouches, sessionLogPath } from "./index.ts";

const SENTINEL = "NOTE_BODY_7f3a_DO_NOT_STORE";
const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-session-"));
  temps.push(dir);
  return dir;
}

/** A temp folder that holds workspace.yaml, so the CLI accepts it as a workspace. */
function workspaceDir(): string {
  const dir = tempDir();
  writeFileSync(join(dir, "workspace.yaml"), "name: session-test\n");
  return dir;
}

function capture(): { io: Io; out: () => string; err: () => string } {
  const out: string[] = [];
  const err: string[] = [];
  return { io: { out: (l) => out.push(l), err: (l) => err.push(l) }, out: () => out.join("\n"), err: () => err.join("\n") };
}

async function record(dir: string, ...args: string[]): Promise<{ code: number; out: string; err: string }> {
  const cap = capture();
  const code = await run(["session", "record", "--workspace", dir, ...args], cap.io);
  return { code, out: cap.out(), err: cap.err() };
}

function events(dir: string): Array<Record<string, unknown>> {
  return readFileSync(sessionLogPath(dir), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

async function withWorkspaceEnv(value: string | undefined, body: () => Promise<void>): Promise<void> {
  const previous = process.env.CAI_WORKSPACE;
  if (value === undefined) delete process.env.CAI_WORKSPACE;
  else process.env.CAI_WORKSPACE = value;
  try {
    await body();
  } finally {
    if (previous === undefined) delete process.env.CAI_WORKSPACE;
    else process.env.CAI_WORKSPACE = previous;
  }
}

describe("FEAT-028 session recorder", () => {
  it("AC-028.1: a recorded path line stores the path and omits the note text", async () => {
    // covers: AC-028.1
    const dir = workspaceDir();
    const note = join(dir, "vault", "a.md");
    mkdirSync(join(dir, "vault"), { recursive: true });
    writeFileSync(note, `# Meeting\n\n${SENTINEL}\n`);
    const stored = await record(dir, "--path", note);
    expect(stored.code).toBe(EXIT.ok);
    expect(stored.out).toBe("Recorded 1 path and 0 graph calls to .state/sessions/touches.jsonl.");
    const raw = readFileSync(sessionLogPath(dir), "utf8");
    expect(raw).not.toContain(SENTINEL);
    expect(raw).not.toContain(dir);
    expect(events(dir)).toEqual([expect.objectContaining({ paths: ["vault/a.md"], graph_calls: [] })]);
    const missing = await record(dir, "--path", "vault/missing.md");
    expect(missing.code).toBe(EXIT.ok);
    expect(events(dir)[1]).toMatchObject({ paths: ["vault/missing.md"], graph_calls: [] });
    expect(readFileSync(sessionLogPath(dir), "utf8")).not.toContain(SENTINEL);
  });

  it("AC-028.2: one event stores paths and the graph call name only", async () => {
    // covers: AC-028.2
    const dir = workspaceDir();
    const stored = await record(dir, "--path", "vault/a.md", "vault/foo/../b.md", "--graph-call", "search_context", "--graph-call", "search_context");
    expect(stored.code).toBe(EXIT.ok);
    expect(stored.out).toBe("Recorded 2 paths and 1 graph call to .state/sessions/touches.jsonl.");
    const [event] = events(dir);
    expect(Object.keys(event ?? {}).sort()).toEqual(["at", "graph_calls", "paths"]);
    expect(event).toMatchObject({ paths: ["vault/a.md", "vault/b.md"], graph_calls: ["search_context"] });
    expect(String(event?.at)).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(readFileSync(sessionLogPath(dir), "utf8").trim().split("\n")).toHaveLength(1);
  });

  it("AC-028.3: listSessionTouches returns each path once, newest event first", async () => {
    // covers: AC-028.3
    const dir = workspaceDir();
    expect((await record(dir, "--path", "vault/a.md", "--path", "vault/b.md")).code).toBe(EXIT.ok);
    expect(listSessionTouches(dir)).toEqual(["vault/a.md", "vault/b.md"]);
    expect((await record(dir, "--path", "vault/c.md")).code).toBe(EXIT.ok);
    expect(listSessionTouches(dir)).toEqual(["vault/c.md", "vault/a.md", "vault/b.md"]);
    expect((await record(dir, "--path", "vault/a.md")).code).toBe(EXIT.ok);
    expect((await record(dir, "--graph-call", "remember")).code).toBe(EXIT.ok);
    expect(listSessionTouches(dir)).toEqual(["vault/a.md", "vault/c.md", "vault/b.md"]);
    const calls = events(dir).at(-1);
    expect(calls).toMatchObject({ paths: [], graph_calls: ["remember"] });
    appendFileSync(sessionLogPath(dir), "not-json\n", "utf8");
    appendFileSync(sessionLogPath(dir), `${JSON.stringify({ at: "t", paths: ["n".repeat(2000), "vault/d.md"], graph_calls: [SENTINEL] })}\n`, "utf8");
    expect(listSessionTouches(dir)).toEqual(["vault/d.md", "vault/a.md", "vault/c.md", "vault/b.md"]);
    expect(listSessionTouches(dir).join("\n")).not.toContain(SENTINEL);
  });

  it("AC-028.4: a prompt, a secret, a bad path, or a bad graph call writes no line", async () => {
    // covers: AC-028.4
    const dir = workspaceDir();
    const cases: string[][] = [
      ["--prompt", SENTINEL],
      [`--secret=${SENTINEL}`],
      ["--path", `line\n${SENTINEL}`],
      ["--path", `vault/${"a".repeat(1020)}`],
      ["--path", join(tmpdir(), "outside.md")],
      ["--path", "../outside.md"],
      ["--graph-call", `search ${SENTINEL}`],
      ["--path"],
      ["--graph-call"],
    ];
    for (const args of cases) {
      const cap = capture();
      const code = await run(["session", "record", "--workspace", dir, ...args], cap.io);
      expect(code).toBe(EXIT.usage);
      expect(cap.err()).not.toContain(SENTINEL);
    }
    const blob = `${SENTINEL}${"x".repeat(80)}`;
    const cap = capture();
    expect(await run(["session", "record", "--workspace", dir, `--${blob}`], cap.io)).toBe(EXIT.usage);
    expect(cap.err()).not.toContain(SENTINEL);
    expect(await run(["session"], cap.io)).toBe(EXIT.usage);
    expect(await run(["session", "record", "--workspace", dir], cap.io)).toBe(EXIT.usage);
    expect(existsSync(sessionLogPath(dir))).toBe(false);
  });

  it("AC-028.5: listSessionTouches returns an empty list when the log is missing", () => {
    // covers: AC-028.5
    expect(listSessionTouches(tempDir())).toEqual([]);
  });

  it("AC-028.6: no workspace exits 2 and writes no log", async () => {
    // covers: AC-028.6
    const dir = tempDir();
    await withWorkspaceEnv(undefined, async () => {
      const cap = capture();
      const code = await run(["session", "record", "--path", "vault/a.md"], cap.io, dir);
      expect(code).toBe(EXIT.usage);
      expect(cap.err()).toContain("No workspace");
      expect(existsSync(sessionLogPath(dir))).toBe(false);
      const missing = join(dir, "missing-workspace");
      const named = capture();
      expect(await run(["session", "record", "--workspace", missing, "--path", "vault/a.md"], named.io)).toBe(EXIT.usage);
      expect(existsSync(sessionLogPath(missing))).toBe(false);
    });
  });

  it("AC-028.7: CAI_WORKSPACE or a parent workspace.yaml receives the log", async () => {
    // covers: AC-028.7
    const dir = workspaceDir();
    await withWorkspaceEnv(dir, async () => {
      const cap = capture();
      expect(await run(["session", "record", "--path", "vault/from-env.md"], cap.io, tmpdir())).toBe(EXIT.ok);
      expect(events(dir)[0]).toMatchObject({ paths: ["vault/from-env.md"] });
    });
    const nested = tempDir();
    writeFileSync(join(nested, "workspace.yaml"), "name: session-test\n");
    const cwd = join(nested, "vault");
    mkdirSync(cwd);
    await withWorkspaceEnv(undefined, async () => {
      const cap = capture();
      expect(await run(["session", "record", "--path", "vault/from-parent.md"], cap.io, cwd)).toBe(EXIT.ok);
    });
    expect(events(nested)[0]).toMatchObject({ paths: ["vault/from-parent.md"] });
    expect(existsSync(sessionLogPath(cwd))).toBe(false);
  });
});
