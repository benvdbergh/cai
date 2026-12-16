// FEAT-048 Studio caid lifecycle. These tests do not start caid.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  autoStartDecision,
  handleServiceAction,
  locateWorkspace,
  mcpLaunch,
  PROBLEMS_COMMAND,
  readSessionRecord,
  selectWorkspaceRoot,
  hostRuntime,
  serveLaunch,
  installedScript,
  serviceActionItems,
  serviceActionLabel,
  stopManagedCaid,
} from "./lifecycle-core.ts";

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-life-"));
  temps.push(dir);
  return dir;
}

function workspace(name: string): string {
  const dir = tempDir();
  writeFileSync(join(dir, "workspace.yaml"), `name: ${name}\n`);
  return dir;
}

function sessionFile(dir: string, pid: number): string {
  mkdirSync(join(dir, ".state"), { recursive: true });
  const file = join(dir, ".state", "caid.json");
  writeFileSync(file, JSON.stringify({ pid, port: 7421, token: "abc123token" }));
  return file;
}

describe("FEAT-048 workspace selection", () => {
  it("selects the workspace that contains the active editor", () => {
    // covers: AC-048.5
    const plain = tempDir();
    const first = workspace("First");
    const second = workspace("Second");
    const folders = [plain, first, join(second, "notes")];
    const before = [...folders];
    const active = join(second, "notes", "a.md");
    expect(selectWorkspaceRoot(folders, active)).toBe(resolve(second));
    expect(folders).toEqual(before);
  });

  it("uses the first match when the active editor is outside every workspace", () => {
    // covers: AC-048.6
    const plain = tempDir();
    const first = workspace("First");
    const second = workspace("Second");
    const outside = join(tempDir(), "other.md");
    expect(selectWorkspaceRoot([plain, first, second], outside)).toBe(resolve(first));
  });

  it("does not bind a parent folder and does bind a folder inside the workspace", () => {
    // covers: AC-048.7
    const parent = tempDir();
    const root = join(parent, "company");
    mkdirSync(root);
    writeFileSync(join(root, "workspace.yaml"), "name: Company\n");
    expect(selectWorkspaceRoot([parent])).toBeUndefined();
    expect(locateWorkspace(parent)).toBeUndefined();
    expect(selectWorkspaceRoot([root])).toBe(resolve(root));
    expect(selectWorkspaceRoot([join(root, "vault")])).toBe(resolve(root));
  });

  it("stops after 8 parent folders", () => {
    const root = workspace("Deep");
    let deep = root;
    for (let i = 0; i < 8; i++) deep = join(deep, "n");
    expect(locateWorkspace(deep)).toBe(resolve(root));
    expect(locateWorkspace(join(deep, "n"))).toBeUndefined();
  });
});

describe("FEAT-048 auto-start", () => {
  it("starts when the window is trusted and no pid is live", () => {
    // covers: AC-048.1
    expect(autoStartDecision({ trusted: true, autoStart: true, workspace: "/ws", livePid: false, foreign: false })).toBe("spawn");
  });

  it("does not start when auto-start is off", () => {
    // covers: AC-048.2
    expect(autoStartDecision({ trusted: true, autoStart: false, workspace: "/ws", livePid: false, foreign: false })).toBe("skip");
  });

  it("does not start when a live pid already exists", () => {
    // covers: AC-048.3
    expect(autoStartDecision({ trusted: true, autoStart: true, workspace: "/ws", livePid: true, foreign: false })).toBe("skip");
  });

  it("does not start in an untrusted window", () => {
    // covers: AC-048.4
    expect(autoStartDecision({ trusted: false, autoStart: true, workspace: "/ws", livePid: false, foreign: false })).toBe("skip");
  });

  it("does not start when another workspace holds the port", () => {
    expect(autoStartDecision({ trusted: true, autoStart: true, workspace: "/ws", livePid: false, foreign: true })).toBe("skip");
  });

  it("defaults cai.autoStart to true", () => {
    // covers: AC-048.19
    const manifest = JSON.parse(readFileSync(resolve("package.json"), "utf8")) as {
      contributes: {
        configuration:
          | { properties: Record<string, { default: unknown }> }
          | { properties: Record<string, { default: unknown }> }[];
      };
    };
    const sections = Array.isArray(manifest.contributes.configuration)
      ? manifest.contributes.configuration
      : [manifest.contributes.configuration];
    const properties = Object.assign({}, ...sections.map((section) => section.properties)) as Record<
      string,
      { default: unknown }
    >;
    expect(properties["cai.autoStart"]?.default).toBe(true);
  });
});

describe("FEAT-048 spawn and MCP commands", () => {
  it("starts a checkout with node and cli/main.ts", () => {
    // covers: AC-048.8
    const root = tempDir();
    mkdirSync(join(root, "cli"));
    writeFileSync(join(root, "cli", "main.ts"), "export {};\n");
    const extension = join(root, "studio");
    mkdirSync(extension);
    const launch = serveLaunch(extension, "C:/workspaces/acme");
    expect(launch.command).toBe(process.execPath);
    expect(launch.args).toEqual([resolve(root, "cli", "main.ts"), "serve", "--workspace", "C:/workspaces/acme"]);
  });

  it("uses the Node binary on PATH when the host is the editor", () => {
    // covers: AC-048.21
    expect(hostRuntime({ electron: true, execPath: "C:/Cursor/Cursor.exe", nodeOnPath: "C:/Program Files/nodejs/node.exe" })).toBe(
      "C:/Program Files/nodejs/node.exe",
    );
    expect(hostRuntime({ electron: true, execPath: "C:/Cursor/Cursor.exe" })).toBe("node");
    expect(hostRuntime({ electron: false, execPath: "C:/node/node.exe", nodeOnPath: "C:/other/node.exe" })).toBe("C:/node/node.exe");
  });

  it("starts an installed extension with cai serve", () => {
    // covers: AC-048.9
    const extension = tempDir();
    expect(serveLaunch(extension, "C:/workspaces/acme", process.execPath, () => undefined)).toEqual({
      command: "cai",
      args: ["serve", "--workspace", "C:/workspaces/acme"],
    });
  });

  it("runs the installed package's script with node when cai is on PATH", () => {
    // covers: AC-048.9, AC-048.18
    const prefix = tempDir();
    const dist = join(prefix, "node_modules", "@benvdbergh", "cai", "dist");
    mkdirSync(dist, { recursive: true });
    writeFileSync(join(dist, "cli.js"), "export {};\n");
    writeFileSync(join(dist, "mcp.js"), "export {};\n");
    writeFileSync(join(prefix, "cai.cmd"), "");
    writeFileSync(join(prefix, "cai-mcp.cmd"), "");
    const find = (name: string) => join(prefix, `${name}.cmd`);
    expect(installedScript("cli", find)).toBe(join(dist, "cli.js"));
    expect(installedScript("mcp", find)).toBe(join(dist, "mcp.js"));
    expect(installedScript("cli", () => undefined)).toBeUndefined();
    const extension = tempDir();
    const installed = (kind: "cli" | "mcp") => installedScript(kind, find);
    expect(serveLaunch(extension, "C:/workspaces/acme", "node", installed)).toEqual({
      command: "node",
      args: [join(dist, "cli.js"), "serve", "--workspace", "C:/workspaces/acme"],
    });
    expect(mcpLaunch(extension, undefined, "node", installed)).toEqual({ command: "node", args: [join(dist, "mcp.js")] });
  });

  it("registers node and mcp/main.ts for a checkout", () => {
    // covers: AC-048.17
    const root = tempDir();
    mkdirSync(join(root, "mcp"));
    writeFileSync(join(root, "mcp", "main.ts"), "export {};\n");
    const extension = join(root, "studio");
    mkdirSync(extension);
    const launch = mcpLaunch(extension, "C:/workspaces/chosen");
    expect(launch.command).toBe(process.execPath);
    expect(launch.args).toEqual([resolve(root, "mcp", "main.ts"), "--workspace", "C:/workspaces/chosen"]);
    expect(launch.args).not.toContain("--no-start");
  });

  it("registers cai-mcp for an installed extension", () => {
    // covers: AC-048.18
    const launch = mcpLaunch(tempDir(), "C:/workspaces/chosen", process.execPath, () => undefined);
    expect(launch).toEqual({ command: "cai-mcp", args: ["--workspace", "C:/workspaces/chosen"] });
    expect(launch.args).not.toContain("--no-start");
  });
});

describe("FEAT-048 service actions", () => {
  it("lists Start, Stop, Restart, and Problems", () => {
    // covers: AC-048.10
    expect(serviceActionItems(false).map(serviceActionLabel)).toEqual(["Start", "Stop", "Restart", "Problems"]);
  });

  it("adds Use this folder when another workspace holds the port", () => {
    expect(serviceActionItems(true).map(serviceActionLabel)).toEqual([
      "Start",
      "Stop",
      "Restart",
      "Problems",
      "Use this folder",
    ]);
  });

  it("focuses the Problems panel", async () => {
    // covers: AC-046.9 AC-048.11
    const commands: string[] = [];
    await handleServiceAction("problems", hooks({ problems: async () => { commands.push(PROBLEMS_COMMAND); } }));
    expect(PROBLEMS_COMMAND).toBe("workbench.action.problems.focus");
    expect(commands).toEqual([PROBLEMS_COMMAND]);
  });

  it("stops the other caid and starts this workspace", async () => {
    // covers: AC-048.13
    const stopped: string[] = [];
    const started: string[] = [];
    await handleServiceAction(
      "use",
      hooks({
        workspace: "/ours",
        foreignWorkspace: "/other",
        stop: async (folder) => {
          stopped.push(folder);
          return true;
        },
        start: async (folder) => {
          started.push(folder);
        },
      }),
    );
    expect(stopped).toEqual(["/other"]);
    expect(started).toEqual(["/ours"]);
  });

  it("does not start this workspace when the other pid stays alive", async () => {
    // covers: AC-048.13
    const started: string[] = [];
    await handleServiceAction(
      "use",
      hooks({
        workspace: "/ours",
        foreignWorkspace: "/other",
        stop: async () => false,
        start: async (folder) => {
          started.push(folder);
        },
      }),
    );
    expect(started).toEqual([]);
  });

  it("does not spawn when this workspace already has a live pid", async () => {
    // covers: AC-048.3
    const started: string[] = [];
    await handleServiceAction("start", hooks({ workspace: "/ours", livePid: true, start: async (folder) => { started.push(folder); } }));
    expect(started).toEqual([]);
  });
});

describe("FEAT-048 stop", () => {
  it("kills the process when the graceful stop leaves the pid alive", async () => {
    // covers: AC-048.14 AC-048.20
    const dir = workspace("Stop");
    const file = sessionFile(dir, 4242);
    let living = true;
    const signals: string[] = [];
    const result = await stopManagedCaid(dir, {
      platform: "win32",
      graceMs: 0,
      killWaitMs: 0,
      alive: () => living,
      requestStop: async (session) => {
        signals.push(`POST ${session.port} ${session.token}`);
      },
      kill: (_pid, signal) => {
        signals.push(signal);
        if (signal === "SIGKILL") living = false;
      },
    });
    expect(result).toBe("killed");
    expect(signals).toEqual(["POST 7421 abc123token", "SIGKILL"]);
    expect(signals).not.toContain("SIGTERM");
    expect(existsSync(file)).toBe(false);
  });

  it("uses SIGTERM when the platform can deliver it", async () => {
    // covers: AC-048.14
    const dir = workspace("Stop");
    sessionFile(dir, 4242);
    let living = true;
    const signals: string[] = [];
    const posts: string[] = [];
    const result = await stopManagedCaid(dir, {
      platform: "linux",
      graceMs: 0,
      killWaitMs: 0,
      alive: () => living,
      requestStop: async () => {
        posts.push("post");
      },
      kill: (_pid, signal) => {
        signals.push(signal);
        if (signal === "SIGTERM") living = false;
      },
    });
    expect(result).toBe("stopped");
    expect(signals).toEqual(["SIGTERM"]);
    expect(posts).toEqual([]);
  });

  it("removes a leftover session file only after the pid is gone", async () => {
    // covers: AC-048.15
    const dir = workspace("Dead");
    const file = sessionFile(dir, 4242);
    const result = await stopManagedCaid(dir, {
      platform: "win32",
      alive: () => false,
      requestStop: async () => {
        throw new Error("do not call");
      },
      kill: () => {
        throw new Error("do not kill");
      },
    });
    expect(result).toBe("stopped");
    expect(existsSync(file)).toBe(false);
    expect(readSessionRecord(dir)).toBeUndefined();
  });

  it("does not remove the session file while the pid is alive", async () => {
    // covers: AC-048.16
    const dir = workspace("Live");
    const file = sessionFile(dir, 4242);
    const before = readFileSync(file, "utf8");
    const result = await stopManagedCaid(dir, {
      platform: "win32",
      graceMs: 0,
      killWaitMs: 0,
      alive: () => true,
      requestStop: async () => undefined,
      kill: () => undefined,
    });
    expect(result).toBe("alive");
    expect(readFileSync(file, "utf8")).toBe(before);
  });
});

function hooks(
  extra: Partial<Parameters<typeof handleServiceAction>[1]> = {},
): Parameters<typeof handleServiceAction>[1] {
  return {
    trusted: true,
    livePid: false,
    stop: async () => true,
    start: async () => undefined,
    problems: async () => undefined,
    warn: () => undefined,
    ...extra,
  };
}
