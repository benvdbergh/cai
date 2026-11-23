// 07 · Assumption A4: ports 7421 and 11434 are defaults and changeable in workspace.yaml
// (ports.caid, ports.embedding). The embedding half is FEAT-019.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CaidClient, operation } from "../api/index.ts";
import { DEFAULT_EMBEDDING_PORT } from "../embed/index.ts";
import { startFakeRuntime } from "../embed/fake-runtime.ts";
import { DEFAULT_PORT, readWorkspace, startCaid } from "./index.ts";

const FIXTURE = join(process.cwd(), "tests/fixtures/kestrel-bay-ferries");
const temps: string[] = [];
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true });
});

const freePort = () =>
  new Promise<number>((ok) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => ok(port));
    });
  });

describe("A4: the caid port", () => {
  it("defaults to 7421 and follows ports.caid in workspace.yaml", async () => {
    expect(DEFAULT_PORT).toBe(7421);
    const dir = mkdtempSync(join(tmpdir(), "cai-ports-"));
    temps.push(dir);
    cpSync(join(FIXTURE, "model"), join(dir, "model"), { recursive: true });
    const port = await freePort();
    writeFileSync(join(dir, "workspace.yaml"), `name: ports\nports:\n  caid: ${port}\n`);
    const caid = await startCaid(dir, { store: { dimensions: 4, bufferPoolBytes: 64 * 1024 * 1024 }, dailyBackups: false, dailyPriority: false, ingestOnStart: false });
    try {
      expect(caid.port).toBe(port);
      expect(JSON.parse(readFileSync(caid.sessionFile, "utf8")).port).toBe(port);
    } finally {
      await caid.stop();
    }
  });

  it("AC-019.5: the embedding port defaults to 11434 and caid embeds through ports.embedding", async () => {
    expect(DEFAULT_EMBEDDING_PORT).toBe(11434);
    const dir = mkdtempSync(join(tmpdir(), "cai-ports-"));
    temps.push(dir);
    cpSync(join(FIXTURE, "model"), join(dir, "model"), { recursive: true });
    writeFileSync(join(dir, "workspace.yaml"), "name: ports\n");
    expect(readWorkspace(dir).embedding.port).toBe(11434);

    // A few notes are enough to show where the requests go; 04 · Embedding batches 16 chunks.
    mkdirSync(join(dir, "vault"));
    const sections = Array.from({ length: 20 }, (_, i) => `## Section ${i + 1}\n\nBerth ${i + 1} at the ferry terminal.`).join("\n\n");
    writeFileSync(join(dir, "vault", "terminal.md"), `---\ntitle: Terminal\nnote_kind: note\nstatus: active\nsummary: The ferry terminal\n---\n\n# Terminal\n\n${sections}\n`);
    const runtime = await startFakeRuntime({ dimensions: 4 });
    try {
      writeFileSync(join(dir, "workspace.yaml"), `name: ports\nconnectors:\n  vault:\n    root: vault\nports:\n  embedding: ${runtime.port}\nembedding:\n  dimensions: 4\n`);
      expect(readWorkspace(dir).embedding.port).toBe(runtime.port);
      const caid = await startCaid(dir, { port: 0, store: { bufferPoolBytes: 64 * 1024 * 1024 }, dailyBackups: false, dailyPriority: false });
      try {
        const report = await caid.ingesting();
        const last = await new CaidClient({ workspace: dir }).call(operation("ingest.last"));
        expect((last.body as { ingest: { error?: string } }).ingest.error).toBeUndefined();
        expect(report?.embedded).toBe(true);
        expect(report?.findings.filter((f) => f.rule === "embedding.unavailable")).toEqual([]);
        expect(runtime.requests.length).toBeGreaterThan(0);
        // 04 · Embedding: chunks go in batches of at most 16.
        expect(Math.max(...runtime.requests.map((r) => r.input.length))).toBe(16);
      } finally {
        await caid.stop();
      }
    } finally {
      await runtime.close();
    }
  });
});
