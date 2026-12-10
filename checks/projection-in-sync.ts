// Projection in sync (01 · Health checks; FEAT-003). Every typed row has a generic row with the
// same id and the same key columns, and the other way round. The two are written in one
// transaction (04 · Transactions), so any difference is a defect: one mismatch fails the check.
import { nodeTarget } from "../engine/health/context.ts";
import type { HealthCheckDef, Problem, Subject } from "../engine/health/types.ts";
import { ident } from "../engine/store/schema.ts";

const s = (v: unknown) => (v === null || v === undefined ? null : String(v));

export const projectionInSync: HealthCheckDef = {
  id: "projection-in-sync",
  title: "Projection in sync",
  detail: "Generic rows that match the typed tables.",
  group: "validity",
  defaults: { warn: 100, fail: 100 },
  async run(ctx) {
    const subjects: Subject[] = [];
    const problems: Problem[] = [];
    const compare = (
      what: string,
      typed: Map<string, Record<string, string | null>>,
      generic: Map<string, Record<string, string | null>>,
      domainOf: (id: string) => string | null,
      typeOf: (id: string) => string | null,
      targetOf: (id: string) => string,
    ) => {
      for (const id of new Set([...typed.keys(), ...generic.keys()])) {
        subjects.push({ key: `${what}:${id}`, domain: domainOf(id), type: typeOf(id) });
        const t = typed.get(id);
        const g = generic.get(id);
        let text: string | undefined;
        if (!t) text = `${id} has a generic row but no ${what} row.`;
        else if (!g) text = `${id} has a ${what} row but no generic row.`;
        else {
          const differ = Object.keys(t).filter((k) => t[k] !== g[k]);
          if (differ.length > 0) text = `${id}: ${differ.join(", ")} differ between the ${what} row and the generic row.`;
        }
        if (text) problems.push({ key: `${what}:${id}`, text, target: nodeTarget(targetOf(id)) });
      }
    };

    const nodeCols = (n: object) => {
      const r = n as Record<string, unknown>;
      return { title: s(r.title), status: s(r.status), state: s(r.state), domain: s(r.domain) };
    };
    const tables: { table: string; generic: (n: (typeof ctx.nodes)[number]) => boolean }[] = [
      ...ctx.model.types.map((t) => ({ table: t.name, generic: (n: (typeof ctx.nodes)[number]) => n.kind === "entity" && n.layer === "core" && n.type === t.name })),
      { table: "Note", generic: (n) => n.kind === "note" && n.layer === "core" },
      { table: "Source", generic: (n) => n.kind === "source" && n.layer === "core" },
    ];
    for (const { table, generic } of tables) {
      const rows = await ctx.readQuery(`MATCH (n:${ident(table)}) RETURN n.id AS id, n.title AS title, n.status AS status, n.state AS state, n.domain AS domain`);
      compare(
        table,
        new Map(rows.map((r) => [String(r.id), nodeCols(r)])),
        new Map(ctx.nodes.filter(generic).map((n) => [n.id, nodeCols(n)])),
        (id) => ctx.byId.get(id)?.domain ?? null,
        () => (table === "Note" || table === "Source" ? null : table),
        (id) => id,
      );
    }

    const edgeCols = (e: object) => {
      const r = e as Record<string, unknown>;
      return { from: s(r.from), to: s(r.to), status: s(r.status), state: s(r.state), current: r.valid_to === null || r.valid_to === undefined ? "yes" : "no" };
    };
    const fromOf = new Map(ctx.edges.map((e) => [e.id, e.from]));
    for (const rel of [...ctx.model.relations.map((r) => r.type), ...(ctx.model.types.length > 0 ? ["DESCRIBES", "HAS_SOURCE"] : [])]) {
      const rows = await ctx.readQuery(
        `MATCH (a)-[e:${ident(rel)}]->(b) RETURN e.id AS id, a.id AS from, b.id AS to, e.status AS status, e.state AS state, e.valid_to AS valid_to`,
      );
      const typedFrom = new Map(rows.map((r) => [String(r.id), String(r.from)]));
      compare(
        rel,
        new Map(rows.map((r) => [String(r.id), edgeCols(r)])),
        new Map(ctx.edges.filter((e) => e.layer === "core" && e.type === rel).map((e) => [e.id, edgeCols(e)])),
        (id) => ctx.byId.get(fromOf.get(id) ?? typedFrom.get(id) ?? "")?.domain ?? null,
        () => null,
        (id) => fromOf.get(id) ?? typedFrom.get(id) ?? id,
      );
    }
    return { subjects, problems };
  },
};
