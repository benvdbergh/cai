// Adapt classifyNote to the plan ClassifyFn (FEAT-024 called from FEAT-023).
// The result fields are domain, confidence, method, ambiguous and evidence.
import { existsSync, readFileSync } from "node:fs";
import { readWorkspaceDoc, workspaceFile } from "../../config/index.ts";
import type { ModelLoadResult } from "../../model/load.ts";
import { classifyNote, readClassifySettings, type ClassifySettings } from "../classify/index.ts";
import { parseNote } from "../parse.ts";
import type { ClassifyNote, DomainClassification } from "./types.ts";
import { workspacePathOfVaultPath } from "../../paths.ts";

function planPath(note: ClassifyNote): string {
  if (!note.workspace || !note.vaultRoot) return note.path;
  return workspacePathOfVaultPath(note.workspace, note.vaultRoot, note.path);
}

function bodyOf(note: ClassifyNote): { text: string; frontMatter: Record<string, unknown> } {
  if (!note.absolutePath) {
    const text = [note.title, note.summary ?? ""].filter((part) => part !== "").join("\n");
    return { text, frontMatter: note.front_matter ?? {} };
  }
  const parsed = parseNote(note.path, readFileSync(note.absolutePath, "utf8"));
  const text = parsed.sections.map((section) => section.text).filter((part) => part !== "").join("\n");
  return { text, frontMatter: parsed.front_matter ?? note.front_matter ?? {} };
}

function settingsOf(workspace: string | undefined): Partial<ClassifySettings> | undefined {
  if (!workspace || !existsSync(workspaceFile(workspace))) return undefined;
  return readClassifySettings(readWorkspaceDoc(workspace));
}

/** Production plan classifier. Tests that want the folder fallback pass `defaultClassify`. */
export function classifyNoteForPlan(note: ClassifyNote, model: ModelLoadResult): DomainClassification {
  const result = classifyNote({ path: planPath(note), ...bodyOf(note) }, model, settingsOf(note.workspace));
  return {
    domain: result.domain,
    confidence: result.confidence,
    method: result.method,
    ambiguous: result.ambiguous,
    evidence: result.evidence,
  };
}
