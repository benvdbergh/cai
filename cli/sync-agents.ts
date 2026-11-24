// CLI entry for domain-skill assembly (FEAT-031). Tests call `runSyncAgents`.
// The cai dispatcher does not call this file.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findWorkspace } from "../engine/api/index.ts";
import { syncAgents } from "../engine/skills/sync-agents.ts";

export interface Io {
  out(line: string): void;
  err(line: string): void;
}

export const USAGE = "sync-agents --workspace <folder> [--out <folder>]";

interface Parsed {
  help: boolean;
  workspace?: string;
  out?: string;
  error?: string;
}

function parse(argv: string[]): Parsed {
  let workspace: string | undefined;
  let out: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--help" || arg === "-h") return { help: true };
    if (arg === "--workspace" || arg === "--out") {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) return { help: false, error: `${arg} needs a value.` };
      i++;
      if (arg === "--workspace") workspace = value;
      else out = value;
      continue;
    }
    if (arg.startsWith("--workspace=")) {
      workspace = arg.slice("--workspace=".length);
      if (workspace === "") return { help: false, error: "--workspace needs a value." };
      continue;
    }
    if (arg.startsWith("--out=")) {
      out = arg.slice("--out=".length);
      if (out === "") return { help: false, error: "--out needs a value." };
      continue;
    }
    return { help: false, error: `Unknown argument: ${arg}.` };
  }
  return { help: false, ...(workspace === undefined ? {} : { workspace }), ...(out === undefined ? {} : { out }) };
}

/** Run one sync-agents command line. Return the exit code. */
export function runSyncAgents(argv: string[], io: Io, cwd = process.cwd()): number {
  const args = parse(argv);
  if (args.help) {
    io.out(USAGE);
    io.out("Assemble domain skills and the intent-router skill.");
    io.out("Skills are build output. The default folder is <workspace>/.cai/skills.");
    return 0;
  }
  if (args.error) {
    io.err(args.error);
    io.err(`Usage: ${USAGE}`);
    return 2;
  }
  const found = findWorkspace(args.workspace, cwd);
  if (!found || !existsSync(resolve(found, "workspace.yaml"))) {
    io.err("No workspace: pass --workspace <folder>, set CAI_WORKSPACE, or run inside a workspace folder.");
    return 2;
  }
  const result = syncAgents(found, args.out === undefined ? {} : { outDir: resolve(cwd, args.out) });
  if (!result.ok) {
    for (const error of result.errors) io.err(error);
    return 1;
  }
  for (const skill of result.skills) io.out(skill.path);
  return 0;
}

const entry = process.argv[1];
if (entry && fileURLToPath(import.meta.url).toLowerCase() === resolve(entry).toLowerCase()) {
  const code = runSyncAgents(process.argv.slice(2), { out: (line) => console.log(line), err: (line) => console.error(line) });
  process.exitCode = code;
}
