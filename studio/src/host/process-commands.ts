// Command lines of a running caid. Do not start caid.
import { execFile } from "node:child_process";

const LIST_MS = 2500;
const CACHE_TTL_MS = 20_000;

let listing: Promise<readonly string[]> | undefined;
let cached: { commands: readonly string[]; expiresAt: number } | undefined;

/** Clear the process command cache. Intended for tests and explicit refreshes. */
export function clearProcessCommandsCache(): void {
  cached = undefined;
  listing = undefined;
}

/** The workspace path on a caid serve command, or undefined. */
export function workspaceFromServeCommand(command: string): string | undefined {
  if (!hasServeWord(command)) return undefined;
  const flagged = readFlag(command);
  if (flagged) return flagged;
  return readPositional(command);
}

/** Command lines for node processes. Returns an empty list when the read fails. */
export function listProcessCommands(): Promise<readonly string[]> {
  if (cached && Date.now() < cached.expiresAt) {
    return Promise.resolve(cached.commands);
  }
  if (listing) return listing;
  const run = readCommands()
    .then((commands) => {
      cached = { commands, expiresAt: Date.now() + CACHE_TTL_MS };
      return commands;
    })
    .finally(() => {
      if (listing === run) listing = undefined;
    });
  listing = run;
  return run;
}

function hasServeWord(command: string): boolean {
  return /(?:^|\s)serve(?:\s|$)/.test(command);
}

function readFlag(command: string): string | undefined {
  const flagged = /(?:^|\s)--workspace(?:=|\s+)(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(command);
  return cleanPath(flagged?.[1] ?? flagged?.[2] ?? flagged?.[3]);
}

function readPositional(command: string): string | undefined {
  const positional = /(?:^|\s)serve\s+(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(command);
  return cleanPath(positional?.[1] ?? positional?.[2] ?? positional?.[3]);
}

function cleanPath(value: string | undefined): string | undefined {
  if (!value || value.startsWith("-")) return undefined;
  return value;
}

async function readCommands(): Promise<readonly string[]> {
  try {
    const output =
      process.platform === "win32"
        ? await execText("powershell.exe", [
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "Get-CimInstance Win32_Process -Filter \"Name = 'node.exe'\" | Select-Object -ExpandProperty CommandLine",
          ])
        : await execText("ps", ["-ax", "-o", "command="]);
    return output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  } catch {
    return [];
  }
}

function execText(file: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { encoding: "utf8", windowsHide: true, timeout: LIST_MS, maxBuffer: 4_000_000 },
      (error, stdout) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(String(stdout));
      },
    );
  });
}
