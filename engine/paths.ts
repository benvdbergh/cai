// Shared path rules (codebase optimization review, C-10). Graph and vault paths use `/`
// separators whatever the OS; "is this file inside that folder" is decided one way, drive aware.
// Keep this file free of engine imports: the Studio host bundles it.
import { realpathSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";

/** `path` with `/` separators. */
export function toPosix(path: string): string {
  return path.replaceAll("\\", "/");
}

/** `to` relative to `from`, with `/` separators. It starts with `..` or is absolute when `to` is outside `from`. */
export function posixRelative(from: string, to: string): string {
  return toPosix(relative(from, to));
}

/** A declared root or folder setting as a comparable path: `/` separators, no leading `./`, no trailing or doubled slashes. */
export function normalizeRoot(root: string): string {
  return toPosix(root).replace(/^\.\/+/, "").replace(/\/+$/, "").replace(/\/{2,}/g, "/");
}

/** A folder argument or placement relative to the vault: `/` separators, no leading or trailing slashes. */
export function trimFolder(folder: string): string {
  return toPosix(folder).replace(/^\/+|\/+$/g, "");
}

/** A vault-relative folder setting: `/` separators, no empty or `.` segments. */
export function normalizeFolder(folder: string): string {
  return toPosix(folder)
    .split("/")
    .filter((p) => p !== "" && p !== ".")
    .join("/");
}

/** True when the `/`-separated `path` is `folder` or inside it. The vault root ("") holds everything. */
export function withinFolder(path: string, folder: string): boolean {
  return folder === "" || path === folder || path.startsWith(`${folder}/`);
}

/** The parent folder of a `/`-separated path; "" for a file at the root. */
export function parentFolder(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

/**
 * `file` relative to `root` with `/` separators, or undefined when `file` is not inside `root`:
 * a `..` step, or another drive. `root` itself is "". A name like `..hidden` is inside.
 */
export function relativeInside(root: string, file: string): string | undefined {
  const base = resolve(root);
  const abs = resolve(file);
  const rel = relative(base, abs);
  if (rel === "") return "";
  if (isAbsolute(rel) || rel.split(sep).includes("..") || resolve(base, rel) !== abs) return undefined;
  return rel.split(sep).join("/");
}

/** True when `file` is `root` or inside it. A path on another drive is not inside. */
export function isUnder(root: string, file: string): boolean {
  return relativeInside(root, file) !== undefined;
}

/**
 * A path as the file system knows it, for comparing two folders: symlinks, junctions and
 * Windows 8.3 names resolved where the path exists, `/` separators, no trailing slash, and
 * lower case on Windows.
 */
export function canonicalPath(path: string): string {
  const resolved = resolve(path);
  let full = resolved;
  try {
    full = realpathSync.native(resolved);
  } catch {
    // A missing path keeps the resolved form.
  }
  const text = toPosix(full).replace(/\/$/, "");
  return process.platform === "win32" ? text.toLowerCase() : text;
}

/** True when both paths name the same file or folder on disk. */
export function samePath(a: string, b: string): boolean {
  return canonicalPath(a) === canonicalPath(b);
}

/**
 * Vault-relative prefix of a domain root declared as `vault` or `vault/...` (03 · Domains, rule 4).
 * A root `vault/org` matches the vault path `org/...` even when the vault folder has another name.
 * An absolute root returns null; another relative root is returned as declared.
 */
export function vaultPrefix(declared: string): string | null {
  const root = normalizeRoot(declared);
  if (root === "vault") return "";
  if (root.startsWith("vault/")) return root.slice("vault/".length);
  if (isAbsolute(declared)) return null;
  return root;
}

/**
 * The absolute folder of a declared domain root. `vault` or `vault/<name>` is that folder under
 * the configured vault root, including when `connectors.vault.root` is `notes/` or absolute
 * (03 · Domains, rule 4). Another relative root is under the workspace.
 */
export function domainRootOnDisk(declared: string, vaultRoot: string, workspace: string): string {
  const root = normalizeRoot(declared);
  if (root === "vault" || root.startsWith("vault/")) {
    const parts = root.split("/").slice(1).filter((part) => part !== "" && part !== ".");
    return resolve(vaultRoot, ...parts);
  }
  return isAbsolute(declared) ? resolve(declared) : resolve(workspace, declared);
}

/** A declared domain root as a vault-relative folder, or undefined when it lies outside the vault. */
export function domainRootInVault(declared: string, vaultRoot: string, workspace: string): string | undefined {
  const rel = relativeInside(vaultRoot, domainRootOnDisk(declared, vaultRoot, workspace));
  return rel === undefined ? undefined : rel.split("/").filter((p) => p !== "").join("/");
}

/**
 * A vault path as a workspace-relative path, the way the classifier reads it: the vault folder's
 * place in the workspace goes in front. A vault outside the workspace leaves the path as it is.
 */
export function workspacePathOfVaultPath(workspace: string, vaultRoot: string, path: string): string {
  const rel = posixRelative(resolve(workspace), resolve(vaultRoot));
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) return path;
  const prefix = rel.replace(/\/$/, "");
  return path === "" ? prefix : `${prefix}/${path}`;
}
