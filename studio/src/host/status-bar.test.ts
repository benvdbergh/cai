// FEAT-046 status item and Problems panel diagnostics. The test mocks vscode.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

interface StatusItem {
  name: string;
  command?: string;
  text: string;
  tooltip?: string;
  accessibilityInformation?: { label: string };
  show: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
}

interface StoredDiagnostic {
  message: string;
  severity: number;
  code?: string | number;
  source?: string;
  range: { start: { line: number; character: number } };
}

const state = vi.hoisted(() => ({
  folders: [] as { uri: { fsPath: string } }[],
  items: [] as StatusItem[],
  diagnostics: new Map<string, StoredDiagnostic[]>(),
  onSave: undefined as ((document: { uri: { fsPath: string } }) => void) | undefined,
  reads: [] as string[],
  commands: [] as string[],
}));

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    readFileSync: (...args: Parameters<typeof actual.readFileSync>) => {
      state.reads.push(String(args[0]));
      return actual.readFileSync(...args);
    },
  };
});

vi.mock("./process-commands.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./process-commands.ts")>();
  return {
    ...actual,
    listProcessCommands: () => Promise.resolve(state.commands),
  };
});

vi.mock("vscode", () => {
  class Position {
    constructor(
      public line: number,
      public character: number,
    ) {}
  }
  class Range {
    constructor(
      public start: Position,
      public end: Position,
    ) {}
  }
  class Diagnostic {
    code?: string | number;
    source?: string;
    constructor(
      public range: Range,
      public message: string,
      public severity: number,
    ) {}
  }
  class Uri {
    private constructor(public fsPath: string) {}
    static file(path: string): Uri {
      return new Uri(path);
    }
  }
  return {
    Uri,
    Diagnostic,
    Range,
    Position,
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
    StatusBarAlignment: { Left: 1, Right: 2 },
    window: {
      createStatusBarItem: (): StatusItem => {
        const item: StatusItem = {
          name: "",
          text: "",
          show: vi.fn(),
          dispose: vi.fn(),
        };
        state.items.push(item);
        return item;
      },
    },
    workspace: {
      get workspaceFolders() {
        return state.folders;
      },
      onDidChangeWorkspaceFolders: () => ({ dispose: vi.fn() }),
      onDidSaveTextDocument: (listener: (document: { uri: { fsPath: string } }) => void) => {
        state.onSave = listener;
        return { dispose: vi.fn() };
      },
    },
    languages: {
      createDiagnosticCollection: () => ({
        clear: () => state.diagnostics.clear(),
        set: (uri: { fsPath: string }, diagnostics: StoredDiagnostic[]) => state.diagnostics.set(uri.fsPath, diagnostics),
        dispose: vi.fn(),
      }),
    },
  };
});

import * as vscode from "vscode";
import { bindHost } from "./diagnostics.ts";
import { connectedWorkspace } from "./live-workspace.ts";
import { registerStatusBar } from "./status-bar.ts";

const temps: string[] = [];
const open: { dispose(): void }[] = [];
const BRITISH = /behaviour|colour|organisation|organise|centre|licence|defence/;

afterEach(() => {
  for (const ctx of open.splice(0)) ctx.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
  state.items.length = 0;
  state.diagnostics.clear();
  state.folders = [];
  state.onSave = undefined;
  state.reads.length = 0;
  state.commands = [];
});

function makeContext(): { subscriptions: { dispose(): void }[]; dispose(): void } {
  const subscriptions: { dispose(): void }[] = [];
  const ctx = {
    subscriptions,
    dispose() {
      for (const item of subscriptions.splice(0)) item.dispose();
    },
  };
  open.push(ctx);
  return ctx;
}

function workspace(yaml: string, files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-status-"));
  temps.push(dir);
  writeFileSync(join(dir, "workspace.yaml"), yaml);
  for (const [name, text] of Object.entries(files)) {
    const path = join(dir, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
  return dir;
}

function session(dir: string, pid: number, port = 9): void {
  mkdirSync(join(dir, ".state"), { recursive: true });
  writeFileSync(
    join(dir, ".state", "caid.json"),
    JSON.stringify({ pid, port, token: "abc123token", started_at: "2026-11-25T00:00:00.000Z" }),
  );
}

async function show(dir?: string): Promise<StatusItem> {
  for (const ctx of open.splice(0)) ctx.dispose();
  state.items.length = 0;
  state.diagnostics.clear();
  state.folders = dir ? [{ uri: { fsPath: dir } }] : [];
  registerStatusBar(makeContext() as never);
  await vi.waitUntil(() => (state.items[0]?.text.length ?? 0) > 0, { timeout: 5000, interval: 10 });
  const item = state.items[0];
  if (!item) throw new Error("The status item was not created.");
  return item;
}

function codes(): string[] {
  return [...state.diagnostics.values()].flat().map((item) => String(item.code));
}

describe("FEAT-046 status bar", () => {
  it("says caid is unreachable and does not start caid", async () => {
    // covers: AC-046.1
    const fetchMock = vi.fn(async () => {
      throw new Error("unexpected fetch");
    });
    vi.stubGlobal("fetch", fetchMock);
    const dir = workspace("name: Example\n");
    const item = await show(dir);
    expect(item.text).toBe("CAI: Example · caid unreachable");
    expect(item.tooltip).toContain("caid is unreachable.");
    expect(item.tooltip).not.toContain("does not start caid");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(item.show).toHaveBeenCalledOnce();
  });

  it("ignores a session file whose process has ended", async () => {
    // covers: AC-046.1
    const fetchMock = vi.fn(async () => ({ status: 200, body: { cancel: async () => undefined } }));
    vi.stubGlobal("fetch", fetchMock);
    const dir = workspace("name: Example\n");
    session(dir, 2147483647);
    const before = readFileSync(join(dir, ".state", "caid.json"), "utf8");
    const item = await show(dir);
    expect(item.text).toBe("CAI: Example · caid unreachable");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(readFileSync(join(dir, ".state", "caid.json"), "utf8")).toBe(before);
  });

  it("keeps the status when a listener throws after caid answers", async () => {
    const fetchMock = vi.fn(async () => ({ status: 200, body: { cancel: async () => undefined } }));
    vi.stubGlobal("fetch", fetchMock);
    const dir = workspace("name: Example\n");
    session(dir, process.pid, 9);
    const item = await show(dir);
    expect(item.text).toBe("CAI: Example · caid running");
    const seen: string[] = [];
    const ctx = open[0];
    if (!ctx) throw new Error("The status context is missing.");
    bindHost(ctx as never, () => {
      throw new Error("caid answered 500.");
    });
    bindHost(ctx as never, (report) => {
      seen.push(report.text);
    });
    state.onSave?.({ uri: { fsPath: join(dir, "workspace.yaml") } });
    await vi.waitUntil(() => seen.length > 0, { timeout: 5000, interval: 10 });
    expect(item.text).toBe("CAI: Example · caid running");
    expect(seen.at(-1)).toBe("CAI: Example · caid running");
  });

  it("says caid is running when GET /workspace returns 200", async () => {
    // covers: AC-046.2
    const fetchMock = vi.fn(async (_url: string, init?: { method?: string; headers?: Record<string, string> }) => {
      void init;
      return { status: 200, body: { cancel: async () => undefined } };
    });
    vi.stubGlobal("fetch", fetchMock);
    const dir = workspace("name: Example\n");
    session(dir, process.pid, 9);
    const item = await show(dir);
    expect(item.text).toBe("CAI: Example · caid running");
    expect(item.text).not.toContain("abc123token");
    expect(fetchMock).toHaveBeenCalled();
    for (const call of fetchMock.mock.calls) {
      expect(call[0]).toBe("http://127.0.0.1:9/workspace");
      expect(call[1]?.method).toBe("GET");
      expect(call[1]?.headers?.authorization).toBe("Bearer abc123token");
    }
  });

  it("shows the hosted embedding provider indicator", async () => {
    // covers: AC-046.3
    const dir = workspace("name: Example\nembedding:\n  provider: openai\n");
    const item = await show(dir);
    expect(item.text).toBe("CAI: Example · caid unreachable · hosted provider");
    expect(codes()).toContain("embedding.provider");
    const found = [...state.diagnostics.values()].flat().find((entry) => entry.code === "embedding.provider");
    expect(found?.severity).toBe(vscode.DiagnosticSeverity.Error);
  });

  it("shows the hosted model provider indicator", async () => {
    // covers: AC-046.3
    const dir = workspace("name: Example\nagent:\n  provider: anthropic\n");
    const item = await show(dir);
    expect(item.text).toBe("CAI: Example · caid unreachable · hosted provider");
    const found = [...state.diagnostics.values()].flat().find((entry) => entry.code === "agent.provider");
    expect(found?.severity).toBe(vscode.DiagnosticSeverity.Warning);
    expect(found?.message).toBe("agent.provider names a hosted model provider.");
  });

  it("shows a model finding and its rule", async () => {
    // covers: AC-046.4
    const dir = workspace("name: Example\n", { "model/types.yaml": "- name: Widget\n  prefix: WID\n" });
    await show(dir);
    await vi.waitUntil(() => codes().includes("type.domain-missing"), { timeout: 5000, interval: 10 });
    const found = [...state.diagnostics.values()].flat().find((entry) => entry.code === "type.domain-missing");
    expect(found?.message).toContain("Rule: type.domain-missing.");
    expect(found?.source).toBe("CAI");
    const paths = [...state.diagnostics.keys()].map((path) => path.replaceAll("\\", "/"));
    expect(paths.some((path) => path.endsWith("/model/types.yaml"))).toBe(true);
  });

  it("shows a workspace.yaml parse problem", async () => {
    // covers: AC-046.5
    const dir = workspace("name: [\n");
    await show(dir);
    expect(codes()).toContain("workspace.yaml-syntax");
    const found = [...state.diagnostics.values()].flat().find((entry) => entry.code === "workspace.yaml-syntax");
    expect(found?.message).toBe("workspace.yaml cannot be parsed.");
  });

  it("shows a bad ports.caid value", async () => {
    // covers: AC-046.5
    const dir = workspace("name: Example\nports:\n  caid: 0\n");
    await show(dir);
    expect(codes()).toContain("ports.caid");
    const found = [...state.diagnostics.values()].flat().find((entry) => entry.code === "ports.caid");
    expect(found?.message).toBe("ports.caid must be a whole number from 1 to 65535.");
    expect(found?.severity).toBe(vscode.DiagnosticSeverity.Error);
  });

  it("does not read a note in the vault", async () => {
    // covers: AC-046.6
    const dir = workspace("name: Example\n", { "vault/secret.md": "COMPANY_SECRET_TOKEN: do-not-read\n" });
    state.reads.length = 0;
    await show(dir);
    const paths = state.reads.map((path) => path.replaceAll("\\", "/"));
    expect(paths.some((path) => path.endsWith("/workspace.yaml"))).toBe(true);
    expect(paths.some((path) => path.includes("/vault/"))).toBe(false);
    expect(JSON.stringify([...state.diagnostics.values()])).not.toContain("COMPANY_SECRET_TOKEN");
    state.reads.length = 0;
    state.onSave?.({ uri: { fsPath: join(dir, "vault", "secret.md") } });
    const later = state.reads.map((path) => path.replaceAll("\\", "/"));
    expect(later.some((path) => path.includes("/vault/"))).toBe(false);
  });

  it("says no workspace when no folder is open", async () => {
    // covers: AC-046.7
    const item = await show();
    expect(item.text).toBe("CAI: no workspace");
    expect(item.tooltip).toBe("Open a folder with a workspace.yaml file.");
    expect(state.diagnostics.size).toBe(0);
  });

  it("returns the open folder when GET /workspace returns 200", async () => {
    const fetchMock = vi.fn(async () => ({ status: 200, body: { cancel: async () => undefined } }));
    vi.stubGlobal("fetch", fetchMock);
    const dir = workspace("name: cai-vault\n");
    session(dir, process.pid, 7421);
    const found = await connectedWorkspace([dir]);
    expect(found).toEqual({ name: basename(dir), path: resolve(dir) });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("stays disconnected when caid does not answer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ status: 500, body: { cancel: async () => undefined } })));
    const dir = workspace("name: cai-vault\n");
    session(dir, process.pid, 7421);
    expect(await connectedWorkspace([dir])).toBeUndefined();
  });

  it("uses a running caid when no folder is open", async () => {
    const fetchMock = vi.fn(async () => ({ status: 200, body: { cancel: async () => undefined } }));
    vi.stubGlobal("fetch", fetchMock);
    const dir = workspace("name: Example\n");
    session(dir, process.pid, 9);
    state.commands = [`node cli/main.ts serve ${dir}`];
    const item = await show();
    expect(item.text).toBe("CAI: Example · caid running");
    expect(item.text).not.toContain("abc123token");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("keeps an open workspace folder ahead of a running caid", async () => {
    const fetchMock = vi.fn(async () => ({ status: 200, body: { cancel: async () => undefined } }));
    vi.stubGlobal("fetch", fetchMock);
    const openDir = workspace("name: OpenFolder\n");
    const served = workspace("name: Served\n");
    session(served, process.pid, 9);
    state.commands = [`node cli/main.ts serve ${served}`];
    const item = await show(openDir);
    expect(item.text).toBe("CAI: OpenFolder · caid unreachable");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses American spelling in the default text", async () => {
    // covers: AC-046.8
    const closed = await show();
    expect(closed.text).toBe("CAI: no workspace");
    expect(closed.text).not.toMatch(BRITISH);
    expect(closed.tooltip).not.toMatch(BRITISH);
    const down = await show(workspace("name: Example\n"));
    expect(down.text).toBe("CAI: Example · caid unreachable");
    expect(down.tooltip).not.toMatch(BRITISH);
    const hosted = await show(workspace("name: Example\nembedding:\n  provider: openai\n"));
    expect(hosted.text).toBe("CAI: Example · caid unreachable · hosted provider");
    expect(hosted.text).not.toMatch(BRITISH);
  });

  it("opens service actions from the status item", async () => {
    // covers: AC-046.9 AC-048.10
    const item = await show(workspace("name: Example\n"));
    expect(item.command).toBe("cai.serviceActions");
    expect(item.name).toBe("CAI");
    expect(item.accessibilityInformation?.label).toBe(item.text);
  });

  it("names the other workspace and does not stop it", async () => {
    // covers: AC-048.12
    const ours = workspace("name: Example\n");
    const other = workspace("name: OtherCo\n");
    session(other, process.pid, 7421);
    const before = readFileSync(join(other, ".state", "caid.json"), "utf8");
    state.commands = [`node cli/main.ts serve --workspace ${other}`];
    const item = await show(ours);
    expect(item.text).toBe("CAI: Example · caid serves OtherCo");
    expect(item.tooltip).toContain("OtherCo");
    expect(item.tooltip).toContain("Use this folder");
    expect(readFileSync(join(other, ".state", "caid.json"), "utf8")).toBe(before);
  });
});
