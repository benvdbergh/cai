// Default domain classifier for cold start (FEAT-023).
// A path under a domain root proposes that domain. Any other path stays ambiguous.
// The real classifier is another task. Do not add engine/ingest/classify/.
import type { Domain, ModelLoadResult } from "../../model/load.ts";
import type { ClassifyNote, DomainClassification } from "./types.ts";
import { domainRootOnDisk, isUnder, normalizeRoot, vaultPrefix } from "../../paths.ts";

const FOLDER_METHOD = "folder";
const FOLDER_CONFIDENCE = 0.5;

export { domainRootOnDisk, vaultPrefix } from "../../paths.ts";

function underDomain(note: ClassifyNote, domain: Domain): boolean {
  if (note.absolutePath && note.vaultRoot && note.workspace) {
    return isUnder(domainRootOnDisk(domain.root, note.vaultRoot, note.workspace), note.absolutePath);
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
    const depth = normalizeRoot(domain.root).split("/").filter((part) => part !== "").length;
    if (!best || depth > best.depth) best = { id: domain.id, depth, root: domain.root };
  }
  if (!best) return { domain: null, confidence: 0, method: FOLDER_METHOD, ambiguous: true, evidence: [] };
  return { domain: best.id, confidence: FOLDER_CONFIDENCE, method: FOLDER_METHOD, ambiguous: false, evidence: [best.root] };
}
