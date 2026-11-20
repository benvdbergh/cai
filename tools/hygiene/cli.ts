// Usage: node tools/hygiene/cli.ts [--ci] [--workspace <path>]
// Exit codes: 0 clean, 1 findings, 2 the lint could not run (FEAT-001).
import { execFileSync } from "node:child_process";
import { formatFinding, lint, LintSetupError } from "./hygiene.ts";

function main(argv: string[]): number {
  const ci = argv.includes("--ci");
  const wsIndex = argv.indexOf("--workspace");
  const workspace = wsIndex >= 0 ? argv[wsIndex + 1] : process.env.CAI_WORKSPACE || undefined;
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();

  try {
    const result = lint({ root, mode: ci ? "ci" : "full", workspace: ci ? undefined : workspace });
    for (const w of result.warnings) console.warn(`warning: ${w}`);
    for (const f of result.findings) console.log(formatFinding(f));
    const mode = ci ? "CI" : "full";
    if (result.findings.length > 0) {
      console.log(`Engine hygiene (${mode}): ${result.findings.length} finding(s) in ${result.filesScanned} files.`);
      return 1;
    }
    console.log(`Engine hygiene (${mode}): clean, ${result.filesScanned} files scanned.`);
    return 0;
  } catch (err) {
    if (err instanceof LintSetupError) {
      console.error(`Engine hygiene: ${err.message}`);
      return 2;
    }
    throw err;
  }
}

process.exitCode = main(process.argv.slice(2));
