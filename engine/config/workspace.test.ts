import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LiveWorkspaceConfig, readWorkspaceDoc, WorkspaceFileError } from "./index.ts";

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function workspace(text?: string): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-config-"));
  temps.push(dir);
  if (text !== undefined) writeFileSync(join(dir, "workspace.yaml"), text);
  return dir;
}

/** Each text in these tests has a new length, so a stat tells the writes apart on any file system. */
function rewrite(dir: string, text: string): void {
  writeFileSync(join(dir, "workspace.yaml"), text);
}

const nameOf = (doc: Record<string, unknown>) => {
  if (typeof doc.name !== "string") throw new Error("name must be text");
  return doc.name;
};

describe("workspace config loader (B-9)", () => {
  it("reads a missing file as defaults unless it is required, and refuses text that is not YAML", () => {
    const empty = workspace();
    expect(readWorkspaceDoc(empty)).toEqual({});
    expect(() => readWorkspaceDoc(empty, { required: true })).toThrow(WorkspaceFileError);
    expect(readWorkspaceDoc(workspace("name: acme\n"))).toEqual({ name: "acme" });
    expect(() => readWorkspaceDoc(workspace("name: [unclosed\n"))).toThrow(/workspace\.yaml cannot be parsed/);
  });

  it("reads the file again after it changed, and after reload()", () => {
    const dir = workspace("name: one\n");
    const seen: string[] = [];
    const live = new LiveWorkspaceConfig(dir, nameOf, { onChange: (name) => seen.push(name) });
    expect(live.settings).toBe("one");
    rewrite(dir, "name: second\n");
    expect(live.settings).toBe("second");
    rewrite(dir, "name: third!\n");
    live.reload();
    expect(live.doc).toEqual({ name: "third!" });
    expect(seen).toEqual(["second", "third!"]);
  });

  it("keeps the last good settings when an edit is invalid, reports it once, and recovers on the next good edit", () => {
    const dir = workspace("name: good\n");
    const errors: string[] = [];
    const live = new LiveWorkspaceConfig(dir, nameOf, { onError: (e) => errors.push(e.message) });
    rewrite(dir, "name: 42\n");
    expect(live.settings).toBe("good");
    expect(live.settings).toBe("good");
    rewrite(dir, "name: [broken\n");
    expect(live.settings).toBe("good");
    expect(errors).toEqual(["name must be text", expect.stringMatching(/cannot be parsed/)]);
    rewrite(dir, "name: fixed\n");
    expect(live.settings).toBe("fixed");
  });

  it("refuses to start on a missing file or an invalid value", () => {
    expect(() => new LiveWorkspaceConfig(workspace(), nameOf)).toThrow(WorkspaceFileError);
    expect(() => new LiveWorkspaceConfig(workspace("name: 1\n"), nameOf)).toThrow(/name must be text/);
  });
});
