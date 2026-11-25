// Scores a prepared email replay. It does not call an agent and it does not read a vault.
// Usage: node tools/benchmark/email-replay.ts [directory]
// Directory: the first argument, or CAI_EMAIL_REPLAY_DIR. With neither, the process writes nothing.
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const INPUT_NAME = "email-replay.json";
export const SCORE_NAME = "email-replay-score.json";

const SCORES = ["correct", "partly correct", "wrong"] as const;
export type ReplayScore = (typeof SCORES)[number];

export interface ReplayItem {
  id: string;
  email: string;
  userResponse: string;
  draft: string;
  citedNodeIds: string[];
  expectedNodeIds: string[];
  conclusionToken: string;
}

export interface ScoreRow {
  id: string;
  score: ReplayScore;
}

export interface ScoreFile {
  items: ScoreRow[];
  counts: Record<ReplayScore, number>;
}

export interface RunResult {
  ok: boolean;
  message?: string;
  scorePath?: string;
}

/** FEAT-032 score rule. `email` and `userResponse` do not affect the score. */
export function scoreItem(item: ReplayItem): ReplayScore {
  const expected = new Set(item.expectedNodeIds.filter((id) => id.length > 0));
  const cited = item.citedNodeIds.filter((id) => id.length > 0);
  const citesExpected = cited.some((id) => expected.has(id));
  const hasConclusion = item.conclusionToken.length > 0 && item.draft.includes(item.conclusionToken);
  if (citesExpected && hasConclusion) return "correct";
  if (cited.length > 0 && !hasConclusion) return "partly correct";
  return "wrong";
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function parseReplayItems(text: string): ReplayItem[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Replay file is not JSON.");
  }
  if (!Array.isArray(parsed)) throw new Error("Replay file must be a JSON array.");
  return parsed.map((entry, index) => parseItem(entry, index));
}

function parseItem(entry: unknown, index: number): ReplayItem {
  if (entry === null || typeof entry !== "object") {
    throw new Error(`Replay file has an invalid item: ${index}.`);
  }
  const item = entry as Record<string, unknown>;
  const id = typeof item.id === "string" ? item.id : "";
  if (
    id.length === 0 ||
    typeof item.email !== "string" ||
    typeof item.userResponse !== "string" ||
    typeof item.draft !== "string" ||
    !isStringArray(item.citedNodeIds) ||
    !isStringArray(item.expectedNodeIds) ||
    typeof item.conclusionToken !== "string"
  ) {
    throw new Error(`Replay file has an invalid item: ${id.length > 0 ? id : index}.`);
  }
  return {
    id,
    email: item.email,
    userResponse: item.userResponse,
    draft: item.draft,
    citedNodeIds: item.citedNodeIds,
    expectedNodeIds: item.expectedNodeIds,
    conclusionToken: item.conclusionToken,
  };
}

function scoreReplay(items: readonly ReplayItem[]): ScoreFile {
  const scored = items.map((item) => ({ id: item.id, score: scoreItem(item) }));
  const counts: Record<ReplayScore, number> = { correct: 0, "partly correct": 0, wrong: 0 };
  for (const row of scored) counts[row.score] += 1;
  return { items: scored, counts };
}

/** Score `email-replay.json` in `dir` and write `email-replay-score.json` there. */
export function runEmailReplay(dir: string | undefined): RunResult {
  if (dir === undefined || dir.length === 0) {
    return { ok: false, message: "Set CAI_EMAIL_REPLAY_DIR or pass the replay directory." };
  }
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    return { ok: false, message: `Replay directory not found: ${dir}` };
  }
  const inputPath = resolve(dir, INPUT_NAME);
  if (!existsSync(inputPath)) {
    return { ok: false, message: `Replay file not found: ${inputPath}` };
  }
  let items: ReplayItem[];
  try {
    items = parseReplayItems(readFileSync(inputPath, "utf8"));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Replay file is invalid.";
    return { ok: false, message };
  }
  const scorePath = resolve(dir, SCORE_NAME);
  writeFileSync(scorePath, `${JSON.stringify(scoreReplay(items), null, 2)}\n`);
  return { ok: true, scorePath };
}

function directoryFromArgs(argv: readonly string[], envDir: string | undefined): string | undefined {
  const path = argv[0];
  if (path !== undefined && path.length > 0 && !path.startsWith("-")) return path;
  if (envDir !== undefined && envDir.length > 0) return envDir;
  return undefined;
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  const left = resolve(fileURLToPath(import.meta.url));
  const right = resolve(entry);
  return left === right || left.toLowerCase() === right.toLowerCase();
}

if (isDirectRun()) {
  const result = runEmailReplay(directoryFromArgs(process.argv.slice(2), process.env.CAI_EMAIL_REPLAY_DIR));
  if (!result.ok) {
    console.error(result.message);
    process.exitCode = 1;
  } else if (result.scorePath !== undefined) {
    console.log(result.scorePath);
  }
}
