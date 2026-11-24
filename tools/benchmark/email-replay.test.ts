import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { INPUT_NAME, SCORE_NAME, runEmailReplay } from "./email-replay.ts";
import type { ReplayItem, ScoreFile } from "./email-replay.ts";

const script = fileURLToPath(new URL("./email-replay.ts", import.meta.url));
const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
const fixtureFile = fileURLToPath(new URL("../../tests/fixtures/email-replay/email-replay.json", import.meta.url));
const TOKEN = /^FICTION_[A-Z0-9_]+$/;
const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "email-replay-"));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function item(overrides: Partial<ReplayItem> = {}): ReplayItem {
  return {
    id: "kestrel-hold",
    email: "FICTION_EMAIL_KESTREL_DELAY",
    userResponse: "FICTION_USER_HOLD_SAILING",
    draft: "FICTION_HOLD_SAILING",
    citedNodeIds: ["node-kestrel-sailing"],
    expectedNodeIds: ["node-kestrel-sailing"],
    conclusionToken: "FICTION_HOLD_SAILING",
    ...overrides,
  };
}

function writeInput(dir: string, items: unknown): void {
  writeFileSync(join(dir, INPUT_NAME), `${JSON.stringify(items)}\n`);
}

function readScore(dir: string): ScoreFile {
  return JSON.parse(readFileSync(join(dir, SCORE_NAME), "utf8")) as ScoreFile;
}

function scoreDir(items: unknown): { dir: string; report: ScoreFile } {
  const dir = tempDir();
  writeInput(dir, items);
  const result = runEmailReplay(dir);
  expect(result.ok, result.message).toBe(true);
  expect(result.scorePath).toBe(join(dir, SCORE_NAME));
  return { dir, report: readScore(dir) };
}

function runCli(cwd: string, args: string[], envPatch: Record<string, string | undefined>) {
  const env = { ...process.env };
  for (const [key, value] of Object.entries(envPatch)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return spawnSync(process.execPath, [script, ...args], { cwd, env, encoding: "utf8" });
}

describe("email replay harness (FEAT-032)", () => {
  it("prints a short message and writes no file when no directory is set", () => {
    // covers: AC-032.1
    const dir = tempDir();
    const result = runCli(dir, [], { CAI_EMAIL_REPLAY_DIR: undefined });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("CAI_EMAIL_REPLAY_DIR");
    expect(existsSync(join(dir, SCORE_NAME))).toBe(false);
    expect(existsSync(join(repoRoot, SCORE_NAME))).toBe(false);
    expect(existsSync(join(repoRoot, "tests/fixtures/email-replay", SCORE_NAME))).toBe(false);
  });

  it("scores correct when the draft cites an expected node and contains the conclusion token", () => {
    // covers: AC-032.2
    const same = item();
    const otherText = item({
      email: "FICTION_OTHER_EMAIL",
      userResponse: "FICTION_OTHER_USER",
      draft: "prefix FICTION_HOLD_SAILING suffix",
    });
    const { report } = scoreDir([same, otherText]);
    expect(report.items).toEqual([
      { id: "kestrel-hold", score: "correct" },
      { id: "kestrel-hold", score: "correct" },
    ]);
    expect(JSON.stringify(report)).not.toContain("FICTION_EMAIL");
    expect(JSON.stringify(report)).not.toContain("FICTION_USER");
  });

  it("scores partly correct when a cited node has no conclusion token", () => {
    // covers: AC-032.3
    const { report } = scoreDir([
      item({ id: "expected-miss", draft: "FICTION_DRAFT_MISSES_TOKEN" }),
      item({
        id: "unexpected-miss",
        draft: "FICTION_DRAFT_MISSES_TOKEN",
        citedNodeIds: ["node-pellucid-sample"],
        expectedNodeIds: ["node-kestrel-sailing"],
      }),
      item({ id: "empty-token", conclusionToken: "" }),
      item({ id: "wrong-case", draft: "fiction_hold_sailing" }),
    ]);
    expect(report.items.map((row) => row.score)).toEqual([
      "partly correct",
      "partly correct",
      "partly correct",
      "partly correct",
    ]);
  });

  it("scores wrong when the draft cites no node", () => {
    // covers: AC-032.4
    const { report } = scoreDir([
      item({ id: "no-cite", citedNodeIds: [], draft: "FICTION_HOLD_SAILING" }),
      item({ id: "blank-cite", citedNodeIds: [""], draft: "FICTION_NO_MATCH" }),
    ]);
    expect(report.items.map((row) => row.score)).toEqual(["wrong", "wrong"]);
  });

  it("scores wrong when the conclusion is present and no expected node id is cited", () => {
    // covers: AC-032.5
    const { report } = scoreDir([
      item({ id: "other-node", citedNodeIds: ["node-pellucid-sample"], draft: "FICTION_HOLD_SAILING" }),
      item({ id: "other-case", citedNodeIds: ["Node-Kestrel-Sailing"], draft: "FICTION_HOLD_SAILING" }),
    ]);
    expect(report.items.map((row) => row.score)).toEqual(["wrong", "wrong"]);
  });

  it("writes the score file only in the directory it was given", () => {
    // covers: AC-032.6
    const target = tempDir();
    const other = tempDir();
    const ignored = tempDir();
    writeInput(target, [item()]);
    writeInput(ignored, [item({ id: "should-not-score", draft: "FICTION_NO_MATCH", citedNodeIds: [] })]);
    const cli = runCli(other, [target], { CAI_EMAIL_REPLAY_DIR: ignored });
    expect(cli.status).toBe(0);
    expect(existsSync(join(target, SCORE_NAME))).toBe(true);
    expect(existsSync(join(other, SCORE_NAME))).toBe(false);
    expect(existsSync(join(ignored, SCORE_NAME))).toBe(false);
    expect(existsSync(join(repoRoot, SCORE_NAME))).toBe(false);
    const report = readScore(target);
    expect(report).toEqual({
      items: [{ id: "kestrel-hold", score: "correct" }],
      counts: { correct: 1, "partly correct": 0, wrong: 0 },
    });
    const check = spawnSync("git", ["check-ignore", "-q", "--", join("private", SCORE_NAME)], {
      cwd: repoRoot,
      encoding: "utf8",
    });
    expect(check.status).toBe(0);
  });

  it("writes no score file when the input is missing or invalid", () => {
    // covers: AC-032.7
    const missing = tempDir();
    const stale = join(missing, SCORE_NAME);
    writeFileSync(stale, "keep\n");
    const missingResult = runEmailReplay(missing);
    expect(missingResult.ok).toBe(false);
    expect(readFileSync(stale, "utf8")).toBe("keep\n");

    const invalid = tempDir();
    writeInput(invalid, { id: "not-an-array" });
    const invalidResult = runEmailReplay(invalid);
    expect(invalidResult.ok).toBe(false);
    expect(invalidResult.message).toBe("Replay file must be a JSON array.");
    expect(existsSync(join(invalid, SCORE_NAME))).toBe(false);

    const broken = tempDir();
    writeFileSync(join(broken, INPUT_NAME), "{");
    expect(runEmailReplay(broken).message).toBe("Replay file is not JSON.");
    expect(existsSync(join(broken, SCORE_NAME))).toBe(false);
  });

  it("writes three zero counts for an empty replay", () => {
    const { report } = scoreDir([]);
    expect(report).toEqual({
      items: [],
      counts: { correct: 0, "partly correct": 0, wrong: 0 },
    });
  });

  it("scores the fictional fixture from a temp directory", () => {
    // covers: AC-032.2
    // covers: AC-032.3
    // covers: AC-032.4
    const text = readFileSync(fixtureFile, "utf8");
    expect(text).not.toContain("@");
    const items = JSON.parse(text) as ReplayItem[];
    for (const row of items) {
      expect(row.email).toMatch(TOKEN);
      expect(row.userResponse).toMatch(TOKEN);
      expect(row.draft).toMatch(TOKEN);
      expect(row.conclusionToken).toMatch(TOKEN);
    }
    const dir = tempDir();
    copyFileSync(fixtureFile, join(dir, INPUT_NAME));
    const cli = runCli(dir, [], { CAI_EMAIL_REPLAY_DIR: dir });
    expect(cli.status).toBe(0);
    expect(readScore(dir)).toEqual({
      items: [
        { id: "kestrel-hold", score: "correct" },
        { id: "pellucid-part", score: "partly correct" },
        { id: "marrowfield-miss", score: "wrong" },
      ],
      counts: { correct: 1, "partly correct": 1, wrong: 1 },
    });
    expect(existsSync(join(repoRoot, "tests/fixtures/email-replay", SCORE_NAME))).toBe(false);
  });
});
