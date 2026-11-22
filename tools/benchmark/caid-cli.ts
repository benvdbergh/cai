// Usage: node tools/benchmark/caid-cli.ts [--version v1] [--embed] [--write]
// Scores caid search on the synthetic benchmark after a backup restore (FEAT-014) and compares it
// with the keyword baseline of the same question version. Exits 1 when it falls short (the
// Phase 1 exit gate). --write records tests/fixtures/benchmark/<version>/caid-search.json.
// --embed makes search hybrid through the local embedding runtime on ports.embedding (it must be
// running with the model) and records caid-search-hybrid.json instead; the exit gate stays the
// full-text score.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { runCaidBenchmark } from "./caid.ts";
import { BENCHMARK_DIR } from "./keyword.ts";

const argv = process.argv.slice(2);
const vIndex = argv.indexOf("--version");
const version = vIndex >= 0 ? argv[vIndex + 1]! : "v1";
const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();

const embed = argv.includes("--embed");
const run = await runCaidBenchmark(root, version, { embed });
if (embed && run.companies.some((c) => !c.ingest.embedded)) {
  console.error("The embedding runtime did not answer, so this run is full-text only. Start it and pull the model first.");
  process.exit(2);
}
for (const c of run.companies) {
  const cats = Object.entries(c.by_category)
    .map(([k, v]) => `${k} ${v.hits}/${v.total}`)
    .join(", ");
  console.log(`${c.company}: ${c.hits}/${c.total} (${cats}); ingested ${c.ingest.notes} notes, ${c.ingest.entities} entities, ${c.ingest.chunks} chunks in ${c.ingest.ms} ms`);
}
console.log(`overall: ${run.overall.hits}/${run.overall.total} top-${run.method.top_k} hits after a backup restore, question set ${version}`);
console.log(`keyword baseline: ${run.baseline.hits}/${run.baseline.total}; exit gate ${run.gate_met ? "met" : "NOT met"}`);

if (argv.includes("--write")) {
  const out = join(root, BENCHMARK_DIR, version, embed ? "caid-search-hybrid.json" : "caid-search.json");
  // Timings differ per machine; the recorded file keeps the scores only.
  const recorded = { ...run, companies: run.companies.map(({ ingest: { ms: _ms, ...ingest }, ...c }) => ({ ...c, ingest })) };
  writeFileSync(out, `${JSON.stringify(recorded, null, 2)}\n`);
  console.log(`recorded ${out}`);
}
if (!run.gate_met) process.exitCode = 1;
