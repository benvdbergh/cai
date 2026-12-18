// CLI entry for the CAI agent skill (FEAT-031). `cai sync-agents` calls `runSyncAgents`.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { syncAgents } from "../engine/skills/sync-agents.ts";
import { commandHelp, EXIT, type Io, resolveWorkspace, wantsHelp } from "./shared.ts";

export type { Io };

export const USAGE = "cai sync-agents [--workspace <folder>] [--out <folder>]";
export const SUMMARY = "Write the CAI agent skill (cai/SKILL.md): the engine's agent guide with the workspace's domains. Skills are build output; the default folder is <workspace>/.cai/skills.";

interface Parsed {
  workspace?: string;
  out?: string;
  error?: string;
}

function parse(argv: string[]): Parsed {
  let workspace: string | undefined;
  let out: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--workspace" || arg === "--out") {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) return { error: `${arg} needs a value.` };
      i++;
      if (arg === "--workspace") workspace = value;
      else out = value;
      continue;
    }
    if (arg.startsWith("--workspace=")) {
      workspace = arg.slice("--workspace=".length);
      if (workspace === "") return { error: "--workspace needs a value." };
      continue;
    }
    if (arg.startsWith("--out=")) {
      out = arg.slice("--out=".length);
      if (out === "") return { error: "--out needs a value." };
      continue;
    }
    return { error: `Unknown argument: ${arg}.` };
  }
  return { ...(workspace === undefined ? {} : { workspace }), ...(out === undefined ? {} : { out }) };
}

/** Run one sync-agents command line. Return the exit code. */
export function runSyncAgents(argv: string[], io: Io, cwd = process.cwd()): number {
  if (wantsHelp(argv)) return commandHelp(USAGE, SUMMARY, io);
  const args = parse(argv);
  if (args.error) {
    io.err(args.error);
    io.err(`Usage: ${USAGE}`);
    return EXIT.usage;
  }
  const found = resolveWorkspace(args.workspace, io, cwd);
  if (!found) return EXIT.usage;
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
