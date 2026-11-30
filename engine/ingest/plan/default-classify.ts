// Default domain classifier for cold start (FEAT-023).
// A path under a domain root proposes that domain. Any other path stays ambiguous.
// The real classifier is another task. Do not add engine/ingest/classify/.
import { isAbsolute, relative, resolve, sep } from "node:path";
import type { Domain, ModelLoadResult } from "../../model/load.ts";
import type { ClassifyNote, DomainClassification } from "./types.ts";

const FOLDER_METHOD = "folder";
const FOLDER_CONFIDENCE = 0.5;

function norm(declared: string): string {
  return declared.replaceAll("\\", "/").replace(/^\.\/+/, "").replace(/\/+$/, "");
}

/**
 * Vault-relative prefix of a domain root declared as `vault` or `vault/...`.
 * A root `vault/org` matches the vault path `org/...` even when the vault folder has another name.
 * An absolute root returns null.
 */
export function vaultPrefix(declared: string): string | null {
  const root = norm(declared);
  if (root === "vault") return "";
  if (root.startsWith("vault/")) return root.slice("vault/".length);
  if (isAbsolute(declared)) return null;
  return root;
}

/** Absolute folder of a declared domain root (same rule as ingestion). */
export function domainRootOnDisk(declared: string, vaultRoot: string, workspace: string): string {
  const root = norm(declared);
  if (root === "vault" || root.startsWith("vault/")) {
    const rest = root === "vault" ? "" : root.slice("vault/".length);
    const parts = rest.split("/").filter((part) => part !== "" && part !== ".");
    return parts.length === 0 ? resolve(vaultRoot) : resolve(vaultRoot, ...parts);
  }
  return isAbsolute(declared) ? resolve(declared) : resolve(workspace, declared);
}

/** True when `file` is `root` or inside it. A path on another drive is not inside. */
export function fileIsUnder(root: string, file: string): boolean {
  const abs = resolve(file);
  const base = resolve(root);
  const rel = relative(base, abs);
  return rel === "" || (!isAbsolute(rel) && !rel.split(sep).includes("..") && resolve(base, rel) === abs);
}

function underDomain(note: ClassifyNote, domain: Domain): boolean {
  if (note.absolutePath && note.vaultRoot && note.workspace) {
    return fileIsUnder(domainRootOnDisk(domain.root, note.vaultRoot, note.workspace), note.absolutePath);
  }
  const prefix = vaultPrefix(domain.root);
  if (prefix === null) return false;
  return prefix === "" || note.path === prefix || note.path.startsWith(`${prefix}/`);
}

/**
 * Propose a domain from the note's folder.
 * A path under a domain root returns that domain, confidence 0.5 and method "folder".
 * Any other path returns domain null, ambiguous true and confidence 0.
 * The deepest declared root wins when more than one root contains the file.
 */
export function defaultClassify(note: ClassifyNote, model: ModelLoadResult): DomainClassification {
  let best: { id: string; depth: number; root: string } | undefined;
  for (const domain of model.domains) {
    if (!underDomain(note, domain)) continue;
    const depth = norm(domain.root).split("/").filter((part) => part !== "").length;
    if (!best || depth > best.depth) best = { id: domain.id, depth, root: domain.root };
  }
  if (!best) return { domain: null, confidence: 0, method: FOLDER_METHOD, ambiguous: true, evidence: [] };
  return { domain: best.id, confidence: FOLDER_CONFIDENCE, method: FOLDER_METHOD, ambiguous: false, evidence: [best.root] };
}
