// `cai session record` (FEAT-028). `cli/commands.ts` calls `run` with the original argv.
// argv: cai session record [--workspace <folder>] [--path <path>]... [--graph-call <name>]... [<path>...]
import { recordSessionEvent, SessionRecordError } from "../engine/session/index.ts";
import { commandHelp, EXIT, type Io, resolveWorkspace, wantsHelp } from "./shared.ts";

export { EXIT };
export type { Io };

export const USAGE = "cai session record [--workspace <folder>] [--path <path>]... [--graph-call <name>]... [<path>...]";
export const SUMMARY = "Record touched paths and graph calls. Store no file contents.";

interface Parsed {
  workspace?: string;
  paths: string[];
  graphCalls: string[];
  error?: string;
}

function unknownOption(name: string): string {
  // A long or broken option can be note text. Do not print that text.
  if (name.length > 40 || /[\s\u0000-\u001F\u007F]/.test(name)) return `Unknown option. Usage: ${USAGE}`;
  return `Unknown option --${name}. Usage: ${USAGE}`;
}

function parse(argv: string[]): Parsed {
  const paths: string[] = [];
  const graphCalls: string[] = [];
  let workspace: string | undefined;
  for (let i = 2; i < argv.length; i++) {
    const token = argv[i]!;
    if (token === "--") {
      paths.push(...argv.slice(i + 1));
      break;
    }
    if (!token.startsWith("--")) {
      paths.push(token);
      continue;
    }
    const body = token.slice(2);
    const eq = body.indexOf("=");
    const name = eq === -1 ? body : body.slice(0, eq);
    const inline = eq === -1 ? undefined : body.slice(eq + 1);
    const next = argv[i + 1];
    const value = inline !== undefined ? inline : next !== undefined && !next.startsWith("--") ? argv[++i]! : undefined;
    if (name !== "workspace" && name !== "path" && name !== "graph-call") return { paths, graphCalls, error: unknownOption(name) };
    if (value === undefined || value === "") return { paths, graphCalls, error: `--${name} needs a value. Usage: ${USAGE}` };
    if (name === "workspace") workspace = value;
    else if (name === "path") paths.push(value);
    else graphCalls.push(value);
  }
  return { paths, graphCalls, workspace };
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Run `cai session record`. `argv` is the argument list after `cai`. */
export async function run(argv: string[], io: Io, cwd = process.cwd()): Promise<number> {
  if (wantsHelp(argv.slice(1))) return commandHelp(USAGE, SUMMARY, io);
  if (argv[0] !== "session" || argv[1] !== "record") {
    io.err(`Usage: ${USAGE}`);
    return EXIT.usage;
  }
  const parsed = parse(argv);
  if (parsed.error) {
    io.err(parsed.error);
    return EXIT.usage;
  }
  const workspace = resolveWorkspace(parsed.workspace, io, cwd);
  if (!workspace) return EXIT.usage;
  if (parsed.paths.length === 0 && parsed.graphCalls.length === 0) {
    io.err(`Record a path or a graph call. Usage: ${USAGE}`);
    return EXIT.usage;
  }
  try {
    const event = recordSessionEvent(workspace, parsed.paths, parsed.graphCalls);
    io.out(`Recorded ${count(event.paths.length, "path", "paths")} and ${count(event.graph_calls.length, "graph call", "graph calls")} to .state/sessions/touches.jsonl.`);
    return EXIT.ok;
  } catch (e) {
    if (e instanceof SessionRecordError) {
      if (e.code === "path") io.err("A path must stay inside the workspace, have no control character, and be at most 1024 characters.");
      else if (e.code === "graph-call") io.err("A graph call must be a name such as search_context.");
      else io.err(`Record a path or a graph call. Usage: ${USAGE}`);
      return EXIT.usage;
    }
    io.err(`The session record did not complete: ${(e as Error).message}`);
    return EXIT.failed;
  }
}
