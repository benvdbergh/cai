// covers: AC-033.1
// A5 says agents run with the vault as their working directory. The code selects the workspace folder.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("node:child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  return { ...actual, spawn: vi.fn(() => { throw new Error("spawn-stopped"); }) };
});

import { readVaultConfig } from "../../connectors/vault/index.ts";
import { readWorkspace } from "../caid/index.ts";
import { CaidClient, cliMain, findWorkspace } from "./index.ts";

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function workspace(): { dir: string; vault: string } {
  const dir = mkdtempSync(join(tmpdir(), "cai-a5-"));
  temps.push(dir);
  const vault = join(dir, "vault");
  mkdirSync(vault);
  writeFileSync(join(dir, "workspace.yaml"), "name: cwd-test\n");
  return { dir, vault };
}

describe("AC-033.1 working directory (A5)", () => {
  it("selects the workspace folder and leaves the process working directory unchanged", () => {
    const { dir, vault } = workspace();
    const saved = process.env.CAI_WORKSPACE;
    const cwd = process.cwd();
    delete process.env.CAI_WORKSPACE;
    try {
      expect(findWorkspace(undefined, vault)).toBe(resolve(dir));
      expect(findWorkspace(undefined, dir)).toBe(resolve(dir));
      expect(findWorkspace(undefined, vault)).not.toBe(resolve(vault));
      expect(readWorkspace(dir).name).toBe("cwd-test");
      expect(readVaultConfig(dir).root).toBe(resolve(vault));
      expect(readVaultConfig(dir).workspace).not.toBe(readVaultConfig(dir).root);
      expect(process.cwd()).toBe(cwd);
    } finally {
      if (saved === undefined) delete process.env.CAI_WORKSPACE;
      else process.env.CAI_WORKSPACE = saved;
    }
  });

  it("starts caid with --workspace and sets no cwd", async () => {
    const { dir, vault } = workspace();
    const cwd = process.cwd();
    const client = new CaidClient({ workspace: dir, startOnDemand: true });
    await expect(client.session()).rejects.toThrow(/spawn-stopped/);
    const call = vi.mocked(spawn).mock.calls.at(-1);
    expect(call?.[1]).toEqual([cliMain(), "serve", "--workspace", resolve(dir)]);
    expect(call?.[1]).not.toContain(resolve(vault));
    expect((call?.[2] as { cwd?: string } | undefined)?.cwd).toBeUndefined();
    expect(process.cwd()).toBe(cwd);
  });
});
