// Engine hygiene lint (FEAT-001, D44): finds company strings and entity type names in the
// platform repository. Company strings come from a git-ignored local list; type names come
// from the active workspace's model and from the fixture workspaces.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

export const LOCAL_LIST = "tools/hygiene/denylist.local.txt";
export const EXAMPLE_LIST = "tools/hygiene/denylist.example.txt";
export const FIXTURES_DIR = "tests/fixtures";
export const METHODS_DIR = "methods";

/** Reference domain names (03 · Domains), allowed under methods/ only. */
export const REFERENCE_DOMAIN_NAMES = [
  "Strategy and governance",
  "Customers and markets",
  "Portfolio",
  "Processes",
  "Organization",
  "Data and information",
  "Systems and applications",
  "Strategy",
  "Governance",
  "Customers",
  "Markets",
  "Data",
  "Information",
  "Systems",
  "Applications",
];

export type FindingKind = "company-string" | "workspace-type" | "fixture-type" | "structural";

export interface Finding {
  kind: FindingKind;
  file: string;
  line: number;
  column: number;
  text: string;
  message?: string;
}

export interface Term {
  text: string;
  kind: Exclude<FindingKind, "structural">;
  caseSensitive: boolean;
}

export interface LintOptions {
  root: string;
  mode: "full" | "ci";
  /** Workspace folder whose model/types.yaml names the real entity types. */
  workspace?: string;
}

export interface LintResult {
  findings: Finding[];
  warnings: string[];
  filesScanned: number;
}

/** The lint cannot run (exit code 2), as opposed to finding something (exit code 1). */
export class LintSetupError extends Error {}

/** Entries of a deny list: one per line; blank lines and lines starting with `#` are ignored. */
export function parseList(content: string): string[] {
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
}

/** Type names from a types.yaml: a list of types, or an object with a `types` list. */
export function parseTypeNames(content: string, source: string): string[] {
  const doc: unknown = parseYaml(content);
  const list = Array.isArray(doc) ? doc : (doc as { types?: unknown } | null)?.types;
  if (!Array.isArray(list)) throw new Error(`${source}: expected a list of types`);
  return list.map((entry, i) => {
    const name = (entry as { name?: unknown } | null)?.name;
    if (typeof name !== "string" || name.trim() === "") {
      throw new Error(`${source}: type ${i + 1} has no name`);
    }
    return name.trim();
  });
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A regex matching the term on word boundaries; inner whitespace matches any whitespace. */
export function termPattern(term: Term): RegExp {
  const body = term.text
    .trim()
    .split(/\s+/)
    .map(escapeRegExp)
    .join("\\s+");
  const flags = term.caseSensitive ? "gu" : "giu";
  return new RegExp(`(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])`, flags);
}

function git(root: string, args: string[]): string {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function gitSucceeds(root: string, args: string[]): boolean {
  try {
    execFileSync("git", args, { cwd: root, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/** Tracked files plus untracked files that are not ignored. */
export function listFiles(root: string): string[] {
  const out = git(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]);
  return [...new Set(out.split("\0").filter(Boolean))].sort();
}

function isUnder(file: string, dir: string): boolean {
  return file === dir || file.startsWith(`${dir}/`);
}

function isBinary(buf: Buffer): boolean {
  return buf.subarray(0, 8000).includes(0);
}

const referenceDomains = new Set(REFERENCE_DOMAIN_NAMES.map((n) => n.toLowerCase()));

/** Find every occurrence of the terms in one file's text. */
export function scanText(file: string, text: string, terms: Term[]): Finding[] {
  const findings: Finding[] = [];
  const inMethods = isUnder(file, METHODS_DIR);
  const lineStarts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") lineStarts.push(i + 1);
  const position = (index: number) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid]! <= index) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, column: index - lineStarts[lo]! + 1 };
  };
  for (const term of terms) {
    if (inMethods && referenceDomains.has(term.text.trim().toLowerCase())) continue;
    for (const m of text.matchAll(termPattern(term))) {
      findings.push({ kind: term.kind, file, ...position(m.index), text: m[0] });
    }
  }
  return findings;
}

function fixtureTypeTerms(root: string, findings: Finding[]): Term[] {
  const dir = join(root, FIXTURES_DIR);
  if (!existsSync(dir)) return [];
  const terms: Term[] = [];
  for (const name of readdirSync(dir).sort()) {
    const typesFile = `${FIXTURES_DIR}/${name}/model/types.yaml`;
    const abs = join(root, typesFile);
    if (!statSync(join(dir, name)).isDirectory() || !existsSync(join(dir, name, "model"))) continue;
    try {
      if (!existsSync(abs)) throw new Error(`${typesFile}: missing`);
      const names = parseTypeNames(readFileSync(abs, "utf8"), typesFile);
      if (names.length === 0) throw new Error(`${typesFile}: names no type`);
      for (const text of names) terms.push({ text, kind: "fixture-type", caseSensitive: true });
    } catch (err) {
      findings.push(structural(typesFile, (err as Error).message));
    }
  }
  return terms;
}

function structural(file: string, message: string): Finding {
  return { kind: "structural", file, line: 0, column: 0, text: "", message };
}

/** Guard rails that hold in both modes: the local list stays local, the example stays empty. */
export function structuralChecks(root: string): Finding[] {
  const findings: Finding[] = [];
  if (gitSucceeds(root, ["ls-files", "--error-unmatch", LOCAL_LIST])) {
    findings.push(structural(LOCAL_LIST, "the local deny list is tracked by Git; remove it with `git rm --cached`"));
  }
  if (!gitSucceeds(root, ["check-ignore", "-q", "--no-index", LOCAL_LIST])) {
    findings.push(structural(".gitignore", `${LOCAL_LIST} is not ignored by Git`));
  }
  const example = join(root, EXAMPLE_LIST);
  if (!existsSync(example)) {
    findings.push(structural(EXAMPLE_LIST, "the deny list example is missing"));
  } else if (parseList(readFileSync(example, "utf8")).length > 0) {
    findings.push(structural(EXAMPLE_LIST, "the committed example must hold comments only, no entries"));
  }
  return findings;
}

export function lint(options: LintOptions): LintResult {
  const { root, mode } = options;
  const warnings: string[] = [];
  const findings = structuralChecks(root);
  const terms: Term[] = [];

  if (mode === "full") {
    const listPath = join(root, LOCAL_LIST);
    const entries = existsSync(listPath) ? parseList(readFileSync(listPath, "utf8")) : [];
    if (entries.length === 0) {
      throw new LintSetupError(
        `${LOCAL_LIST} is missing or has no entries. Copy ${EXAMPLE_LIST} to it and list the company names, people and product names to keep out of this repository.`,
      );
    }
    for (const text of entries) terms.push({ text, kind: "company-string", caseSensitive: false });

    if (options.workspace) {
      const typesFile = join(options.workspace, "model", "types.yaml");
      if (existsSync(typesFile)) {
        for (const text of parseTypeNames(readFileSync(typesFile, "utf8"), typesFile)) {
          terms.push({ text, kind: "workspace-type", caseSensitive: true });
        }
      } else {
        warnings.push(`${typesFile} not found: the workspace's type names were not checked.`);
      }
    } else {
      warnings.push("No workspace given (--workspace or CAI_WORKSPACE): the real model's type names were not checked.");
    }
  }

  terms.push(...fixtureTypeTerms(root, findings));

  const files = listFiles(root).filter((f) => !isUnder(f, FIXTURES_DIR) && f !== LOCAL_LIST);
  let filesScanned = 0;
  for (const file of files) {
    const abs = join(root, file);
    if (!existsSync(abs) || !statSync(abs).isFile()) continue;
    const buf = readFileSync(abs);
    if (isBinary(buf)) continue;
    filesScanned++;
    findings.push(...scanText(file, buf.toString("utf8"), terms));
  }
  return { findings, warnings, filesScanned };
}

export function formatFinding(f: Finding): string {
  if (f.kind === "structural") return `${f.file}  structural  ${f.message}`;
  return `${f.file}:${f.line}:${f.column}  ${f.kind}  "${f.text}"`;
}
