// Vault connector settings (FEAT-007; 05 · Settings owned by this document).
import { existsSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { parse } from "yaml";

export const DEFAULT_VAULT_ROOT = "vault/";

/** The vault cannot be read: a bad setting or a missing root folder. */
export class VaultError extends Error {
  constructor(message: string) {
    super(message);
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

/** Normalize a vault-relative folder: `/` separators, no leading `./`, no surrounding slashes. */
export function normalizeFolder(folder: string): string {
  return folder
    .replaceAll("\\", "/")
    .split("/")
    .filter((p) => p !== "" && p !== ".")
    .join("/");
}

/** Read `connectors.vault.root` and `excluded_folders` from `workspace.yaml` (FEAT-007 behaviour 1). */
export function readVaultConfig(workspaceDir: string): VaultConfig {
  const workspace = resolve(workspaceDir);
  const file = join(workspace, "workspace.yaml");
  let doc: unknown = {};
  if (existsSync(file)) {
    try {
      doc = parse(readFileSync(file, "utf8"));
    } catch (e) {
      throw new VaultError(`workspace.yaml cannot be parsed: ${(e as Error).message}`);
    }
  }
  const cfg = record(doc);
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
  return excluded.some((f) => path === f || path.startsWith(`${f}/`));
}
