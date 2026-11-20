import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { EXAMPLE_LIST, LOCAL_LIST, lint, LintSetupError, parseList, scanText } from "./hygiene.ts";

// Sample strings are invented and kept generic, so this file never trips the real lint.
const COMPANY = "Zorblax";
const TYPE = "WidgetKind";

const roots: string[] = [];

function repo(files: Record<string, string>, opts: { ignoreLocal?: boolean } = {}): string {
  const root = mkdtempSync(join(tmpdir(), "hygiene-"));
  roots.push(root);
  const all: Record<string, string> = {
    ".gitignore": opts.ignoreLocal === false ? "" : `${LOCAL_LIST}\n`,
    [EXAMPLE_LIST]: "# example only\n",
    ...files,
  };
  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  execFileSync("git", ["init", "-q"], { cwd: root });
  execFileSync("git", ["add", "-A"], { cwd: root });
  return root;
}

function workspace(typesYaml: string): string {
  const ws = mkdtempSync(join(tmpdir(), "hygiene-ws-"));
  roots.push(ws);
  mkdirSync(join(ws, "model"));
  writeFileSync(join(ws, "model", "types.yaml"), typesYaml);
  return ws;
}

afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

describe("Engine hygiene lint (FEAT-001)", () => {
  it("AC-001.1 reports a company string case-insensitively with file, line and column", () => {
    const root = repo({ "engine/a.ts": "// ok\nconst x = 'made by ZORBLAX';\n", [LOCAL_LIST]: `${COMPANY}\n` });
    const { findings } = lint({ root, mode: "full" });
    expect(findings).toEqual([
      { kind: "company-string", file: "engine/a.ts", line: 2, column: 20, text: "ZORBLAX" },
    ]);
  });

  it("AC-001.1 matches on word boundaries only, including possessives", () => {
    const terms = [{ text: COMPANY, kind: "company-string" as const, caseSensitive: false }];
    expect(scanText("a.md", `${COMPANY}'s plan`, terms)).toHaveLength(1);
    expect(scanText("a.md", `${COMPANY}ville`, terms)).toHaveLength(0);
  });

  it("AC-001.2 ignores everything under tests/fixtures/", () => {
    const root = repo({ "tests/fixtures/x/vault/a.md": COMPANY, [LOCAL_LIST]: COMPANY });
    expect(lint({ root, mode: "full" }).findings).toEqual([]);
  });

  it("AC-001.3 refuses to run without a local list, or with an empty one", () => {
    expect(() => lint({ root: repo({}), mode: "full" })).toThrow(LintSetupError);
    const root = repo({ [LOCAL_LIST]: "# only a comment\n\n" });
    expect(() => lint({ root, mode: "full" })).toThrow(/denylist\.local\.txt/);
  });

  it("AC-001.4 reports workspace type names case-sensitively on word boundaries", () => {
    const root = repo({ "blueprint/x.md": `${TYPE} and ${TYPE.toLowerCase()} and ${TYPE}s\n`, [LOCAL_LIST]: COMPANY });
    const ws = workspace(`- name: ${TYPE}\n  prefix: WK\n`);
    const { findings } = lint({ root, mode: "full", workspace: ws });
    expect(findings.map((f) => [f.kind, f.text, f.column])).toEqual([["workspace-type", TYPE, 1]]);
  });

  it("AC-001.4 warns when no workspace is given", () => {
    const root = repo({ [LOCAL_LIST]: COMPANY });
    expect(lint({ root, mode: "full" }).warnings[0]).toMatch(/type names were not checked/);
  });

  it("AC-001.5 reports fixture type names outside tests/fixtures in both modes", () => {
    const root = repo({
      "tests/fixtures/demo/model/types.yaml": `- name: ${TYPE}\n`,
      "tests/fixtures/demo/vault/a.md": TYPE,
      "engine/b.ts": `type T = "${TYPE}";\n`,
      [LOCAL_LIST]: COMPANY,
    });
    for (const mode of ["full", "ci"] as const) {
      const { findings } = lint({ root, mode });
      expect(findings.map((f) => [f.kind, f.file])).toEqual([["fixture-type", "engine/b.ts"]]);
    }
  });

  it("AC-001.6 allows reference domain names under methods/ only", () => {
    const root = repo({
      "methods/domains/portfolio.md": "# Portfolio method",
      "engine/c.ts": "// Portfolio",
      [LOCAL_LIST]: "Portfolio",
    });
    expect(lint({ root, mode: "full" }).findings.map((f) => f.file)).toEqual(["engine/c.ts"]);
  });

  it("AC-001.7 runs in CI mode without a local list", () => {
    const root = repo({ "engine/a.ts": COMPANY });
    const result = lint({ root, mode: "ci" });
    expect(result.findings).toEqual([]);
    expect(result.filesScanned).toBeGreaterThan(0);
  });

  it("AC-001.8 reports a tracked or unignored local list and a non-empty example", () => {
    const root = repo({ [LOCAL_LIST]: COMPANY, [EXAMPLE_LIST]: "RealName\n" }, { ignoreLocal: false });
    const messages = lint({ root, mode: "ci" }).findings.map((f) => f.message);
    expect(messages).toEqual([
      expect.stringMatching(/tracked by Git/),
      expect.stringMatching(/not ignored/),
      expect.stringMatching(/comments only/),
    ]);
  });

  it("AC-001.8 reports a fixture types.yaml that does not parse", () => {
    const root = repo({ "tests/fixtures/broken/model/types.yaml": "- prefix: XX\n" });
    expect(lint({ root, mode: "ci" }).findings.map((f) => f.kind)).toEqual(["structural"]);
  });

  it("AC-001.9 skips files that Git ignores", () => {
    const root = repo({ ".gitignore": `${LOCAL_LIST}\nscratch/\n`, "scratch/n.md": COMPANY, [LOCAL_LIST]: COMPANY });
    expect(lint({ root, mode: "full" }).findings).toEqual([]);
  });

  it("parses list entries, skipping comments and blank lines", () => {
    expect(parseList("# c\n\n  Alpha Beta \r\nC#\n")).toEqual(["Alpha Beta", "C#"]);
  });
});
