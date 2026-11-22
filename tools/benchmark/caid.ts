// Benchmark runner for caid search (FEAT-014; D43, 07 · Phase 1 exit gate). Scores caid search on
// the synthetic benchmark's answer key the way the keyword baseline was scored: top 5 notes per
// question, a hit when one of them is a known answer note. Each company runs end to end through
// caid: ingest the vault, take a graph backup, delete `.state/`, restore, then search.
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { restoreBackup } from "../../engine/backup/index.ts";
import { type Caid, startCaid } from "../../engine/caid/index.ts";
import type { IngestReport } from "../../engine/ingest/index.ts";
import { parseNote } from "../../engine/ingest/index.ts";
import { loadModel } from "../../engine/model/load.ts";
import type { SearchResult } from "../../engine/search/index.ts";
import type { OpenOptions } from "../../engine/store/index.ts";
import { type Baseline, BENCHMARK_DIR, type CompanyResult, loadQuestionSet, loadVault, questionFiles, sha256, TOP_K } from "./keyword.ts";

/** Results asked of caid per question: enough nodes and passages for five distinct notes. */
export const SEARCH_LIMIT = 20;

export interface CaidCompanyResult extends CompanyResult {
  ingest: { notes: number; entities: number; chunks: number; edges: number; findings: number; embedded: boolean; ms: number };
  restored: { nodes: number; edges: number; chunks: number };
}

export interface CaidRun {
  question_version: string;
  method: { name: string; embedding: "off" | "local"; top_k: number; search_limit: number; steps: string; reading: string };
  companies: CaidCompanyResult[];
  overall: { hits: number; total: number };
  /** The keyword baseline on the same question version, and whether caid search reaches it (the exit gate). */
  baseline: { hits: number; total: number };
  gate_met: boolean;
}

/** Entity ID → vault path of the note that defines it (`entity_id` in its front matter). */
export function primaryNotes(vaultDir: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const doc of loadVault(vaultDir)) {
    const fm = parseNote(doc.path, doc.text).front_matter;
    if (typeof fm?.entity_id === "string" && !out.has(fm.entity_id)) out.set(fm.entity_id, doc.path);
  }
  return out;
}

/**
 * The top five notes of one search result. Nodes and passages are read as one list ordered by
 * rank (a passage before a node at equal rank); a passage stands for its note, a note node for
 * itself and an entity node for the note that defines it. Each note counts once.
 */
export function topNotes(result: SearchResult, primaryNote: (entityId: string) => string | undefined, k = TOP_K): string[] {
  const items = [
    ...result.chunks.map((c, i) => ({ rank: c.rank, order: 0, i, note: c.path })),
    ...result.nodes.map((n, i) => ({ rank: n.rank, order: 1, i, note: n.kind === "note" ? n.path : n.kind === "entity" ? primaryNote(n.id) : undefined })),
  ].sort((a, b) => b.rank - a.rank || a.order - b.order || a.i - b.i);
  const out: string[] = [];
  for (const it of items) {
    if (it.note === undefined || out.includes(it.note)) continue;
    out.push(it.note);
    if (out.length === k) break;
  }
  return out;
}

function call(caid: Caid, token: string, method: string, path: string, body?: unknown): Promise<unknown> {
  const text = body === undefined ? "" : JSON.stringify(body);
  return new Promise((ok, fail) => {
    const req = request(
      { host: "127.0.0.1", port: caid.port, method, path, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "content-length": Buffer.byteLength(text) } },
      (res) => {
        const parts: Buffer[] = [];
        res.on("data", (c: Buffer) => parts.push(c));
        res.on("end", () => {
          const parsed = JSON.parse(Buffer.concat(parts).toString("utf8")) as unknown;
          if ((res.statusCode ?? 500) >= 400) fail(new Error(`${method} ${path}: ${res.statusCode} ${JSON.stringify(parsed)}`));
          else ok(parsed);
        });
      },
    );
    req.on("error", fail);
    req.end(text);
  });
}

export interface CaidRunOptions {
  store?: OpenOptions;
  scratch?: string;
  /**
   * Embed through the local runtime the workspace names (`ports.embedding`), so search is hybrid.
   * Off by default: the recorded score (caid-search.json) is full-text search, and a runtime on the
   * machine must not change it (FEAT-019). A hybrid score is a separate record (caid-search-hybrid.json).
   */
  embed?: boolean;
}

async function withCaid<T>(ws: string, options: CaidRunOptions, fn: (caid: Caid, token: string) => Promise<T>): Promise<T> {
  const caid = await startCaid(ws, { port: 0, store: options.store, dailyBackups: false, ingestOnStart: false, ...(options.embed ? {} : { embedder: false as const }) });
  try {
    const token = (JSON.parse(readFileSync(caid.sessionFile, "utf8")) as { token: string }).token;
    return await fn(caid, token);
  } finally {
    await caid.stop();
  }
}

/** Run one company's question file through caid in a scratch copy of its fixture workspace. */
export async function runCaidCompany(root: string, file: string, options: CaidRunOptions = {}): Promise<CaidCompanyResult> {
  const set = loadQuestionSet(file);
  const scratch = mkdtempSync(join(options.scratch ?? tmpdir(), "cai-benchmark-"));
  const ws = join(scratch, set.company);
  try {
    // A copy outside this repository: the vault check falls back to its content-hash scan.
    cpSync(join(root, "tests/fixtures", set.company), ws, { recursive: true });

    // 1. Ingest and back up.
    const started = Date.now();
    const report = await withCaid(ws, options, async (caid, token) => {
      const r = ((await call(caid, token, "POST", "/ingest/run")) as { ingest: IngestReport }).ingest;
      await call(caid, token, "POST", "/graph/backup");
      return r;
    });
    const ms = Date.now() - started;

    // 2. Lose `.state/` and restore the graph from the backup (06 · Backup and recovery).
    rmSync(join(ws, ".state"), { recursive: true, force: true });
    const { manifest } = await restoreBackup(ws, loadModel(ws), undefined, options.store);

    // 3. Ask every question of the restored graph.
    const primary = primaryNotes(join(ws, "vault"));
    const by_category: Record<string, { hits: number; total: number }> = {};
    const per_question = await withCaid(ws, options, async (caid, token) => {
      const out: { id: string; hit: boolean; top: string[] }[] = [];
      for (const q of set.questions) {
        const result = (await call(caid, token, "POST", "/search", { text: q.question, limit: SEARCH_LIMIT })) as SearchResult;
        const top = topNotes(result, (id) => primary.get(id));
        const hit = q.answers.some((a) => top.includes(a));
        const c = (by_category[q.category] ??= { hits: 0, total: 0 });
        c.total++;
        if (hit) c.hits++;
        out.push({ id: q.id, hit, top });
      }
      return out;
    });

    return {
      company: set.company,
      questions_sha256: sha256(file),
      hits: per_question.filter((q) => q.hit).length,
      total: per_question.length,
      by_category,
      per_question,
      ingest: {
        notes: report.added.length,
        entities: report.entities_created.length,
        chunks: report.chunks,
        edges: report.edges_added,
        findings: report.findings.length,
        embedded: report.embedded,
        ms,
      },
      restored: { nodes: manifest.nodes, edges: manifest.edges, chunks: manifest.chunks },
    };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function readKeywordBaseline(root: string, version: string): Baseline {
  return JSON.parse(readFileSync(join(root, BENCHMARK_DIR, version, "keyword-baseline.json"), "utf8")) as Baseline;
}

/** Run every company of a question version and compare with its keyword baseline (FEAT-014). */
export async function runCaidBenchmark(root: string, version: string, options: CaidRunOptions = {}): Promise<CaidRun> {
  const baseline = readKeywordBaseline(root, version);
  const companies: CaidCompanyResult[] = [];
  const files = questionFiles(root, version);
  for (const f of files) {
    const recorded = baseline.companies.find((c) => c.company === loadQuestionSet(f).company);
    if (!recorded || recorded.questions_sha256 !== sha256(f)) {
      throw new Error(`${f} differs from the file the keyword baseline recorded; question set ${version} is frozen.`);
    }
  }
  for (const f of files) companies.push(await runCaidCompany(root, f, options));
  const overall = { hits: companies.reduce((s, c) => s + c.hits, 0), total: companies.reduce((s, c) => s + c.total, 0) };
  return {
    question_version: version,
    method: {
      name: "caid search",
      embedding: options.embed ? "local" : "off",
      top_k: TOP_K,
      search_limit: SEARCH_LIMIT,
      steps: "copy the fixture workspace, POST /ingest/run, POST /graph/backup, stop caid, delete .state/, restore the backup, start caid, POST /search per question",
      reading: "nodes and passages ordered by rank (a passage first at equal rank); a passage counts as its note, an entity as the note that defines it; the first 5 distinct notes",
    },
    companies,
    overall,
    baseline: baseline.overall,
    gate_met: overall.hits >= baseline.overall.hits,
  };
}
