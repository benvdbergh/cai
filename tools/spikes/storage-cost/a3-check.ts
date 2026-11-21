// Spike for 07 · Assumption A3 (not engine code): what keeping the generic tables in step with the
// typed tables costs. A core entity is written to its typed table and the generic Node table in
// one transaction; a working item has no typed table and is written to Node only, so the two
// write paths differ by exactly the typed row. Same for core edges (typed + Edge) and working edges.
// Usage: node tools/spikes/storage-cost/a3-check.ts [count]
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cpSync } from "node:fs";
import { loadModel } from "../../../engine/model/load.ts";
import { openStore } from "../../../engine/store/index.ts";

const N = Number(process.argv[2] ?? 1000);
const ws = mkdtempSync(join(tmpdir(), "cai-a3-"));
try {
  cpSync(join(process.cwd(), "tests/fixtures/kestrel-bay-ferries/model"), join(ws, "model"), { recursive: true });
  const model = loadModel(ws);
  const type = model.types[0]!;
  const rel = model.relations.find((r) => r.from.includes(type.name) && r.to.includes(type.name));
  const store = await openStore(ws, model, { bufferPoolBytes: 512 * 1024 * 1024 });
  const id = (p: string, i: number) => `${p}-${i.toString(16).padStart(8, "0")}-0000`;
  const time = async (label: string, fn: (i: number) => Promise<void>) => {
    const t = performance.now();
    for (let i = 0; i < N; i++) await fn(i);
    const ms = performance.now() - t;
    console.log(`${label}: ${(ms / N).toFixed(2)} ms each (${N} in ${Math.round(ms)} ms)`);
    return ms / N;
  };
  const core = await time("core entity (typed + generic row)", (i) =>
    store.graph.writeNode({ id: id(type.prefix, i), kind: "entity", layer: "core", type: type.name, title: `Entity ${i}`, summary: "s" }),
  );
  const working = await time("working item (generic row only)", (i) => store.graph.writeNode({ id: id("MEM", i), kind: "entity", layer: "working", title: `Item ${i}`, summary: "s" }));
  console.log(`typed row overhead per node: ${(core - working).toFixed(2)} ms (${Math.round(((core - working) / working) * 100)}%)`);
  if (rel) {
    const ce = await time(`core edge ${rel.type} (typed + generic row)`, (i) =>
      store.graph.writeEdge({ id: id("EDG", i), type: rel.type, from: id(type.prefix, i), to: id(type.prefix, (i + 1) % N), layer: "core" }),
    );
    const we = await time("working edge (generic row only)", (i) =>
      store.graph.writeEdge({ id: id("EDG", N + i), type: "relates to", from: id("MEM", i), to: id("MEM", (i + 1) % N), layer: "working" }),
    );
    console.log(`typed row overhead per edge: ${(ce - we).toFixed(2)} ms (${Math.round(((ce - we) / we) * 100)}%)`);
  }
  await store.close();
} finally {
  rmSync(ws, { recursive: true, force: true });
}
