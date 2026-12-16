// The operational CLI (FEAT-018; 05 · Operational CLI). Small on purpose: the commands hooks,
// the OS scheduler, install and tests need (D15). Each one uses caid when it runs and otherwise
// works one-shot, holding the database lock itself (04 · Single writer).
import { CaidClient, ClientError, operation, readSession, replyError } from "../engine/api/index.ts";
import { run as recordSession, SUMMARY as SESSION_SUMMARY, USAGE as SESSION_USAGE } from "./session-record.ts";
import { commandHelp, EXIT, type Io, resolveWorkspace } from "./shared.ts";
import { runSyncAgents, SUMMARY as SYNC_SUMMARY, USAGE as SYNC_USAGE } from "./sync-agents.ts";
import { readBackupSettings, restoreBackup, takeBackup } from "../engine/backup/index.ts";
import { CaidStartError, readWorkspace, startCaid } from "../engine/caid/index.ts";
import { localEmbedder } from "../engine/embed/index.ts";
import { commitGateFindings, readEnforcedFolderSetting } from "../engine/ingest/folders/index.ts";
import { type HealthReport, runHealthChecks } from "../engine/health/index.ts";
import { ingestVault, type IngestReport } from "../engine/ingest/index.ts";
import { loadModel, type ModelLoadResult } from "../engine/model/load.ts";
import { movedSettings } from "../engine/graph/index.ts";
import { openStore, StoreError } from "../engine/store/index.ts";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { toPosix } from "../engine/paths.ts";
import { parseWorkspaceText, readWorkspaceDoc, section } from "../engine/config/index.ts";

export { EXIT };
export type { Io };

export interface Args {
  command: string | undefined;
  positionals: string[];
  flags: Record<string, string | true>;
  /** The first usage error in the arguments. */
  error?: string;
}

const VALUE_FLAGS = new Set(["workspace", "port", "domain"]);
const BOOLEAN_FLAGS = new Set(["staged", "full", "help", "json"]);

export function parseArgs(argv: string[]): Args {
  const positionals: string[] = [];
  const flags: Record<string, string | true> = {};
  let error: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "-h") flags.help = true;
    else if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      const name = eq === -1 ? a.slice(2) : a.slice(2, eq);
      if (eq === -1) {
        if (VALUE_FLAGS.has(name) && argv[i + 1] !== undefined && !argv[i + 1]!.startsWith("--")) flags[name] = argv[++i]!;
        else flags[name] = true;
      } else if (BOOLEAN_FLAGS.has(name)) error ??= `--${name} takes no value.`;
      else flags[name] = a.slice(eq + 1);
    } else if (a.startsWith("-") && a !== "-") error ??= `Unknown option ${a}.`;
    else positionals.push(a);
  }
  return { command: positionals.shift(), positionals, flags, ...(error === undefined ? {} : { error }) };
}

interface Command {
  usage: string;
  summary: string;
  flags: string[];
  run(args: Args, io: Io): Promise<number>;
}

/** Commands of 05 · Operational CLI that later tasks deliver, and the task that does. */
export const PLANNED: Record<string, string> = {
  setup: "install (Phase 5, 06 · Install and upgrade)",
  migrate: "install and upgrade (06 · Install and upgrade)",
  workspace: "the workspace lifecycle (01 · Workspace lifecycle)",
  run: "the automation runner (Phase 4)",
  test: "fixture tests against sample workspaces (06 · Tests)",
};

function workspaceOf(args: Args, io: Io): string | undefined {
  return resolveWorkspace(typeof args.flags.workspace === "string" ? args.flags.workspace : undefined, io);
}

/** The one-shot open: the store with the workspace's embedding dimensions, holding the database lock until it closes. */
function openOneShot(dir: string, model: ModelLoadResult) {
  return openStore(dir, model, { dimensions: readWorkspace(dir).embedding.dimensions });
}

function vaultRootName(workspaceYaml: string | undefined): string {
  try {
    const root = section(section(parseWorkspaceText(workspaceYaml ?? "").connectors).vault).root;
    if (typeof root === "string" && root.trim() !== "" && !isAbsolute(root)) return toPosix(root).replace(/\/$/, "");
  } catch {
    // An unreadable file keeps the default vault folder; check reports it.
  }
  return "vault";
}

/** Run Git in the workspace. A failure names the step and carries the Git message. */
function git(workspace: string, step: string, args: string[], input?: string): string {
  try {
    return execFileSync("git", args, { cwd: workspace, encoding: "utf8", stdio: "pipe", ...(input === undefined ? {} : { input }) });
  } catch (e) {
    const message = String((e as { stderr?: unknown }).stderr ?? "").trim() || (e as Error).message;
    throw new Error(step === "rev-parse" ? `--staged needs the workspace in a Git repository: ${message}` : `--staged failed at git ${step}: ${message}`);
  }
}

/** The staged workspace.yaml, model/, and vault notes, copied out of the Git index into a temporary folder. */
function stagedCopy(workspace: string): { root: string; dir: string } {
  // checkout-index writes paths from the repository root, so the copy sits under the workspace's prefix.
  const prefix = git(workspace, "rev-parse", ["rev-parse", "--show-prefix"]).trim();
  const list = (...paths: string[]) => git(workspace, "ls-files", ["ls-files", "-z", "--", ...paths]).split("\0").filter((f) => f !== "");
  const files = list("workspace.yaml", "model");
  const staged = files.includes("workspace.yaml") ? git(workspace, "show", ["show", ":./workspace.yaml"]) : undefined;
  files.push(...list(vaultRootName(staged)));
  const tmp = mkdtempSync(join(tmpdir(), "cai-check-"));
  try {
    // The paths go through stdin: a long list passes the command line limit of Windows.
    if (files.length > 0) git(workspace, "checkout-index", ["checkout-index", `--prefix=${tmp}/`, "-z", "--stdin"], files.map((f) => `${f}\0`).join(""));
  } catch (e) {
    rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
  return { root: tmp, dir: join(tmp, prefix) };
}

/** Check `dir` (the workspace, or its staged copy) and report on `shown`. */
async function check(dir: string, shown: string, io: Io): Promise<number> {
  let errors = 0;
  try {
    readWorkspace(dir);
    // FEAT-070: an old confidence key still loads; the settings report says where it moved.
    for (const moved of movedSettings(readWorkspaceDoc(dir))) io.out(`warning ${moved.message}`);
  } catch (e) {
    io.err(`error workspace.yaml: ${(e as Error).message}`);
    errors++;
  }
  const model = loadModel(dir);
  for (const f of model.findings) {
    const where = `model/${f.file}${f.line !== undefined ? `:${f.line}` : ""}`;
    (f.severity === "error" ? io.err : io.out)(`${f.severity} ${where}${f.item ? ` (${f.item})` : ""}: ${f.message} [${f.rule}]`);
    if (f.severity === "error") errors++;
  }
  let enforced: string[] = [];
  try {
    enforced = readEnforcedFolderSetting(dir);
  } catch (e) {
    io.err(`error workspace.yaml: ${(e as Error).message}`);
    errors++;
  }
  if (enforced.length > 0) {
    let store: Awaited<ReturnType<typeof openOneShot>> | undefined;
    // While caid runs it holds the database lock, so the check uses the file rules alone.
    if (!readSession(dir) && existsSync(join(dir, ".state", "db"))) {
      try {
        store = await openOneShot(dir, model);
      } catch (e) {
        io.err(`error graph: ${(e as Error).message}`);
        errors++;
      }
    }
    try {
      for (const finding of await commitGateFindings(dir, model, store)) {
        if (!finding.blocks) continue;
        io.err(`error ${finding.path}: ${finding.message}`);
        errors++;
      }
    } catch (e) {
      io.err(`error commit gate: ${(e as Error).message}`);
      errors++;
    } finally {
      await store?.close();
    }
  }
  const warnings = model.findings.length - model.findings.filter((f) => f.severity === "error").length;
  io.out(`${errors === 0 ? "OK" : "Failed"}: ${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"} in ${shown}.`);
  return errors === 0 ? EXIT.ok : EXIT.failed;
}

const COMMANDS: Record<string, Command> = {
  serve: {
    usage: "cai serve [--workspace <folder>] [--port <port>]",
    summary: "Start caid on the workspace and serve until stopped (Ctrl+C, or Ctrl+Break on Windows).",
    flags: ["workspace", "port"],
    async run(args, io) {
      // `cai serve <folder>` works too, so `npm run caid -- <folder>` keeps working.
      const dir = workspaceOf(args.positionals[0] && args.flags.workspace === undefined ? { ...args, flags: { ...args.flags, workspace: args.positionals[0] } } : args, io);
      if (!dir) return EXIT.usage;
      const port = args.flags.port === undefined ? undefined : Number(args.flags.port);
      if (port !== undefined && (!Number.isInteger(port) || port < 0 || port > 65535)) {
        io.err(`--port must be a port number, not ${String(args.flags.port)}.`);
        return EXIT.usage;
      }
      try {
        const caid = await startCaid(dir, {
          ...(port === undefined ? {} : { port }),
          onAfterStop() {
            setTimeout(() => process.exit(process.exitCode ?? 0), 50).unref();
          },
        });
        io.out(`caid serves ${dir} on http://127.0.0.1:${caid.port}; the session token is in ${caid.sessionFile}.`);
        await new Promise<void>((done) => {
          // Exit even if a library leaves a handle open, as the old start script did.
          // On Windows, Ctrl+C is SIGINT and Ctrl+Break is SIGBREAK. process.kill is
          // TerminateProcess and never enters this handler (FEAT-005).
          let stopping = false;
          const stop = () => {
            if (stopping) return;
            stopping = true;
            void caid.stop().then(() => {
              setTimeout(() => process.exit(process.exitCode ?? 0), 1000).unref();
              done();
            });
          };
          process.once("SIGINT", stop);
          process.once("SIGTERM", stop);
          if (process.platform === "win32") process.once("SIGBREAK", stop);
        });
        return EXIT.ok;
      } catch (e) {
        io.err(e instanceof CaidStartError ? `caid did not start (${e.step}): ${e.message}` : `caid did not start: ${(e as Error).message}`);
        return EXIT.failed;
      }
    },
  },
  check: {
    usage: "cai check [--staged] [--workspace <folder>]",
    summary: "Check workspace.yaml and the model; exits 1 on an error. The pre-commit hook runs it with --staged.",
    flags: ["workspace", "staged"],
    async run(args, io) {
      const workspace = workspaceOf(args, io);
      if (!workspace) return EXIT.usage;
      if (args.flags.staged !== true) return await check(workspace, workspace, io);
      let staged: { root: string; dir: string };
      try {
        staged = stagedCopy(workspace);
      } catch (e) {
        io.err((e as Error).message);
        return EXIT.failed;
      }
      try {
        return await check(staged.dir, workspace, io);
      } finally {
        rmSync(staged.root, { recursive: true, force: true });
      }
    },
  },
  backup: {
    usage: "cai backup [--workspace <folder>]",
    summary: "Take a manual graph backup: through the running caid, or one-shot when none runs.",
    flags: ["workspace"],
    async run(args, io) {
      const dir = workspaceOf(args, io);
      if (!dir) return EXIT.usage;
      try {
        let b;
        if (readSession(dir)) {
          const reply = await new CaidClient({ workspace: dir }).call(operation("graph.backup"));
          const err = replyError(reply);
          if (err) throw new Error(`caid answered ${err.code}: ${err.message}`);
          b = (reply.body as { backup: { path: string; nodes: number; edges: number; chunks: number } }).backup;
        } else {
          const store = await openOneShot(dir, loadModel(dir));
          try {
            b = await takeBackup(store, readBackupSettings(dir), "manual");
          } finally {
            await store.close();
          }
        }
        io.out(`Backed up ${b.nodes} nodes, ${b.edges} edges and ${b.chunks} chunks to ${b.path}.`);
        return EXIT.ok;
      } catch (e) {
        io.err(`The backup did not complete: ${(e as Error).message}`);
        return EXIT.failed;
      }
    },
  },
  ingest: {
    usage: "cai ingest run [--full] [--workspace <folder>]",
    summary: "Ingest what changed in the vault: through the running caid, or one-shot when none runs. Git hooks and the OS scheduler call it.",
    flags: ["workspace", "full"],
    async run(args, io) {
      if (args.positionals[0] !== "run" || args.positionals.length > 1) {
        io.err(`Usage: cai ingest run [--full] [--workspace <folder>]. The other ingest commands come with Phase 2 (scan, plan and apply).`);
        return EXIT.usage;
      }
      const dir = workspaceOf(args, io);
      if (!dir) return EXIT.usage;
      const full = args.flags.full === true;
      let report: IngestReport;
      try {
        if (readSession(dir)) {
          const reply = await new CaidClient({ workspace: dir }).call(operation("ingest.run"), full ? { full: true } : {});
          const err = replyError(reply);
          if (err) throw new Error(`caid answered ${err.code}: ${err.message}`);
          report = (reply.body as { ingest: IngestReport }).ingest;
        } else {
          // One-shot: the same steps caid runs, holding the database lock for the run (04 · Single writer).
          const config = readWorkspace(dir);
          const model = loadModel(dir);
          if (!model.valid) throw new Error("the model is invalid; run cai check to see why.");
          const store = await openOneShot(dir, model);
          try {
            const embedder = localEmbedder(config.embedding);
            // One-shot ingest uses the same ranking block caid reads from workspace.yaml (A8).
            report = await ingestVault(store, model, dir, {
              graph: config.graph,
              ranking: config.search.ranking,
              ...(full ? { check: { full: true } } : {}),
              ...(embedder ? { embed: (t: string[]) => embedder.embed(t) } : {}),
            });
          } finally {
            await store.close();
          }
        }
      } catch (e) {
        io.err(e instanceof StoreError && e.code === "locked" ? `${e.message} caid may be starting; try again.` : `The ingestion did not complete: ${(e as Error).message}`);
        return EXIT.failed;
      }
      const renamed = report.renamed.length;
      io.out(
        `Ingested ${report.mode === "git" ? "from Git" : "by content hash"}${report.full ? " (full)" : ""}: ${report.added.length} added, ${report.updated.length} updated, ${renamed} renamed, ${report.archived.length} archived; ${report.chunks} chunks${report.embedded ? ", embedded" : ", not embedded"}.`,
      );
      if (report.relinked.length > 0) io.out(`${report.relinked.length} earlier notes were linked to entities that this run created.`);
      if (report.unlinked.length > 0) io.out(`${report.unlinked.length} notes are linked to no entity.`);
      if (report.needs_text.length > 0) io.out(`${report.needs_text.length} files need text and were not indexed.`);
      for (const f of report.findings) io.out(`${f.severity} ${f.path || "(run)"} ${f.rule}: ${f.message}`);
      const errors = report.findings.filter((f) => f.severity === "error").length;
      // A note with a front matter error is reported, not a failed run: the hook must not block a commit on it.
      if (errors > 0) io.out(`${errors} front matter errors; the notes were indexed where possible.`);
      return EXIT.ok;
    },
  },
  health: {
    usage: "cai health [--domain <id>] [--json] [--workspace <folder>]",
    summary: "Run the health checks: through the running caid, or one-shot when none runs. Exits 1 when a check fails.",
    flags: ["workspace", "domain", "json"],
    async run(args, io) {
      const dir = workspaceOf(args, io);
      if (!dir) return EXIT.usage;
      const domain = typeof args.flags.domain === "string" ? args.flags.domain : undefined;
      let report: HealthReport;
      try {
        if (readSession(dir)) {
          const reply = await new CaidClient({ workspace: dir }).call(operation("health.get"), domain === undefined ? {} : { domain });
          const err = replyError(reply);
          if (err) throw new Error(`caid answered ${err.code}: ${err.message}`);
          report = reply.body as HealthReport;
        } else {
          const config = readWorkspace(dir);
          const model = loadModel(dir);
          if (!model.valid) throw new Error("the model is invalid; run cai check to see why.");
          const store = await openOneShot(dir, model);
          try {
            report = await runHealthChecks({
              store,
              model,
              workspaceDir: dir,
              workspace: readWorkspaceDoc(dir),
              graph: config.graph,
              settings: config.health,
              ...(domain === undefined ? {} : { domain }),
            });
          } finally {
            await store.close();
          }
        }
      } catch (e) {
        io.err(e instanceof StoreError && e.code === "locked" ? `${e.message} caid may be starting; try again.` : `The health checks did not run: ${(e as Error).message}`);
        return EXIT.failed;
      }
      const failed = report.checks.filter((c) => c.band === "fail").length;
      if (args.flags.json === true) io.out(JSON.stringify(report, null, 2));
      else {
        io.out(`Health ${report.score} (${report.band})${report.domain ? ` for domain ${report.domain}` : ""}: ${report.counts.core_nodes} core nodes, ${report.counts.confirmed_edges} confirmed edges, ${report.counts.working_items} working items.`);
        const width = Math.max(...report.checks.map((c) => c.title.length));
        for (const c of report.checks) {
          io.out(`  ${c.band.padEnd(4)} ${String(c.score).padStart(3)}  ${c.title.padEnd(width)}  ${c.count} of ${c.total}`);
          if (c.band !== "ok") for (const p of c.problems.slice(0, 3)) io.out(`             ${p.text}`);
        }
      }
      return failed > 0 ? EXIT.failed : EXIT.ok;
    },
  },
  restore: {
    usage: "cai restore [<backup>] [--workspace <folder>]",
    summary: "Restore the graph from a backup (the latest by default). caid must be stopped.",
    flags: ["workspace"],
    async run(args, io) {
      const dir = workspaceOf(args, io);
      if (!dir) return EXIT.usage;
      if (readSession(dir)) {
        io.err("caid is running on this workspace. Stop it before restoring.");
        return EXIT.failed;
      }
      try {
        const { path, manifest: m } = await restoreBackup(dir, loadModel(dir), args.positionals[0]);
        io.out(`Restored ${m.nodes} nodes, ${m.edges} edges and ${m.chunks} chunks from ${path} (taken ${m.created_at}). The replaced database is in .state/db.replaced.`);
        return EXIT.ok;
      } catch (e) {
        io.err(e instanceof StoreError && e.code === "locked" ? `${e.message} Stop caid before restoring.` : `The restore did not complete: ${(e as Error).message}`);
        return EXIT.failed;
      }
    },
  },
};

export function help(): string {
  const rows: [string, string][] = [
    ...Object.values(COMMANDS).map((c) => [c.usage, c.summary] as [string, string]),
    [SESSION_USAGE, SESSION_SUMMARY],
    [SYNC_USAGE, SYNC_SUMMARY],
  ];
  const width = Math.max(...rows.map((row) => row[0].length));
  return [
    "cai: the CAI operational CLI. Agents use cai-mcp instead.",
    "",
    "Commands:",
    ...rows.map(([usage, summary]) => `  ${usage.padEnd(width)}  ${summary}`),
    "",
    `Not available yet: ${Object.keys(PLANNED).join(", ")}.`,
    "The workspace is --workspace, else CAI_WORKSPACE, else the nearest folder up with a workspace.yaml.",
  ].join("\n");
}

/** Run one command line; resolves to the exit code. */
export async function run(argv: string[], io: Io): Promise<number> {
  // session record keeps repeated flags. parseArgs keeps one value per flag. Both apply the shared help and workspace rule.
  if (argv[0] === "session") return recordSession(argv, io);
  if (argv[0] === "sync-agents") return runSyncAgents(argv.slice(1), io);
  const args = parseArgs(argv);
  const cmd = args.command === undefined ? undefined : COMMANDS[args.command];
  if (args.flags.help === true && cmd) return commandHelp(cmd.usage, cmd.summary, io);
  if (args.flags.help === true || args.command === "help") {
    io.out(help());
    return EXIT.ok;
  }
  if (args.error) {
    io.err(`${args.error} ${cmd ? `Usage: ${cmd.usage}` : "Run cai help."}`);
    return EXIT.usage;
  }
  if (args.command === undefined) {
    io.out(help());
    return EXIT.usage;
  }
  if (!cmd) {
    const planned = PLANNED[args.command];
    io.err(planned ? `cai ${args.command} is not available yet; it comes with ${planned}.` : `Unknown command: ${args.command}. Run cai help.`);
    return EXIT.usage;
  }
  const unknown = Object.keys(args.flags).filter((f) => !cmd.flags.includes(f));
  if (unknown.length > 0) {
    io.err(`Unknown option${unknown.length > 1 ? "s" : ""} for cai ${args.command}: ${unknown.map((f) => `--${f}`).join(", ")}. Usage: ${cmd.usage}`);
    return EXIT.usage;
  }
  // A value option given without its value (`--workspace` last, or followed by another option) is a usage error,
  // not a silent fall-back to CAI_WORKSPACE or the working folder.
  const empty = Object.keys(args.flags).filter((f) => VALUE_FLAGS.has(f) && (args.flags[f] === true || args.flags[f] === ""));
  if (empty.length > 0) {
    io.err(`--${empty[0]} needs a value. Usage: ${cmd.usage}`);
    return EXIT.usage;
  }
  try {
    return await cmd.run(args, io);
  } catch (e) {
    io.err(e instanceof ClientError ? `${e.code}: ${e.message}` : (e as Error).message);
    return EXIT.failed;
  }
}
