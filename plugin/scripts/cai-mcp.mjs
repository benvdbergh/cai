#!/usr/bin/env node
// Starts the installed cai-mcp for the CAI Claude Code plugin (FEAT-076). Node only, no dependencies.
// Claude Code passes the plugin settings as CAI_PLUGIN_WORKSPACE and CAI_PLUGIN_PROFILE, and the
// project folder as CLAUDE_PROJECT_DIR. stdio is inherited: cai-mcp speaks MCP to Claude Code directly.
import { spawn } from "node:child_process";
import { accessSync, constants, existsSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const INSTALL_HINT = "Install the CAI engine: npm install -g @benvdbergh/cai";

/** A setting's value, or undefined when it is empty or still an unresolved `${...}` reference. */
export function setting(value) {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.startsWith("${")) return undefined;
  return trimmed;
}

/** The cai-mcp arguments and the working folder for an environment. */
export function launchArgs(env) {
  const args = [];
  const workspace = setting(env.CAI_PLUGIN_WORKSPACE);
  const profile = setting(env.CAI_PLUGIN_PROFILE);
  if (workspace) args.push("--workspace", workspace);
  if (profile) args.push("--profile", profile);
  return { args, cwd: setting(env.CLAUDE_PROJECT_DIR) };
}

function envValue(env, name) {
  const key = Object.keys(env).find((k) => k.toUpperCase() === name);
  return key === undefined ? undefined : env[key];
}

function isRunnable(file, platform) {
  try {
    if (!statSync(file).isFile()) return false;
    if (platform !== "win32") accessSync(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** The full path of a command on PATH, or undefined. On Windows, each PATHEXT extension is tried. */
export function findOnPath(name, env, platform = process.platform) {
  const separator = platform === "win32" ? ";" : ":";
  const extensions = platform === "win32" ? (envValue(env, "PATHEXT") ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean) : [""];
  for (const entry of (envValue(env, "PATH") ?? "").split(separator)) {
    const dir = entry.replace(/^"(.*)"$/, "$1");
    if (dir === "") continue;
    for (const extension of extensions) {
      const file = join(dir, name + extension);
      if (isRunnable(file, platform)) return file;
    }
  }
  return undefined;
}

function quoteForCmd(value) {
  return `"${value.replaceAll('"', '""')}"`;
}

/**
 * How to start the cai-mcp that was found. On Windows npm installs a `.cmd` shim, which Node starts
 * only through cmd.exe. When the package script sits next to the shim, run it with this Node
 * instead, so stop signals reach cai-mcp itself.
 */
export function startPlan(command, args, platform = process.platform, execPath = process.execPath) {
  if (platform === "win32" && /\.(cmd|bat)$/i.test(command)) {
    const script = join(dirname(command), "node_modules", "@benvdbergh", "cai", "dist", "mcp.js");
    if (existsSync(script)) return { file: execPath, args: [script, ...args], shell: false };
    return { file: [command, ...args].map(quoteForCmd).join(" "), args: [], shell: true };
  }
  return { file: command, args, shell: false };
}

export function main(env = process.env) {
  const command = findOnPath("cai-mcp", env);
  if (!command) {
    process.stderr.write(`cai-mcp is not on PATH. ${INSTALL_HINT}\n`);
    process.exitCode = 1;
    return;
  }
  const { args, cwd } = launchArgs(env);
  const plan = startPlan(command, args);
  const child = spawn(plan.file, plan.args, {
    stdio: "inherit",
    shell: plan.shell,
    windowsHide: true,
    ...(cwd && existsSync(cwd) ? { cwd } : {}),
  });
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => {
      if (child.exitCode === null && child.signalCode === null) child.kill(signal);
    });
  }
  child.on("error", (error) => {
    process.stderr.write(`cai-mcp did not start: ${error.message}\n`);
    process.exit(1);
  });
  child.on("exit", (code, signal) => {
    if (signal) {
      process.removeAllListeners(signal);
      process.kill(process.pid, signal);
      return;
    }
    process.exit(code ?? 1);
  });
}

const entry = process.argv[1];
if (entry && resolve(entry).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) main();
