// 07 · Assumption A4: port 7421 is a default and changeable in workspace.yaml (ports.caid).
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_PORT, startCaid } from "./index.ts";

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
    const caid = await startCaid(dir, { store: { dimensions: 4, bufferPoolBytes: 64 * 1024 * 1024 }, dailyBackups: false, ingestOnStart: false });
    try {
      expect(caid.port).toBe(port);
      expect(JSON.parse(readFileSync(caid.sessionFile, "utf8")).port).toBe(port);
    } finally {
      await caid.stop();
    }
  });
});
