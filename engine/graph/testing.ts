// Test workspace for the graph semantics tests (FEAT-010 to FEAT-012). Not used at runtime.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadModel, type ModelLoadResult } from "../model/load.ts";
import { type NodeInput, openStore, type Store } from "../store/index.ts";

export const DIM = 4;
export const STORE_OPTIONS = { dimensions: DIM, bufferPoolBytes: 256 * 1024 * 1024 };

export const DOMAINS = `
- id: org
  root: vault/org
  hierarchy_relation: REPORTS_INTO
- id: systems
  root: vault/systems
- id: processes
  root: vault/processes
- id: data
  root: vault/data
`;
export const TYPES = `
- name: Team
  prefix: TM
  domain: org
  label: Team
- name: App
  prefix: AP
  domain: systems
  label: Application
  properties:
    vendor: { type: string }
- name: Process
  prefix: PR
  domain: processes
  label: Process
- name: DataObject
  prefix: DO
  domain: data
  label: Business object
`;
export const RELATIONS = `
- type: OWNED_BY
  from: [Process, App]
  to: [Team]
  cardinality: one
  vocabulary: assignment
  inverse: true
- type: RUNS_ON
  from: [Process]
  to: [App]
  cardinality: many
  vocabulary: serving
  inverse: true
- type: USES
  from: [Process]
  to: [DataObject]
  cardinality: many
  vocabulary: access
- type: REPORTS_INTO
  from: [Team]
  to: [Team]
  cardinality: many
  vocabulary: composition
- type: TRIGGERS
  from: [Process]
  to: [Process]
  cardinality: many
  vocabulary: triggering
- type: MENTIONS
  from: [Process]
  to: [App]
  cardinality: many
`;

export interface TestGraph {
  dir: string;
  model: ModelLoadResult;
  store: Store;
  cleanup(): Promise<void>;
}

/** A workspace folder with the test model and `workspace.yaml`. */
export function testWorkspace(workspaceYaml = "name: graph-test\n"): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-graph-"));
  mkdirSync(join(dir, "model"));
  writeFileSync(join(dir, "model", "domains.yaml"), DOMAINS);
  writeFileSync(join(dir, "model", "types.yaml"), TYPES);
  writeFileSync(join(dir, "model", "relations.yaml"), RELATIONS);
  writeFileSync(join(dir, "workspace.yaml"), workspaceYaml);
  return dir;
}

export async function openTestGraph(): Promise<TestGraph> {
  const dir = testWorkspace();
  const model = loadModel(dir);
  const store = await openStore(dir, model, STORE_OPTIONS);
  return {
    dir,
    model,
    store,
    async cleanup() {
      await store.close().catch(() => undefined);
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

const TYPE_OF: Record<string, string> = { TM: "Team", AP: "App", PR: "Process", DO: "DataObject" };

/** Write core entities by ID (the prefix picks the type), baseline unless `target`. */
export async function entities(store: Store, ids: string[], over: Partial<NodeInput> = {}): Promise<void> {
  for (const id of ids) {
    await store.graph.writeNode({ id, kind: "entity", layer: "core", type: TYPE_OF[id.split("-")[0]!]!, state: "baseline", title: id, status: "active", ...over });
  }
}
