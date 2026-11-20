// Usage: node tools/benchmark/cli.ts [--version v1] [--write]
// Prints the keyword baseline; --write records it as tests/fixtures/benchmark/<version>/keyword-baseline.json.
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BENCHMARK_DIR, runBaseline } from "./keyword.ts";

const argv = process.argv.slice(2);
const vIndex = argv.indexOf("--version");
const version = vIndex >= 0 ? argv[vIndex + 1]! : "v1";
const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const out = join(root, BENCHMARK_DIR, version, "keyword-baseline.json");

const baseline = runBaseline(root, version);
for (const c of baseline.companies) {
  const cats = Object.entries(c.by_category)
    .map(([k, v]) => `${k} ${v.hits}/${v.total}`)
    .join(", ");
  console.log(`${c.company}: ${c.hits}/${c.total} (${cats})`);
}
console.log(`overall: ${baseline.overall.hits}/${baseline.overall.total} top-${baseline.method.top_k} hits, question set ${version}`);

if (argv.includes("--write")) {
  if (existsSync(out) && !argv.includes("--force")) {
    console.error(`${out} exists: question set ${version} is frozen. Make a new version instead (or pass --force to re-record).`);
    process.exitCode = 1;
  } else {
    writeFileSync(out, `${JSON.stringify(baseline, null, 2)}\n`);
    console.log(`recorded ${out}`);
  }
}
