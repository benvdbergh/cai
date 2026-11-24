// covers: AC-033.2
// A8: one-shot `cai ingest run` applies `ranking.*` from workspace.yaml.
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadModel } from "../engine/model/load.ts";
import { computePriority, DEFAULT_RANKING } from "../engine/search/index.ts";
import { openStore, type Store } from "../engine/store/index.ts";
import { run } from "./commands.ts";

const AGE_MS = 40 * 24 * 60 * 60 * 1000;
const CUSTOM = { ...DEFAULT_RANKING.core, half_life_days: 10, floor: 0.05 };

const temps: string[] = [];
const stores: Store[] = [];
afterEach(async () => {
  for (const store of stores.splice(0)) await store.close().catch(() => undefined);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("AC-033.2 one-shot ranking (A8)", () => {
  it("stores priority from ranking.core in workspace.yaml", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cai-a8-"));
    temps.push(dir);
    mkdirSync(join(dir, "model"));
    mkdirSync(join(dir, "vault", "systems"), { recursive: true });
    writeFileSync(
      join(dir, "workspace.yaml"),
      "name: rank-test\nbackup:\n  daily: false\nembedding:\n  provider: none\nranking:\n  core:\n    half_life_days: 10\n    floor: 0.05\n",
    );
    writeFileSync(join(dir, "model", "domains.yaml"), "- id: systems\n  root: vault/systems\n");
    writeFileSync(join(dir, "model", "types.yaml"), "- name: App\n  prefix: AP\n  domain: systems\n");
    writeFileSync(join(dir, "model", "relations.yaml"), "[]\n");
    const note = join(dir, "vault", "systems", "a.md");
    writeFileSync(note, "---\ntitle: Alpha\nnote_kind: note\nstatus: active\nsummary: Alpha summary\n---\n\n# Alpha\n\nquayside crane\n");
    const old = new Date(Date.now() - AGE_MS);
    utimesSync(note, old, old);

    const out: string[] = [];
    const err: string[] = [];
    const code = await run(["ingest", "run", "--workspace", dir], { out: (l) => out.push(l), err: (l) => err.push(l) });
    expect([code, err.join("\n"), out.join("\n")]).toEqual([0, "", expect.stringMatching(/1 added/)]);

    const store = await openStore(dir, loadModel(dir), { bufferPoolBytes: 64 * 1024 * 1024 });
    stores.push(store);
    const stored = (await store.graph.findNodes({})).find((n) => n.kind === "note");
    expect(stored).toBeDefined();
    const now = new Date();
    const fromFile = computePriority(stored!, { ...DEFAULT_RANKING, core: CUSTOM }, now);
    const fromDefault = computePriority(stored!, DEFAULT_RANKING, now);
    expect(stored!.priority).toBeCloseTo(fromFile, 3);
    expect(Math.abs((stored!.priority ?? 0) - fromDefault)).toBeGreaterThan(0.3);
  }, 60_000);
});
