// Model files the health checks read that the model loader does not load yet (FEAT-050):
// `model/expectations.yaml` (03 · Expectations) and the saved viewpoints in `model/viewpoints/`.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { parse } from "yaml";

/** One expectation: nodes of type `for` reach at least `min` nodes of type `to` along `path`. */
export interface Expectation {
  id: string;
  for: string;
  /** Relation types, one per step, at most three. */
  path: string[];
  to: string;
  /** How many `to` nodes each `for` node needs: a count. */
  min: number;
  /** The minimum confidence of an edge that counts (FEAT-070). Absent: `minimum_confidence.expectations`, by default 0, so every current edge counts, rated or unrated. */
  min_confidence?: number;
}

/**
 * Read `model/expectations.yaml`, in the shape model proposals write (FEAT-022) and
 * `cai sync-agents` reads. Entries that are not usable are left out.
 */
export function loadExpectations(workspaceDir: string): Expectation[] {
  const file = join(workspaceDir, "model", "expectations.yaml");
  if (!existsSync(file)) return [];
  let data: unknown;
  try {
    data = parse(readFileSync(file, "utf8"));
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: Expectation[] = [];
  for (const item of data) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    if (typeof row.id !== "string" || typeof row.for !== "string" || typeof row.to !== "string") continue;
    const path = Array.isArray(row.path) ? row.path.filter((x): x is string => typeof x === "string") : typeof row.path === "string" ? [row.path] : [];
    if (path.length === 0 || path.length > 3) continue;
    const min = typeof row.min === "number" && Number.isInteger(row.min) && row.min >= 1 ? row.min : 1;
    const minConfidence = typeof row.min_confidence === "number" && row.min_confidence >= 0 && row.min_confidence <= 1 ? row.min_confidence : undefined;
    out.push({ id: row.id, for: row.for, path, to: row.to, min, ...(minConfidence !== undefined ? { min_confidence: minConfidence } : {}) });
  }
  return out;
}

export interface SavedViewpoint {
  id: string;
  /** Path relative to the workspace. */
  file: string;
  doc: unknown;
  domain: string | null;
  question: string | null;
  /** Expectation ids the viewpoint's question is measured by. */
  expectations: string[];
  error?: string;
}

/** Read the saved viewpoints, one YAML file each, in `model/viewpoints/`. */
export function loadViewpoints(workspaceDir: string): SavedViewpoint[] {
  const dir = join(workspaceDir, "model", "viewpoints");
  if (!existsSync(dir)) return [];
  const out: SavedViewpoint[] = [];
  for (const name of readdirSync(dir).sort()) {
    const ext = extname(name);
    if (ext !== ".yaml" && ext !== ".yml") continue;
    const file = `model/viewpoints/${name}`;
    const fallback = basename(name, ext);
    let doc: unknown;
    try {
      doc = parse(readFileSync(join(dir, name), "utf8"));
    } catch (e) {
      out.push({ id: fallback, file, doc: null, domain: null, question: null, expectations: [], error: (e as Error).message.split("\n")[0]! });
      continue;
    }
    const row = typeof doc === "object" && doc !== null && !Array.isArray(doc) ? (doc as Record<string, unknown>) : {};
    const str = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
    const expectations = Array.isArray(row.expectations) ? row.expectations.filter((x): x is string => typeof x === "string") : [];
    out.push({ id: str(row.id) ?? fallback, file, doc, domain: str(row.domain), question: str(row.question), expectations });
  }
  return out;
}
