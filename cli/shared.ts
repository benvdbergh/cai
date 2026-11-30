// What every `cai` command shares: the exit codes, the output sink, the help flag, and the workspace rule.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { findWorkspace } from "../engine/api/index.ts";

export const EXIT = { ok: 0, failed: 1, usage: 2 } as const;

export interface Io {
  out(line: string): void;
  err(line: string): void;
}

/** True when an argument before `--` asks for help. */
export function wantsHelp(argv: readonly string[]): boolean {
  const end = argv.indexOf("--");
  return (end === -1 ? argv : argv.slice(0, end)).some((a) => a === "--help" || a === "-h");
}

/** The usage line and the summary of one command. */
export function commandHelp(usage: string, summary: string, io: Io): number {
  io.out(usage);
  io.out(summary);
  return EXIT.ok;
}

/** The one workspace rule: the folder must exist and hold workspace.yaml. Otherwise print why, and return nothing. */
export function resolveWorkspace(given: string | undefined, io: Io, cwd = process.cwd()): string | undefined {
  const dir = findWorkspace(given, cwd);
  if (!dir || !existsSync(join(dir, "workspace.yaml"))) {
    io.err("No workspace: pass --workspace <folder>, set CAI_WORKSPACE, or run inside a workspace folder.");
    return undefined;
  }
  return dir;
}
