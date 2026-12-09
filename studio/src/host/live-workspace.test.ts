import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const commands = vi.hoisted(() => ({
  list: vi.fn(async (): Promise<readonly string[]> => []),
}));

vi.mock("./process-commands.ts", async () => {
  const actual = await vi.importActual<typeof import("./process-commands.ts")>("./process-commands.ts");
  return { ...actual, listProcessCommands: commands.list };
});

import { clearLifecycleCaches } from "./lifecycle-core.ts";
import { clearLiveWorkspaceCache, connectedCaid, connectedWorkspace } from "./live-workspace.ts";

const temps: string[] = [];

afterEach(() => {
  clearLiveWorkspaceCache();
  clearLifecycleCaches();
  vi.unstubAllGlobals();
  commands.list.mockReset();
  commands.list.mockImplementation(async () => []);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function folder(withWorkspace: boolean): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-live-"));
  temps.push(dir);
  if (withWorkspace) writeFileSync(join(dir, "workspace.yaml"), "name: Example\n");
  return dir;
}

function session(dir: string, port: number): void {
  mkdirSync(join(dir, ".state"), { recursive: true });
  writeFileSync(
    join(dir, ".state", "caid.json"),
    JSON.stringify({ pid: process.pid, port, token: "abc123token", started_at: "2026-11-25T00:00:00.000Z" }),
  );
}

describe("connectedCaid", () => {
  it("uses the session port for the open workspace", async () => {
    const dir = folder(true);
    session(dir, 7422);
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toBe("http://127.0.0.1:7422/workspace");
      return { status: 200, body: { cancel: async () => undefined } };
    });
    vi.stubGlobal("fetch", fetchMock);
    const live = await connectedCaid([dir]);
    expect(live).toEqual({
      name: basename(dir),
      path: resolve(dir),
      baseUrl: "http://127.0.0.1:7422",
      token: "abc123token",
    });
    const row = await connectedWorkspace([dir]);
    expect(row).toEqual({ name: basename(dir), path: resolve(dir) });
    expect(row).not.toHaveProperty("token");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    clearLiveWorkspaceCache();
    expect(await connectedWorkspace([dir])).toEqual({ name: basename(dir), path: resolve(dir) });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns undefined when the session does not answer", async () => {
    const dir = folder(true);
    session(dir, 7422);
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }));
    expect(await connectedCaid([dir])).toBeUndefined();
    expect(await connectedWorkspace([dir])).toBeUndefined();
  });

  it("uses a running cai serve workspace when no open folder has one", async () => {
    const empty = folder(false);
    const served = folder(true);
    session(served, 7422);
    commands.list.mockResolvedValue([`node cli/main.ts serve ${served}`]);
    vi.stubGlobal("fetch", async (url: string) => {
      expect(url).toBe("http://127.0.0.1:7422/workspace");
      return { status: 200, body: { cancel: async () => undefined } };
    });
    const live = await connectedCaid([empty]);
    expect(live?.path).toBe(resolve(served));
    expect(live?.baseUrl).toBe("http://127.0.0.1:7422");
  });

  it("uses a running cai serve when the open folder session is absent", async () => {
    const open = folder(true);
    const served = folder(true);
    session(served, 7422);
    commands.list.mockResolvedValue([`node cli/main.ts serve ${served}`]);
    vi.stubGlobal("fetch", async (url: string) => {
      expect(url).toBe("http://127.0.0.1:7422/workspace");
      return { status: 200, body: { cancel: async () => undefined } };
    });
    const live = await connectedCaid([open]);
    expect(live?.path).toBe(resolve(served));
    expect(live?.baseUrl).toBe("http://127.0.0.1:7422");
    expect(await connectedWorkspace([open])).toEqual({ name: basename(served), path: resolve(served) });
  });

  it("uses a running cai serve when the open folder session does not answer", async () => {
    const open = folder(true);
    const served = folder(true);
    session(open, 7411);
    session(served, 7422);
    commands.list.mockResolvedValue([`node cli/main.ts serve ${served}`]);
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.startsWith("http://127.0.0.1:7411/")) throw new TypeError("Failed to fetch");
      expect(url).toBe("http://127.0.0.1:7422/workspace");
      return { status: 200, body: { cancel: async () => undefined } };
    });
    const live = await connectedCaid([open]);
    expect(live?.path).toBe(resolve(served));
    expect(live?.baseUrl).toBe("http://127.0.0.1:7422");
  });

  it("keeps the open folder when that session answers", async () => {
    const open = folder(true);
    const served = folder(true);
    session(open, 7411);
    session(served, 7422);
    commands.list.mockResolvedValue([`node cli/main.ts serve ${served}`]);
    vi.stubGlobal("fetch", async (url: string) => {
      expect(url).toBe("http://127.0.0.1:7411/workspace");
      return { status: 200, body: { cancel: async () => undefined } };
    });
    const live = await connectedCaid([open]);
    expect(live?.path).toBe(resolve(open));
    expect(commands.list).not.toHaveBeenCalled();
  });
});
