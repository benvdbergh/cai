import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkVault, readVaultConfig, readVaultFile, type VaultChange, VaultError, VaultPathError, vaultPaths } from "./index.ts";

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function workspace(yaml = "name: test\n"): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-vault-"));
  temps.push(dir);
  writeFileSync(join(dir, "workspace.yaml"), yaml);
  mkdirSync(join(dir, "vault"));
  return dir;
}

function put(ws: string, path: string, text: string): void {
  const file = join(ws, "vault", ...path.split("/"));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function git(ws: string, ...args: string[]): void {
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd: ws, stdio: "pipe" });
}

function gitWorkspace(): string {
  const ws = workspace();
  writeFileSync(join(ws, ".gitignore"), ".state/\n");
  git(ws, "init", "-q");
  return ws;
}

function commit(ws: string, msg = "c"): void {
  git(ws, "add", "-A");
  git(ws, "commit", "-q", "-m", msg);
}

const brief = (cs: VaultChange[]) => cs.map((c) => (c.from ? `${c.kind} ${c.from} -> ${c.path}` : `${c.kind} ${c.path}`));

async function cycle(ws: string, mode?: "hash") {
  const r = await checkVault(ws, mode ? { mode } : {});
  await r.save();
  return r;
}

describe("vault settings", () => {
  it("AC-007.1 reads connectors.vault.root and excluded_folders, and refuses a missing root", () => {
    const ws = workspace("connectors:\n  vault:\n    root: notes\nexcluded_folders: [archive/, ./private]\n");
    expect(() => readVaultConfig(ws)).toThrow(VaultError);
    mkdirSync(join(ws, "notes"));
    const cfg = readVaultConfig(ws);
    expect(cfg.root).toBe(join(ws, "notes"));
    expect(cfg.excluded).toEqual(["archive", "private"]);
    const def = workspace();
    expect(readVaultConfig(def).root).toBe(join(def, "vault"));
  });

  it("AC-007.1 refuses an excluded folder outside the vault", () => {
    expect(() => readVaultConfig(workspace("excluded_folders: [../x]\n"))).toThrow(/inside the vault/);
  });
});

describe.each(["git", "hash"] as const)("%s mode", { timeout: 20_000 }, (mode) => {
  const make = () => (mode === "git" ? gitWorkspace() : workspace());
  const opts = mode === "hash" ? ("hash" as const) : undefined;
  const settle = (ws: string) => {
    if (mode === "git") commit(ws);
  };

  it("AC-007.2 lists every file as added on the first check, skipping excluded and dot folders", async () => {
    const ws = make();
    writeFileSync(join(ws, "workspace.yaml"), "excluded_folders: [archive]\n");
    put(ws, "a.md", "A");
    put(ws, "sub/b.md", "B");
    put(ws, "archive/old.md", "old");
    put(ws, ".obsidian/app.json", "{}");
    put(ws, "pic.png", "png");
    settle(ws);
    const r = await cycle(ws, opts);
    expect(r.mode).toBe(mode);
    expect(r.full).toBe(true);
    expect(brief(r.changes)).toEqual(["added a.md", "added pic.png", "added sub/b.md"]);
    expect(r.changes[0]!.content_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("AC-007.3 reports nothing when nothing changed", async () => {
    const ws = make();
    put(ws, "a.md", "A");
    settle(ws);
    await cycle(ws, opts);
    const r = await cycle(ws, opts);
    expect(r.full).toBe(false);
    expect(r.changes).toEqual([]);
  });

  it("AC-007.4 reports added, modified and deleted files", async () => {
    const ws = make();
    put(ws, "a.md", "A");
    put(ws, "b.md", "B");
    settle(ws);
    await cycle(ws, opts);
    put(ws, "a.md", "A2");
    rmSync(join(ws, "vault", "b.md"));
    put(ws, "c.md", "C");
    settle(ws);
    const r = await cycle(ws, opts);
    expect(brief(r.changes)).toEqual(["modified a.md", "deleted b.md", "added c.md"]);
  });

  it("AC-007.5 reports a moved file as a rename, so its note keeps its identity", async () => {
    const ws = make();
    put(ws, "inbox/n.md", "same content");
    put(ws, "other.md", "x");
    settle(ws);
    await cycle(ws, opts);
    mkdirSync(join(ws, "vault", "done"));
    renameSync(join(ws, "vault", "inbox", "n.md"), join(ws, "vault", "done", "n.md"));
    settle(ws);
    const r = await cycle(ws, opts);
    expect(brief(r.changes)).toEqual(["renamed inbox/n.md -> done/n.md"]);
  });

  it("AC-007.6 does not advance the cursor until save() is called", async () => {
    const ws = make();
    put(ws, "a.md", "A");
    settle(ws);
    await cycle(ws, opts);
    put(ws, "a.md", "A2");
    settle(ws);
    const first = await checkVault(ws, opts ? { mode: opts } : {});
    expect(brief(first.changes)).toEqual(["modified a.md"]);
    const again = await cycle(ws, opts);
    expect(brief(again.changes)).toEqual(["modified a.md"]);
    expect((await cycle(ws, opts)).changes).toEqual([]);
  });

  it("AC-007.7 a full check lists everything again", async () => {
    const ws = make();
    put(ws, "a.md", "A");
    settle(ws);
    await cycle(ws, opts);
    const r = await checkVault(ws, { full: true, ...(opts ? { mode: opts } : {}) });
    expect(r.full).toBe(true);
    expect(brief(r.changes)).toEqual(["added a.md"]);
  });

  it("AC-007.2 does not list symbolic links or the files reached through them", async () => {
    const ws = make();
    put(ws, "a.md", "A");
    put(ws, "real/b.md", "B");
    symlinkSync(join(ws, "vault", "a.md"), join(ws, "vault", "link.md"), "file");
    symlinkSync(join(ws, "vault", "real"), join(ws, "vault", "via"), "junction");
    settle(ws);
    const r = await cycle(ws, opts);
    expect(brief(r.changes)).toEqual(["added a.md", "added real/b.md"]);
    symlinkSync(join(ws, "vault", "a.md"), join(ws, "vault", "later.md"), "file");
    settle(ws);
    expect((await cycle(ws, opts)).changes).toEqual([]);
  });

  it("AC-007.7 a change to excluded_folders forces a full check until that check is saved", async () => {
    const ws = make();
    put(ws, "a.md", "A");
    put(ws, "secret/b.md", "B");
    settle(ws);
    await cycle(ws, opts);
    writeFileSync(join(ws, "workspace.yaml"), "name: test\nexcluded_folders: [secret]\n");
    const checkOpts = opts ? { mode: opts } : {};
    const r = await checkVault(ws, checkOpts);
    expect(r.full).toBe(true);
    expect(brief(r.changes)).toEqual(["added a.md"]);
    const again = await checkVault(ws, checkOpts);
    expect(again.full).toBe(true);
    expect(brief(again.changes)).toEqual(["added a.md"]);
    await again.save();
    writeFileSync(join(ws, "workspace.yaml"), "name: test\nexcluded_folders: [./secret]\n");
    const same = await checkVault(ws, checkOpts);
    expect(same.full).toBe(false);
    expect(same.changes).toEqual([]);
  });

  it("AC-075.3 a paths check lists only the given files and leaves the cursor where it was", async () => {
    const ws = make();
    put(ws, "a.md", "A");
    put(ws, "b.md", "B");
    put(ws, "c.md", "C");
    settle(ws);
    await cycle(ws, opts);
    put(ws, "a.md", "A2");
    put(ws, "b.md", "B2");
    put(ws, "c.md", "C2");
    mkdirSync(join(ws, "vault", "folder"));
    const r = await checkVault(ws, { ...(opts ? { mode: opts } : {}), paths: ["b.md", "./a.md", "a.md", "gone.md", "folder"] });
    expect(r.mode).toBe(mode);
    expect(r.full).toBe(false);
    expect(brief(r.changes)).toEqual(["added a.md", "added b.md"]);
    expect(r.missing).toEqual(["folder", "gone.md"]);
    await r.save();
    expect(brief((await cycle(ws, opts)).changes)).toEqual(["modified a.md", "modified b.md", "modified c.md"]);
  });

  it("AC-075.4 a paths check refuses a path outside the vault or in an excluded or dot folder", async () => {
    const ws = make();
    writeFileSync(join(ws, "workspace.yaml"), "excluded_folders: [archive]\n");
    put(ws, "a.md", "A");
    put(ws, "archive/old.md", "old");
    const checkOpts = opts ? { mode: opts } : {};
    for (const path of ["../workspace.yaml", "sub/../../x.md", join(ws, "vault", "a.md"), "archive/old.md", ".obsidian/app.json", " "]) {
      await expect(checkVault(ws, { ...checkOpts, paths: [path] })).rejects.toBeInstanceOf(VaultPathError);
    }
    expect(vaultPaths(ws, ["a.md", "./a.md", "sub\\b.md"])).toEqual(["a.md", "sub/b.md"]);
  });
});

describe("git mode", { timeout: 20_000 }, () => {
  it("AC-007.8 picks up saved but uncommitted edits once, and again only when they change", async () => {
    const ws = gitWorkspace();
    put(ws, "a.md", "A");
    commit(ws);
    await cycle(ws);
    put(ws, "a.md", "draft");
    put(ws, "new.md", "N");
    expect(brief((await cycle(ws)).changes)).toEqual(["modified a.md", "added new.md"]);
    expect((await cycle(ws)).changes).toEqual([]);
    commit(ws);
    expect((await cycle(ws)).changes).toEqual([]);
    put(ws, "a.md", "final");
    expect(brief((await cycle(ws)).changes)).toEqual(["modified a.md"]);
  });

  it("AC-007.8 reports a reverted uncommitted edit", async () => {
    const ws = gitWorkspace();
    put(ws, "a.md", "A");
    commit(ws);
    await cycle(ws);
    put(ws, "a.md", "draft");
    await cycle(ws);
    git(ws, "checkout", "--", "vault/a.md");
    expect(brief((await cycle(ws)).changes)).toEqual(["modified a.md"]);
  });

  it("AC-007.9 records the last indexed commit in .state/last-commit and catches up after several commits", async () => {
    const ws = gitWorkspace();
    put(ws, "a.md", "A");
    commit(ws);
    const r0 = await cycle(ws);
    expect(r0.commit).toMatch(/^[0-9a-f]{40,64}$/);
    put(ws, "b.md", "B");
    commit(ws);
    put(ws, "c.md", "C");
    commit(ws);
    const r = await cycle(ws);
    expect(brief(r.changes)).toEqual(["added b.md", "added c.md"]);
    expect(execFileSync("git", ["rev-parse", "HEAD"], { cwd: ws, encoding: "utf8" }).trim()).toBe(r.commit);
  });

  it("AC-007.9 a vault in a subfolder only reports its own files", async () => {
    const ws = gitWorkspace();
    put(ws, "a.md", "A");
    writeFileSync(join(ws, "README.md"), "outside");
    commit(ws);
    await cycle(ws);
    writeFileSync(join(ws, "README.md"), "changed outside");
    commit(ws);
    expect((await cycle(ws)).changes).toEqual([]);
  });

  it("AC-007.10 a repository without commits works and catches up at the first commit", async () => {
    const ws = gitWorkspace();
    put(ws, "a.md", "A");
    const r = await cycle(ws);
    expect(r.commit).toBeNull();
    expect(brief(r.changes)).toEqual(["added a.md"]);
    expect((await cycle(ws)).changes).toEqual([]);
    put(ws, "b.md", "B");
    commit(ws);
    expect(brief((await cycle(ws)).changes)).toEqual(["added b.md"]);
  });

  it("AC-007.11 a vault outside a Git repository falls back to the hash scan", async () => {
    const ws = workspace();
    put(ws, "a.md", "A");
    expect((await checkVault(ws)).mode).toBe("hash");
  });
});

describe("readVaultFile", () => {
  it("AC-007.12 returns a file's bytes and hash, and refuses paths outside the vault", async () => {
    const ws = workspace();
    put(ws, "a.md", "A");
    const f = await readVaultFile(ws, "a.md");
    expect(f.content.toString()).toBe("A");
    expect(f.content_hash).toBe("559aead08264d5795d3909718cdd05abd49572e84fe55590eef31a88a08fdffd");
    await expect(readVaultFile(ws, "../workspace.yaml")).rejects.toThrow(VaultError);
    await expect(readVaultFile(ws, "missing.md")).rejects.toThrow(VaultError);
  });

  it("AC-007.12 rejects a lexical .. and a symlink that resolves outside the vault", async () => {
    const ws = workspace();
    put(ws, "sub/a.md", "A");
    const inside = await readVaultFile(ws, "sub/a.md");
    expect(inside.content.toString()).toBe("A");
    await expect(readVaultFile(ws, "sub/../a.md")).rejects.toThrow(VaultError);
    await expect(readVaultFile(ws, "sub/../../workspace.yaml")).rejects.toThrow(VaultError);

    const outside = mkdtempSync(join(tmpdir(), "cai-vault-out-"));
    temps.push(outside);
    mkdirSync(join(outside, "nested"));
    writeFileSync(join(outside, "nested", "secret.md"), "secret");
    symlinkSync(join(outside, "nested", "secret.md"), join(ws, "vault", "escape.md"), "file");
    symlinkSync(outside, join(ws, "vault", "linked"), "junction");
    await expect(readVaultFile(ws, "escape.md")).rejects.toThrow(VaultError);
    await expect(readVaultFile(ws, "linked/nested/secret.md")).rejects.toThrow(VaultError);

    symlinkSync(join(ws, "vault", "sub"), join(ws, "vault", "alias"), "junction");
    const via = await readVaultFile(ws, "alias/a.md");
    expect(via.path).toBe("alias/a.md");
    expect(via.content.toString()).toBe("A");
    expect(via.content_hash).toBe(inside.content_hash);
  });
});
