// Spike for 07 · Assumption A2: does LadybugDB give us typed tables, relationship
// tables spanning several node tables, a vector index with filtered search, a
// full-text index, and an export/import round trip that keeps the indexes?
//
// Not part of the engine. Run (lbug is not a project dependency yet):
//   npm install --no-save lbug@0.14.3
//   LBUG_EXT_DIR=<folder with vector/ and fts/ extension builds> node tools/spikes/ladybug/a2-check.mjs
// Without LBUG_EXT_DIR the script uses INSTALL, which downloads the extensions
// from the vendor's extension server.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import lbug from "@ladybugdb/core";

const work = mkdtempSync(join(tmpdir(), "lbug-a2-"));
const extDir = process.env.LBUG_EXT_DIR;
const results = [];

async function open(dir) {
  const conn = new lbug.Connection(new lbug.Database(dir));
  for (const ext of ["vector", "fts"]) {
    if (extDir) await run(conn, `LOAD EXTENSION '${join(extDir, ext, "build", `lib${ext}.lbug_extension`).replaceAll("\\", "/")}'`);
    else { await run(conn, `INSTALL ${ext}`); await run(conn, `LOAD EXTENSION ${ext}`); }
  }
  return conn;
}

async function run(conn, cypher) {
  const res = await conn.query(cypher);
  const all = Array.isArray(res) ? await Promise.all(res.map((r) => r.getAll())) : await res.getAll();
  return all;
}

async function check(name, fn) {
  try { const ok = await fn(); results.push([ok ? "PASS" : "FAIL", name]); }
  catch (e) { results.push(["FAIL", `${name}: ${String(e?.message ?? e).slice(0, 160)}`]); }
}

const ids = (rows) => rows.map((r) => r["node.id"]).join(",");

const c = await open(join(work, "db"));
for (const t of ["Module", "Squad", "Service"]) await run(c, `CREATE NODE TABLE ${t}(id STRING PRIMARY KEY, title STRING, domain STRING, emb FLOAT[4])`);
await check("relationship table spans several node tables", async () => {
  await run(c, "CREATE REL TABLE BUILT_BY(FROM Module TO Squad, FROM Service TO Squad, confidence DOUBLE)");
  await run(c, "CREATE (:Module {id:'M1', title:'Sample tracking module', domain:'product', emb:[1,0,0,0]})");
  await run(c, "CREATE (:Module {id:'M2', title:'Billing and invoices module', domain:'product', emb:[0.9,0.1,0,0]})");
  await run(c, "CREATE (:Service {id:'S1', title:'Sample tracking API service', domain:'platform', emb:[0.95,0,0.05,0]})");
  await run(c, "CREATE (:Squad {id:'Q1', title:'Tracking squad', domain:'squads', emb:[0,1,0,0]})");
  await run(c, "MATCH (m:Module {id:'M1'}),(s:Squad {id:'Q1'}) CREATE (m)-[:BUILT_BY {confidence:0.9}]->(s)");
  await run(c, "MATCH (m:Service {id:'S1'}),(s:Squad {id:'Q1'}) CREATE (m)-[:BUILT_BY {confidence:0.6}]->(s)");
  return (await run(c, "MATCH (a)-[:BUILT_BY]->(:Squad) RETURN a.id")).length === 2;
});
await check("vector index: nearest neighbours", async () => {
  await run(c, "CALL CREATE_VECTOR_INDEX('Module','mod_emb','emb')");
  return ids(await run(c, "CALL QUERY_VECTOR_INDEX('Module','mod_emb',[1,0,0,0],2) RETURN node.id, distance ORDER BY distance")) === "M1,M2";
});
await check("vector index: filtered search through a projected graph", async () => {
  await run(c, "CALL PROJECT_GRAPH('billing', {'Module': 'n.title CONTAINS \"Billing\"'}, [])");
  return ids(await run(c, "CALL QUERY_VECTOR_INDEX('billing','mod_emb',[1,0,0,0],2) RETURN node.id, distance")) === "M2";
});
await check("full-text index: ranked keyword search", async () => {
  await run(c, "CALL CREATE_FTS_INDEX('Module','mod_fts',['title'])");
  return ids(await run(c, "CALL QUERY_FTS_INDEX('Module','mod_fts','tracking') RETURN node.id, score")) === "M1";
});
await check("both indexes follow later inserts", async () => {
  await run(c, "CREATE (:Module {id:'M3', title:'Tracking dashboards module', domain:'product', emb:[0.99,0.01,0,0]})");
  const v = ids(await run(c, "CALL QUERY_VECTOR_INDEX('Module','mod_emb',[1,0,0,0],3) RETURN node.id, distance ORDER BY distance"));
  const f = (await run(c, "CALL QUERY_FTS_INDEX('Module','mod_fts','tracking') RETURN node.id")).length;
  return v === "M1,M3,M2" && f === 2;
});
await check("export and import keep data and both indexes", async () => {
  await run(c, `EXPORT DATABASE '${join(work, "backup").replaceAll("\\", "/")}'`);
  const r = await open(join(work, "restored"));
  await run(r, `IMPORT DATABASE '${join(work, "backup").replaceAll("\\", "/")}'`);
  const edges = (await run(r, "MATCH ()-[:BUILT_BY]->() RETURN 1")).length;
  const v = ids(await run(r, "CALL QUERY_VECTOR_INDEX('Module','mod_emb',[1,0,0,0],3) RETURN node.id, distance ORDER BY distance"));
  const f = (await run(r, "CALL QUERY_FTS_INDEX('Module','mod_fts','tracking') RETURN node.id")).length;
  return edges === 2 && v === "M1,M3,M2" && f === 2;
});

for (const [status, name] of results) console.log(`${status}  ${name}`);
rmSync(work, { recursive: true, force: true });
process.exitCode = results.every(([s]) => s === "PASS") ? 0 : 1;
