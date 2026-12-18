// FEAT-076: the Claude Code plugin, its marketplace, the launcher and the release stamp.
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { generate, OUTPUT } from "./generate.ts";
import { MANIFEST, stampVersion } from "./stamp-version.ts";

const ROOT = process.cwd();
const LAUNCHER = join(ROOT, "plugin", "scripts", "cai-mcp.mjs");
const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Record<string, any>;

interface Launcher {
  INSTALL_HINT: string;
  setting(value: unknown): string | undefined;
  launchArgs(env: Record<string, string | undefined>): { args: string[]; cwd: string | undefined };
  findOnPath(name: string, env: Record<string, string | undefined>, platform?: string): string | undefined;
  startPlan(command: string, args: string[], platform?: string, execPath?: string): { file: string; args: string[]; shell: boolean };
}
const launcher = (await import(pathToFileURL(LAUNCHER).href)) as Launcher;

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function temp(name: string): string {
  const dir = join(mkdtempSync(join(tmpdir(), "cai-plugin-")), name);
  temps.push(join(dir, ".."));
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** A stub cai-mcp in a folder whose name has a space. It prints its arguments and folder, then exits 7. */
function stubCaiMcp(): string {
  const dir = temp("bin dir");
  writeFileSync(join(dir, "stub.mjs"), "process.stdout.write(JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() }));\nprocess.exitCode = 7;\n");
  if (process.platform === "win32") {
    writeFileSync(join(dir, "cai-mcp.cmd"), `@echo off\r\n"${process.execPath}" "%~dp0stub.mjs" %*\r\n`);
  } else {
    const file = join(dir, "cai-mcp");
    writeFileSync(file, `#!/bin/sh\nexec "${process.execPath}" "${join(dir, "stub.mjs")}" "$@"\n`);
    chmodSync(file, 0o755);
  }
  return dir;
}

function envWith(path: string, extra: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!/^(path|cai_plugin_.*|claude_project_dir)$/i.test(key)) env[key] = value;
  }
  return { ...env, PATH: path, ...extra };
}

function runLauncher(env: NodeJS.ProcessEnv) {
  return spawnSync(process.execPath, [LAUNCHER], { env, encoding: "utf8", input: "", timeout: 20_000 });
}

describe("FEAT-076 Claude Code plugin", () => {
  it("AC-076.1: the marketplace lists one plugin cai from ./plugin, and the manifest is named cai", () => {
    // covers: AC-076.1
    const market = readJson(join(ROOT, ".claude-plugin", "marketplace.json"));
    expect(market.name).toBe("benvdbergh-cai");
    expect(market.owner).toEqual({ name: "benvdbergh" });
    expect(market.plugins).toEqual([expect.objectContaining({ name: "cai", source: "./plugin" })]);
    expect(market.plugins[0]).not.toHaveProperty("version");
    expect(readJson(MANIFEST).name).toBe("cai");
  });

  it("AC-076.2: the plugin skill equals the generator output from the agent guide (run npm run gen:plugin)", () => {
    // covers: AC-076.2
    const text = readFileSync(OUTPUT, "utf8").replaceAll("\r\n", "\n");
    expect(text).toBe(generate());
    expect(text).toMatch(/^---\nname: cai\ndescription: "[^"\n]+"\n---\n/);
    expect(text).toContain(readFileSync(join(ROOT, "methods", "agent-guide.md"), "utf8").replaceAll("\r\n", "\n").trim());
    expect(text).not.toContain("## This workspace");
  });

  it("AC-076.3: the manifest registers one MCP server that runs the launcher, and declares the workspace and profile settings", () => {
    // covers: AC-076.3
    const manifest = readJson(MANIFEST);
    expect(manifest).not.toHaveProperty("version");
    expect(manifest).not.toHaveProperty("engines");
    expect(Object.keys(manifest.mcpServers)).toEqual(["cai"]);
    expect(manifest.mcpServers.cai).toEqual({
      command: "node",
      args: ["${CLAUDE_PLUGIN_ROOT}/scripts/cai-mcp.mjs"],
      env: { CAI_PLUGIN_WORKSPACE: "${user_config.workspace}", CAI_PLUGIN_PROFILE: "${user_config.profile}" },
    });
    expect(manifest.userConfig).toEqual({
      workspace: { type: "directory", title: expect.any(String), description: expect.any(String), default: "" },
      profile: { type: "string", title: expect.any(String), description: expect.any(String), default: "" },
    });
  });

  it("AC-076.4: the launcher runs the installed cai-mcp with the workspace and the profile, or with neither in the project folder", () => {
    // covers: AC-076.4
    const bin = stubCaiMcp();
    const workspace = temp("work space");
    const project = temp("project dir");
    const set = runLauncher(envWith(bin, { CAI_PLUGIN_WORKSPACE: workspace, CAI_PLUGIN_PROFILE: "research" }));
    expect(set.stderr).toBe("");
    expect(set.status).toBe(7);
    expect(JSON.parse(set.stdout).args).toEqual(["--workspace", workspace, "--profile", "research"]);

    const empty = runLauncher(envWith(bin, { CAI_PLUGIN_WORKSPACE: "", CAI_PLUGIN_PROFILE: "${user_config.profile}", CLAUDE_PROJECT_DIR: project }));
    expect(empty.status).toBe(7);
    const report = JSON.parse(empty.stdout) as { args: string[]; cwd: string };
    expect(report.args).toEqual([]);
    expect(realpathSync.native(report.cwd)).toBe(realpathSync.native(project));

    expect(launcher.launchArgs({ CAI_PLUGIN_WORKSPACE: " ", CAI_PLUGIN_PROFILE: "" })).toEqual({ args: [], cwd: undefined });
    expect(launcher.setting("${user_config.workspace}")).toBeUndefined();
    const shim = temp("npm prefix");
    mkdirSync(join(shim, "node_modules", "@benvdbergh", "cai", "dist"), { recursive: true });
    writeFileSync(join(shim, "node_modules", "@benvdbergh", "cai", "dist", "mcp.js"), "");
    expect(launcher.startPlan(join(shim, "cai-mcp.cmd"), ["--profile", "p"], "win32", "node.exe")).toEqual({
      file: "node.exe",
      args: [join(shim, "node_modules", "@benvdbergh", "cai", "dist", "mcp.js"), "--profile", "p"],
      shell: false,
    });
    expect(launcher.startPlan(join(bin, "cai-mcp.cmd"), ["--workspace", 'a "b"'], "win32")).toEqual({
      file: `"${join(bin, "cai-mcp.cmd")}" "--workspace" "a ""b"""`,
      args: [],
      shell: true,
    });
    expect(launcher.startPlan("/usr/bin/cai-mcp", ["--workspace", "w"], "linux")).toEqual({ file: "/usr/bin/cai-mcp", args: ["--workspace", "w"], shell: false });
  });

  it("AC-076.5: with no cai-mcp on PATH, the launcher exits 1 and names the npm install", () => {
    // covers: AC-076.5
    const empty = temp("empty bin");
    const result = runLauncher(envWith(empty, {}));
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("npm install -g @benvdbergh/cai");
    expect(launcher.INSTALL_HINT).toContain("npm install -g @benvdbergh/cai");
    expect(launcher.findOnPath("cai-mcp", { PATH: empty })).toBeUndefined();
  });

  it("AC-076.6: the release stamps the tag's version into the manifest and moves the release branch after npm publishes", () => {
    // covers: AC-076.6
    const stamped = JSON.parse(stampVersion(readFileSync(MANIFEST, "utf8"), "1.2.3")) as Record<string, unknown>;
    expect(stamped.version).toBe("1.2.3");
    expect(Object.keys(stamped).slice(0, 3)).toEqual(["name", "displayName", "version"]);
    const { version: _, ...rest } = stamped;
    expect(rest).toEqual(readJson(MANIFEST));
    expect(JSON.parse(stampVersion(JSON.stringify(stamped), "1.2.4")).version).toBe("1.2.4");
    expect(() => stampVersion(readFileSync(MANIFEST, "utf8"), "1.2")).toThrow(/major/);
    expect(() => stampVersion(readFileSync(MANIFEST, "utf8"), "v1.2.3")).toThrow(/major/);

    const workflow = parse(readFileSync(join(ROOT, ".github", "workflows", "release.yml"), "utf8")) as { on: unknown; jobs: Record<string, any> };
    expect(workflow.on).toEqual({ push: { tags: ["v*"] } });
    const job = workflow.jobs.plugin;
    expect(job.needs).toEqual(["build", "npm"]);
    expect(job.permissions).toEqual({ contents: "write" });
    const script = (job.steps as { run?: string }[]).map((step) => step.run ?? "").join("\n");
    expect(script).toContain('node tools/plugin/stamp-version.ts "${{ needs.build.outputs.version }}"');
    expect(script).toContain("git push --force origin HEAD:refs/heads/release");
  });
});
