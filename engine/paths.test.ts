import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  domainRootInVault,
  domainRootOnDisk,
  isUnder,
  normalizeFolder,
  normalizeRoot,
  parentFolder,
  posixRelative,
  relativeInside,
  samePath,
  toPosix,
  trimFolder,
  vaultPrefix,
  withinFolder,
  workspacePathOfVaultPath,
} from "./paths.ts";

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("shared path rules (C-10)", () => {
  it("writes paths with / separators and normalizes declared folders", () => {
    expect(toPosix("a\\b\\c.md")).toBe("a/b/c.md");
    expect(normalizeRoot(".\\vault\\org\\")).toBe("vault/org");
    expect(normalizeRoot("vault//org/")).toBe("vault/org");
    expect(trimFolder("/org\\teams/")).toBe("org/teams");
    expect(normalizeFolder("./org//./teams/")).toBe("org/teams");
    expect(parentFolder("org/teams/a.md")).toBe("org/teams");
    expect(parentFolder("a.md")).toBe("");
  });

  it("decides 'inside a folder' one way for vault paths", () => {
    expect(withinFolder("org/a.md", "org")).toBe(true);
    expect(withinFolder("org", "org")).toBe(true);
    expect(withinFolder("organisation/a.md", "org")).toBe(false);
    expect(withinFolder("anything.md", "")).toBe(true);
  });

  it("decides 'inside a folder' one way on disk: .. steps leave it, a name like ..hidden does not", () => {
    const root = resolve("/ws/vault");
    expect(relativeInside(root, join(root, "org", "a.md"))).toBe("org/a.md");
    expect(relativeInside(root, root)).toBe("");
    expect(relativeInside(root, join(root, "..", "other.md"))).toBeUndefined();
    expect(relativeInside(root, resolve("/ws/vault-2/a.md"))).toBeUndefined();
    expect(isUnder(root, join(root, "..hidden", "a.md"))).toBe(true);
    expect(posixRelative(root, join(root, "org", "a.md"))).toBe("org/a.md");
  });

  it("maps declared domain roots to the vault the way ingest does (03 · Domains, rule 4)", () => {
    const workspace = resolve("/ws");
    const vault = resolve("/ws/notes");
    expect(vaultPrefix("vault")).toBe("");
    expect(vaultPrefix("vault/org/")).toBe("org");
    expect(vaultPrefix(resolve("/elsewhere"))).toBeNull();
    expect(domainRootOnDisk("vault/org", vault, workspace)).toBe(join(vault, "org"));
    expect(domainRootOnDisk("vault", vault, workspace)).toBe(vault);
    expect(domainRootOnDisk("docs", vault, workspace)).toBe(join(workspace, "docs"));
    expect(domainRootInVault("vault/org/teams", vault, workspace)).toBe("org/teams");
    expect(domainRootInVault("docs", vault, workspace)).toBeUndefined();
  });

  it("puts the vault folder in front of a vault path, unless the vault is outside the workspace", () => {
    const workspace = resolve("/ws");
    expect(workspacePathOfVaultPath(workspace, join(workspace, "vault"), "org/a.md")).toBe("vault/org/a.md");
    expect(workspacePathOfVaultPath(workspace, join(workspace, "vault"), "")).toBe("vault");
    expect(workspacePathOfVaultPath(workspace, resolve("/elsewhere"), "org/a.md")).toBe("org/a.md");
  });

  it("compares folders as the file system sees them", () => {
    const dir = mkdtempSync(join(tmpdir(), "cai-paths-"));
    temps.push(dir);
    mkdirSync(join(dir, "a"));
    expect(samePath(join(dir, "a"), join(dir, "a", "..", "a/"))).toBe(true);
    expect(samePath(join(dir, "a"), dir)).toBe(false);
  });
});
