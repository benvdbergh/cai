import { beforeEach, describe, expect, it, vi } from "vitest";

const execState = vi.hoisted(() => ({
  fail: false,
  stdout: "",
  calls: 0,
}));

vi.mock("node:child_process", () => ({
  execFile: (
    _file: string,
    _args: string[],
    _options: unknown,
    callback: (error: Error | null, stdout: string) => void,
  ) => {
    execState.calls += 1;
    if (execState.fail) {
      callback(new Error("The process list failed."), "");
      return;
    }
    callback(null, execState.stdout);
  },
}));

import { clearProcessCommandsCache, listProcessCommands, workspaceFromServeCommand } from "./process-commands.ts";

describe("workspaceFromServeCommand", () => {
  it("reads a positional serve path", () => {
    expect(workspaceFromServeCommand("node  cli/main.ts serve C:\\Users\\vandenbb\\cai-vault")).toBe(
      "C:\\Users\\vandenbb\\cai-vault",
    );
  });

  it("reads a serve path after npm", () => {
    expect(
      workspaceFromServeCommand(
        "node.exe npm-cli.js run cai -- serve C:\\Users\\vandenbb\\cai-vault",
      ),
    ).toBe("C:\\Users\\vandenbb\\cai-vault");
  });

  it("reads --workspace", () => {
    expect(workspaceFromServeCommand('cai serve --port 7421 --workspace "C:\\Users\\van den\\cai-vault"')).toBe(
      "C:\\Users\\van den\\cai-vault",
    );
  });

  it("ignores a command that does not serve a workspace", () => {
    expect(workspaceFromServeCommand("node server.js")).toBeUndefined();
    expect(workspaceFromServeCommand("node cli/main.ts serve --port 7421")).toBeUndefined();
    expect(workspaceFromServeCommand("node cli/main.ts serve")).toBeUndefined();
  });
});

describe("listProcessCommands", () => {
  beforeEach(() => {
    clearProcessCommandsCache();
    execState.calls = 0;
  });

  it("returns trimmed command lines and caches results within the TTL window", async () => {
    execState.fail = false;
    execState.stdout = " node cli/main.ts serve C:\\vault \r\n\r\n node other.js \r\n";
    const expected = ["node cli/main.ts serve C:\\vault", "node other.js"];
    await expect(listProcessCommands()).resolves.toEqual(expected);
    await expect(listProcessCommands()).resolves.toEqual(expected);
    expect(execState.calls).toBe(1);
    clearProcessCommandsCache();
    await expect(listProcessCommands()).resolves.toEqual(expected);
    expect(execState.calls).toBe(2);
  });

  it("returns an empty list when the read fails", async () => {
    execState.fail = true;
    await expect(listProcessCommands()).resolves.toEqual([]);
  });
});
