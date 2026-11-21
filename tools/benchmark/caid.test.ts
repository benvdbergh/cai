import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { SearchResult } from "../../engine/search/index.ts";
import { runCaidBenchmark, topNotes } from "./caid.ts";
import { BENCHMARK_DIR } from "./keyword.ts";

const root = process.cwd();
const STORE = { bufferPoolBytes: 512 * 1024 * 1024 };

const node = (id: string, rank: number, kind: "note" | "entity", path?: string) => ({ id, rank, kind, ...(path ? { path } : {}) });
const chunk = (id: string, rank: number, path: string) => ({ id, rank, path });

describe("FEAT-014 reading a search result", () => {
  it("AC-014.2: nodes and passages by rank, a passage first at equal rank, each note once", () => {
    const result = {
      nodes: [node("E-1", 0.5, "entity"), node("N-2", 0.3, "note", "b.md"), node("N-9", 0.1, "note", "z.md")],
      chunks: [chunk("N-1#1", 0.5, "a.md"), chunk("N-3#1", 0.4, "c.md"), chunk("N-1#2", 0.2, "a.md"), chunk("N-4#1", 0.2, "d.md"), chunk("N-5#1", 0.15, "e.md")],
    } as unknown as SearchResult;
    const primary = (id: string) => (id === "E-1" ? "a.md" : undefined);
    expect(topNotes(result, primary)).toEqual(["a.md", "c.md", "b.md", "d.md", "e.md"]);
  });
});

describe("FEAT-014 benchmark runner", () => {
  it("AC-014.1: caid search after a backup restore reaches the keyword baseline on question set v1 (Phase 1 exit gate)", async () => {
    const run = await runCaidBenchmark(root, "v1", { store: STORE });
    for (const c of run.companies) {
      expect(c.total).toBe(30);
      expect(c.restored.nodes).toBeGreaterThan(c.ingest.notes);
      expect(c.restored.chunks).toBe(c.ingest.chunks);
    }
    expect(run.baseline).toEqual({ hits: 80, total: 90 });
    expect(run.overall.hits).toBeGreaterThanOrEqual(run.baseline.hits);
    expect(run.gate_met).toBe(true);
  }, 600_000);

  it("AC-014.3: a question file that changed since its baseline stops the run", async () => {
    const copy = mkdtempSync(join(tmpdir(), "cai-bench-root-"));
    try {
      cpSync(join(root, "tests/fixtures"), join(copy, "tests/fixtures"), { recursive: true });
      const file = join(copy, BENCHMARK_DIR, "v1", "pellucid-labs.yaml");
      writeFileSync(file, `# edited\n${readFileSync(file, "utf8")}`);
      for (const other of ["kestrel-bay-ferries.yaml", "marrowfield-water.yaml"]) rmSync(join(copy, BENCHMARK_DIR, "v1", other));
      await expect(runCaidBenchmark(copy, "v1", { store: STORE })).rejects.toThrow(/frozen/);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  }, 30_000);
});
