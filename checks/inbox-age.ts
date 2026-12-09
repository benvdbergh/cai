// Inbox age (01 · Health checks; 00 · What success looks like: no file waits in an inbox longer
// than 7 days). Every file in a watched folder that was not ignored by decision is measured.
import { lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ageInDays, nodeTarget } from "../engine/health/context.ts";
import type { HealthCheckDef, Problem, Subject } from "../engine/health/types.ts";
import { watchFoldersFrom } from "../engine/ingest/inbox/index.ts";

function files(abs: string, rel: string, out: { path: string; mtime: Date }[]): void {
  let entries;
  try {
    entries = readdirSync(abs, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const childAbs = join(abs, entry.name);
    const childRel = `${rel}/${entry.name}`;
    const info = lstatSync(childAbs);
    if (info.isSymbolicLink()) continue;
    if (info.isDirectory()) files(childAbs, childRel, out);
    else if (info.isFile()) out.push({ path: childRel, mtime: info.mtime });
  }
}

export const inboxAge: HealthCheckDef = {
  id: "inbox-age",
  title: "Inbox age",
  detail: "Files in a watched folder with no decision, older than the inbox limit.",
  group: "coverage",
  defaults: { warn: 100, fail: 90 },
  run(ctx) {
    if (!ctx.vaultRoot) return { subjects: [], problems: [] };
    let folders: string[];
    try {
      folders = watchFoldersFrom(ctx.workspace);
    } catch {
      return { subjects: [], problems: [] };
    }
    const byPath = new Map(ctx.notes.map((n) => [n.path, n]));
    const found: { path: string; mtime: Date }[] = [];
    for (const folder of folders) files(join(ctx.vaultRoot, ...folder.split("/")), folder, found);
    const subjects: Subject[] = [];
    const problems: Problem[] = [];
    for (const f of found) {
      const note = byPath.get(f.path);
      if (note?.ignored) continue;
      subjects.push({ key: f.path, domain: null });
      // Waiting starts when ingest first saw the file, else at its last change.
      const age = ageInDays(note?.node.created_at ?? f.mtime.toISOString(), ctx.now) ?? 0;
      if (age > ctx.settings.inboxMaxDays) {
        problems.push({ key: f.path, text: `${f.path} has waited ${Math.floor(age)} days with no decision.`, target: note ? nodeTarget(note.node.id) : null });
      }
    }
    return { subjects, problems };
  },
};
