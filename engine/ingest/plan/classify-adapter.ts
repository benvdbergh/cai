// Adapt classifyNote to the plan ClassifyFn (FEAT-024 called from FEAT-023).
// The result fields are domain, confidence, method, ambiguous and evidence.
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { parse } from "yaml";
import type { ModelLoadResult } from "../../model/load.ts";
import { classifyNote, readClassifySettings, type ClassifySettings } from "../classify/index.ts";
import { parseNote } from "../parse.ts";
import type { ClassifyNote, DomainClassification } from "./types.ts";

function planPath(note: ClassifyNote): string {
  if (!note.workspace || !note.vaultRoot) return note.path;
  const rel = relative(resolve(note.workspace), resolve(note.vaultRoot)).replaceAll("\\", "/");
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) return note.path;
  const prefix = rel.replace(/\/$/, "");
  return note.path === "" ? prefix : `${prefix}/${note.path}`;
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
  if (!workspace) return undefined;
  const file = join(workspace, "workspace.yaml");
  if (!existsSync(file)) return undefined;
  return readClassifySettings(parse(readFileSync(file, "utf8")));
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
