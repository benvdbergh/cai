// Take or restore a graph backup one-shot, until the operational CLI exists (FEAT-009).
// Usage: npm run backup -- <workspace folder>
//        npm run restore -- <workspace folder> [<backup folder name or path>]
import { loadModel } from "../model/load.ts";
import { openStore, StoreError } from "../store/index.ts";
import { readBackupSettings, restoreBackup, takeBackup } from "./index.ts";

const [command, dir, which] = process.argv.slice(2);
if ((command !== "backup" && command !== "restore") || !dir) {
  console.error("Usage: npm run backup -- <workspace folder>\n       npm run restore -- <workspace folder> [<backup>]");
  process.exit(2);
}

try {
  const settings = readBackupSettings(dir);
  const model = loadModel(dir);
  if (command === "backup") {
    const store = await openStore(dir, model);
    try {
      const b = await takeBackup(store, settings, "manual");
      console.log(`Backed up ${b.nodes} nodes, ${b.edges} edges and ${b.chunks} chunks to ${b.path}.`);
    } finally {
      await store.close();
    }
  } else {
    const { path, manifest: m } = await restoreBackup(dir, model, which);
    console.log(`Restored ${m.nodes} nodes, ${m.edges} edges and ${m.chunks} chunks from ${path} (taken ${m.created_at}). The replaced database is in .state/db.replaced.`);
  }
} catch (e) {
  const locked = e instanceof StoreError && e.code === "locked";
  console.error(
    locked
      ? `${e.message} ${command === "backup" ? "Ask the running caid with POST /graph/backup, or stop it first." : "Stop caid before restoring."}`
      : `The ${command} did not complete: ${(e as Error).message}`,
  );
  process.exit(1);
}
