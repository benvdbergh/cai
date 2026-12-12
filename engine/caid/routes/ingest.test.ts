import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ApiError } from "../../api/errors.ts";
import { AutonomyGate, readAutonomySettings } from "../../autonomy/index.ts";
import { loadModel } from "../../model/load.ts";
import { openStore, type Store } from "../../store/index.ts";
import { parseNote } from "../../ingest/parse.ts";
import { ingestPlanHandlers } from "./ingest.ts";

const OPTS = { dimensions: 4, bufferPoolBytes: 64 * 1024 * 1024 };
const temps: string[] = [];
const stores: Store[] = [];

afterEach(async () => {
  for (const store of stores.splice(0)) await store.close().catch(() => undefined);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function put(root: string, path: string, text: string): void {
  const file = join(root, ...path.split("/"));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

describe("FEAT-023 routes", () => {
  it("AC-023.5 and AC-023.6: the handler keeps the dry-run default and the user gate", async () => {
    // covers: AC-023.5
    // covers: AC-023.6
    const root = mkdtempSync(join(tmpdir(), "cai-feat023-route-"));
    temps.push(root);
    writeFileSync(join(root, "workspace.yaml"), "name: Ferry Test\n");
    mkdirSync(join(root, "model"));
    writeFileSync(join(root, "model", "domains.yaml"), "- id: systems\n  root: vault/systems\n");
    writeFileSync(join(root, "model", "types.yaml"), "- name: App\n  prefix: AP\n  domain: systems\n  label: Application\n");
    writeFileSync(join(root, "model", "relations.yaml"), "");
    put(root, "vault/systems/desk.md", "---\ntitle: Desk\n---\n\nSells tickets.\n");
    const model = loadModel(root);
    expect(model.valid).toBe(true);
    execFileSync("git", ["init", "-q", "-b", "main"], { cwd: root, stdio: "ignore" });
    execFileSync("git", ["config", "user.name", "Ferry Tester"], { cwd: root, stdio: "ignore" });
    execFileSync("git", ["config", "user.email", "tester@ferry.example"], { cwd: root, stdio: "ignore" });
    const store = await openStore(root, model, OPTS);
    stores.push(store);
    const handlers = ingestPlanHandlers({
      workspace: root,
      model,
      store,
      autonomy: new AutonomyGate(readAutonomySettings({}), join(root, ".state", "logs", "actions.jsonl")),
    });
    expect(Object.keys(handlers).sort()).toEqual(["ingest.apply", "ingest.plan", "ingest.scan"]);
    const call = (body: Record<string, unknown>, actor: "user" | "agent") =>
      handlers["ingest.apply"]!({ params: {}, query: {}, body, actor });

    const dry = (await call({}, "user")) as { applied: boolean; dry_run: boolean };
    expect(dry).toMatchObject({ applied: false, dry_run: true });
    expect(readFileSync(join(root, "vault/systems/desk.md"), "utf8")).not.toContain("entity_id");

    const agent = (await call({ dry_run: false }, "agent")) as { applied: boolean; status?: string; decision?: { class: string; level: string } };
    expect(agent).toMatchObject({ applied: false, status: "queued", decision: { class: "ingest.apply", level: "propose" } });
    expect(readFileSync(join(root, "vault/systems/desk.md"), "utf8")).not.toContain("entity_id");

    const user = (await call({ dry_run: false }, "user")) as { applied: boolean; written: string[] };
    expect(user.applied).toBe(true);
    expect(user.written).toEqual(["systems/desk.md"]);
    const parsed = parseNote("systems/desk.md", readFileSync(join(root, "vault/systems/desk.md"), "utf8"));
    expect(parsed.front_matter?.entity_id).toMatch(/^AP-[0-9a-f]{8}-[0-9a-f]{4}$/);
    expect(parsed.front_matter?.title).toBe("Desk");

    await expect(handlers["ingest.scan"]!({ params: {}, query: {}, body: { folder: ".." }, actor: "user" })).rejects.toBeInstanceOf(ApiError);
  });
});
