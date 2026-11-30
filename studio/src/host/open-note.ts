// The host opens a file for a view. This module holds the one open rule.
// A file must resolve, after realpath, inside the vault root or the model root, and must exist.
import { realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { readVaultConfig } from "../../../connectors/vault/config.ts";
import { vaultPrefix } from "../../../engine/ingest/plan/default-classify.ts";

export interface TrustedFile {
  file: string;
  /** A model file opens read-only. A vault note opens for editing. */
  readOnly: boolean;
}

function insideRoot(root: string, file: string): boolean {
  const inside = relative(root, file);
  return inside !== "" && !inside.startsWith("..") && !isAbsolute(inside);
}

function existingFile(root: string, parts: string[]): string | undefined {
  try {
    const real = realpathSync.native(resolve(root, ...parts));
    if (!insideRoot(realpathSync.native(root), real)) return undefined;
    return statSync(real).isFile() ? real : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The real file of a path a view sends, or undefined when the path leaves both roots or is not a file.
 * A vault path is vault-relative or starts with `vault/`, the same rule as a declared domain root.
 * A path that starts with `model/` names the workspace model folder.
 */
export function trustedFile(workspace: string, path: string): TrustedFile | undefined {
  if (path.includes("\0")) return undefined;
  const inVault = vaultPrefix(path);
  if (inVault === null || inVault === "") return undefined;
  try {
    const vault = existingFile(readVaultConfig(workspace).root, inVault.split("/"));
    if (vault) return { file: vault, readOnly: false };
  } catch {
    // The vault root is unreadable. The model root can still answer.
  }
  const rest = /^model\/(.+)$/.exec(path.replaceAll("\\", "/"))?.[1];
  const model = rest ? existingFile(join(workspace, "model"), rest.split("/")) : undefined;
  return model ? { file: model, readOnly: true } : undefined;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function filled(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

/** The vault path in a `GET /node/{id}` answer: the path of a note node, else its primary note, else its first note. */
export function notePathOf(body: unknown): string | undefined {
  const answer = record(body);
  const node = record(answer?.node);
  if (node?.kind === "note") return filled(record(node.props)?.path);
  const notes = Array.isArray(answer?.notes) ? answer.notes.map(record) : [];
  const primary = notes.find((note) => note?.role === "primary" && filled(note.path));
  return filled((primary ?? notes.find((note) => filled(note?.path)))?.path);
}
