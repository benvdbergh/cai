// Vault connector settings (FEAT-007; 05 · Settings owned by this document).
import { existsSync, statSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { type ConfigDoc, readWorkspaceDoc, WorkspaceFileError } from "../../engine/config/index.ts";
import { EngineError } from "../../engine/errors.ts";
import { normalizeFolder, withinFolder } from "../../engine/paths.ts";

export const DEFAULT_VAULT_ROOT = "vault/";

/** The vault cannot be read: a bad setting or a missing root folder. */
export class VaultError extends EngineError<"vault-unreadable"> {
  constructor(message: string) {
    super("vault-unreadable", message, "vault-unreadable");
    this.name = "VaultError";
  }
}

export interface VaultConfig {
  /** Absolute path of the workspace folder. */
  workspace: string;
  /** Absolute path of the vault root (`connectors.vault.root`). */
  root: string;
  /** Excluded folders, relative to the vault root, with `/` separators and no trailing slash. */
  excluded: string[];
}

function record(v: unknown): Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

export { normalizeFolder } from "../../engine/paths.ts";

/** Read `connectors.vault.root` and `excluded_folders` from `workspace.yaml` (FEAT-007 behaviour 1). */
export function readVaultConfig(workspaceDir: string): VaultConfig {
  const workspace = resolve(workspaceDir);
  let cfg: ConfigDoc;
  try {
    cfg = readWorkspaceDoc(workspace);
  } catch (e) {
    if (e instanceof WorkspaceFileError) throw new VaultError(e.message);
    throw e;
  }
  const rootSetting = record(record(cfg.connectors).vault).root ?? DEFAULT_VAULT_ROOT;
  if (typeof rootSetting !== "string" || rootSetting.trim() === "") {
    throw new VaultError(`workspace.yaml: connectors.vault.root must be a folder path, not ${JSON.stringify(rootSetting)}.`);
  }
  const root = isAbsolute(rootSetting) ? resolve(rootSetting) : resolve(workspace, rootSetting);
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    throw new VaultError(`The vault root ${root} (connectors.vault.root) is not a folder.`);
  }

  const raw = cfg.excluded_folders ?? [];
  if (!Array.isArray(raw) || raw.some((f) => typeof f !== "string")) {
    throw new VaultError("workspace.yaml: excluded_folders must be a list of folder paths relative to the vault root.");
  }
  const excluded: string[] = [];
  for (const f of raw as string[]) {
    const folder = normalizeFolder(f);
    if (folder === "" || folder.split("/").includes("..")) {
      throw new VaultError(`workspace.yaml: excluded folder ${JSON.stringify(f)} must be a folder inside the vault.`);
    }
    excluded.push(folder);
  }
  return { workspace, root, excluded };
}

/** FEAT-007 behaviour 2: files in excluded folders, and files or folders whose name starts with a dot, are skipped. */
export function isSkipped(path: string, excluded: readonly string[]): boolean {
  if (path.split("/").some((p) => p.startsWith("."))) return true;
  return excluded.some((f) => f !== "" && withinFolder(path, f));
}
