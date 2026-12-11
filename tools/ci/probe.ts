// Temporary CI probe: times the operations the database tests repeat.
import lbug from "@ladybugdb/core";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

const t = async (label: string, n: number, fn: () => unknown) => {
  const s = performance.now();
  for (let i = 0; i < n; i++) await fn();
  const ms = (performance.now() - s) / n;
  console.log(`${label.padEnd(40)} ${ms.toFixed(1)} ms${n > 1 ? ` (avg of ${n})` : ""}`);
};
const q = async (c: any, s: string) => { const r = await c.query(s); (Array.isArray(r) ? r : [r]).forEach((x: any) => x.close()); };
console.log("tmpdir", tmpdir());
await t("mkdtemp + write 20 files + rm", 20, () => {
  const d = mkdtempSync(join(tmpdir(), "probe-"));
  for (let i = 0; i < 20; i++) writeFileSync(join(d, `f${i}.md`), "# x\n".repeat(50));
  rmSync(d, { recursive: true, force: true });
});
await t("spawn node -e 0", 5, () => spawnSync(process.execPath, ["-e", "0"]));
await t("git --version", 10, () => execFileSync("git", ["--version"]));
for (let round = 1; round <= 3; round++) {
  const d = mkdtempSync(join(tmpdir(), "probe-db-"));
  let db: any, c: any;
  await t(`[${round}] new Database (64MB pool)`, 1, () => { db = new lbug.Database(join(d, "db"), 64 * 1024 * 1024); c = new lbug.Connection(db); });
  await t(`[${round}] INSTALL vector`, 1, () => q(c, "INSTALL vector"));
  await t(`[${round}] LOAD vector`, 1, () => q(c, "LOAD EXTENSION vector"));
  await t(`[${round}] INSTALL fts`, 1, () => q(c, "INSTALL fts"));
  await t(`[${round}] LOAD fts`, 1, () => q(c, "LOAD EXTENSION fts"));
  await t(`[${round}] CREATE NODE TABLE`, 5, async () => q(c, `CREATE NODE TABLE IF NOT EXISTS T${Math.random().toString(36).slice(2)}(id STRING, PRIMARY KEY(id))`));
  await q(c, "CREATE NODE TABLE N(id STRING, body STRING, PRIMARY KEY(id))");
  let i = 0;
  await t(`[${round}] single-row write (auto-commit)`, 100, () => q(c, `CREATE (:N {id: 'n${i++}', body: 'hello'})`));
  await t(`[${round}] 100 rows in one transaction`, 1, async () => { await q(c, "BEGIN TRANSACTION"); for (let k = 0; k < 100; k++) await q(c, `CREATE (:N {id: 'm${k}', body: 'x'})`); await q(c, "COMMIT"); });
  await t(`[${round}] read query`, 50, () => q(c, "MATCH (n:N) RETURN count(n)"));
  await t(`[${round}] close`, 1, async () => { await c.close(); await db.close(); });
  await t(`[${round}] rm db dir`, 1, () => rmSync(d, { recursive: true, force: true }));
}
