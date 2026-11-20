// Keyword baseline for the synthetic benchmark (D43): BM25 over each fixture vault, top 5.
// The same answer key is scored against caid search in Phase 1.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { stemmer } from "stemmer";
import { parse as parseYaml } from "yaml";

export const BENCHMARK_DIR = "tests/fixtures/benchmark";
export const TOP_K = 5;
export const K1 = 1.2;
export const B = 0.75;

export const CATEGORIES = ["lookup", "relation", "cross-domain", "target-state", "recent"] as const;
export type Category = (typeof CATEGORIES)[number];
/** Questions per category per company (07 · Phase 0 task checklist). */
export const MIX: Record<Category, number> = { lookup: 10, relation: 8, "cross-domain": 6, "target-state": 3, recent: 3 };

export interface Question {
  id: string;
  category: Category;
  written_by: "vault-generator" | "other-model" | "hand";
  question: string;
  answers: string[];
}

export interface QuestionSet {
  company: string;
  version: number;
  questions: Question[];
}

// A short English stop list; everything else is kept and Porter-stemmed.
const STOP = new Set(
  "a an and are as at be but by can did do does for from had has have how i if in into is it its of on or our so that the their them then there these they this to up us was we were what when where which who why will with would you".split(
    " ",
  ),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0 && !STOP.has(t))
    .map((t) => stemmer(t));
}

export interface Doc {
  path: string;
  text: string;
}

export class Bm25Index {
  private readonly docs: { path: string; tf: Map<string, number>; length: number }[];
  private readonly df = new Map<string, number>();
  private readonly avgLength: number;

  constructor(docs: Doc[]) {
    this.docs = docs.map(({ path, text }) => {
      const tf = new Map<string, number>();
      const tokens = tokenize(text);
      for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
      return { path, tf, length: tokens.length };
    });
    this.avgLength = this.docs.reduce((s, d) => s + d.length, 0) / Math.max(this.docs.length, 1);
  }

  /** Paths of the top k documents; ties are broken by path so results are repeatable. */
  search(query: string, k = TOP_K): { path: string; score: number }[] {
    const n = this.docs.length;
    const terms = [...new Set(tokenize(query))];
    return this.docs
      .map((d) => {
        let score = 0;
        for (const t of terms) {
          const f = d.tf.get(t);
          if (!f) continue;
          const df = this.df.get(t)!;
          const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
          score += (idf * f * (K1 + 1)) / (f + K1 * (1 - B + (B * d.length) / this.avgLength));
        }
        return { path: d.path, score };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
      .slice(0, k)
      .map((r) => ({ path: r.path, score: Math.round(r.score * 1e4) / 1e4 }));
  }
}

/** Every Markdown file in a vault, with vault-relative forward-slash paths. */
export function loadVault(vaultDir: string): Doc[] {
  const docs: Doc[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else if (entry.name.endsWith(".md")) {
        docs.push({ path: relative(vaultDir, abs).split(sep).join("/"), text: readFileSync(abs, "utf8") });
      }
    }
  };
  walk(vaultDir);
  return docs.sort((a, b) => a.path.localeCompare(b.path));
}

export function questionFiles(root: string, version: string): string[] {
  const dir = join(root, BENCHMARK_DIR, version);
  return readdirSync(dir)
    .filter((f) => f.endsWith(".yaml"))
    .sort()
    .map((f) => join(dir, f));
}

export function loadQuestionSet(file: string): QuestionSet {
  return parseYaml(readFileSync(file, "utf8")) as QuestionSet;
}

export function sha256(file: string): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

export interface CompanyResult {
  company: string;
  questions_sha256: string;
  hits: number;
  total: number;
  by_category: Record<string, { hits: number; total: number }>;
  per_question: { id: string; hit: boolean; top: string[] }[];
}

export interface Baseline {
  question_version: string;
  method: { name: string; k1: number; b: number; top_k: number; tokenizer: string; corpus: string };
  companies: CompanyResult[];
  overall: { hits: number; total: number };
}

export function runCompany(root: string, file: string): CompanyResult {
  const set = loadQuestionSet(file);
  const index = new Bm25Index(loadVault(join(root, "tests/fixtures", set.company, "vault")));
  const by_category: Record<string, { hits: number; total: number }> = {};
  const per_question = set.questions.map((q) => {
    const top = index.search(q.question).map((r) => r.path);
    const hit = q.answers.some((a) => top.includes(a));
    const c = (by_category[q.category] ??= { hits: 0, total: 0 });
    c.total++;
    if (hit) c.hits++;
    return { id: q.id, hit, top };
  });
  return {
    company: set.company,
    questions_sha256: sha256(file),
    hits: per_question.filter((q) => q.hit).length,
    total: per_question.length,
    by_category,
    per_question,
  };
}

export function runBaseline(root: string, version: string): Baseline {
  const companies = questionFiles(root, version).map((f) => runCompany(root, f));
  return {
    question_version: version,
    method: {
      name: "BM25",
      k1: K1,
      b: B,
      top_k: TOP_K,
      tokenizer: "lowercase, split on non-letters and non-digits, short English stop list, Porter stemmer",
      corpus: "every .md file in the company's vault, full text including front matter",
    },
    companies,
    overall: {
      hits: companies.reduce((s, c) => s + c.hits, 0),
      total: companies.reduce((s, c) => s + c.total, 0),
    },
  };
}
