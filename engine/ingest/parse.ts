// Parsing and chunking of vault notes (FEAT-013; 04 · Ingestion pipeline step 3, 03 · Front matter,
// 03 · Storage structure: one chunk per heading section). Pure: text in, structure out.
import { parse as parseYaml } from "yaml";

/** File extensions read as text notes; every other file is listed as "needs text" (01 · Inputs). */
export const TEXT_EXTENSIONS = [".md", ".markdown", ".txt"] as const;

export function isTextFile(path: string): boolean {
  const lower = path.toLowerCase();
  return TEXT_EXTENSIONS.some((e) => lower.endsWith(e));
}

export interface Section {
  /** Headings above and including this section's own, outermost first; empty for the text before the first heading. */
  heading_path: string[];
  /** First and last line of the section in the file, 1-based, front matter lines counted. */
  start: number;
  end: number;
  text: string;
}

export interface ParsedNote {
  /** The front matter as an object, or null when there is none or it is not a YAML mapping (validation tier 0). */
  front_matter: Record<string, unknown> | null;
  /** Why front matter that is present could not be used. */
  front_matter_error?: string;
  /** Front matter `title`, else the first level-1 heading, else the file name without its extension. */
  title: string;
  /** Front matter `summary`, if it is a string. */
  summary?: string;
  sections: Section[];
}

// An optional closing run of #s counts only after a space ("## Title ##"), so "# Migrating to C#" keeps its #.
const HEADING = /^(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/;
// A code fence opens with three or more backticks or tildes (CommonMark); a closing fence uses the same
// character, is at least as long and has nothing after it. A tab counts as four columns, so only spaces indent a fence.
export const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const FRONT_MATTER_OPEN = /^---[ \t]*$/;
const FRONT_MATTER_CLOSE = /^(?:---|\.\.\.)[ \t]*$/;

/** Index of the line that closes the front matter, or -1. Both markers start in column 0, so an indented `---` stays YAML. */
export function frontMatterClose(lines: readonly string[]): number {
  if (!FRONT_MATTER_OPEN.test(lines[0] ?? "")) return -1;
  return lines.findIndex((line, i) => i > 0 && FRONT_MATTER_CLOSE.test(line));
}

function fileTitle(path: string): string {
  const name = path.split("/").pop() ?? path;
  return name.replace(/\.[^.]+$/, "");
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined);

/** Split a note into front matter and heading sections. */
export function parseNote(path: string, content: string): ParsedNote {
  const lines = content.replace(/^﻿/, "").split(/\r?\n/);
  let bodyStart = 0;
  let front_matter: Record<string, unknown> | null = null;
  let front_matter_error: string | undefined;
  const close = frontMatterClose(lines);
  if (close > 0) {
    bodyStart = close + 1;
    try {
      const doc = parseYaml(lines.slice(1, close).join("\n")) as unknown;
      if (typeof doc === "object" && doc !== null && !Array.isArray(doc)) front_matter = doc as Record<string, unknown>;
      else front_matter_error = "The front matter is not a list of keys and values.";
    } catch (e) {
      front_matter_error = `The front matter cannot be parsed: ${(e as Error).message.split("\n")[0]}`;
    }
  }

  const sections: Section[] = [];
  const stack: { level: number; text: string }[] = [];
  let current: Section = { heading_path: [], start: bodyStart + 1, end: bodyStart, text: "" };
  let body: string[] = [];
  let firstH1: string | undefined;
  let fence: { char: string; length: number } | undefined;
  const flush = () => {
    const text = body.join("\n").trim();
    if (text !== "" || current.heading_path.length > 0) sections.push({ ...current, text });
    body = [];
  };
  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i]!;
    const f = FENCE.exec(line);
    let isFenceLine = false;
    if (fence) {
      if (f && f[1]![0] === fence.char && f[1]!.length >= fence.length && f[2]!.trim() === "") {
        fence = undefined;
        isFenceLine = true;
      }
    } else if (f && !(f[1]![0] === "`" && f[2]!.includes("`"))) {
      fence = { char: f[1]![0]!, length: f[1]!.length };
      isFenceLine = true;
    }
    const m = fence || isFenceLine ? null : HEADING.exec(line);
    if (m) {
      flush();
      const level = m[1]!.length;
      const text = m[2]!.trim();
      if (level === 1 && firstH1 === undefined) firstH1 = text;
      while (stack.length > 0 && stack[stack.length - 1]!.level >= level) stack.pop();
      stack.push({ level, text });
      current = { heading_path: stack.map((s) => s.text), start: i + 1, end: i + 1, text: "" };
      continue;
    }
    body.push(line);
    if (line.trim() !== "") current.end = i + 1;
  }
  flush();

  const title = str(front_matter?.title) ?? firstH1 ?? fileTitle(path);
  const summary = str(front_matter?.summary);
  return { front_matter, ...(front_matter_error ? { front_matter_error } : {}), title, ...(summary ? { summary } : {}), sections };
}

/**
 * The words of a section for the Chunk full-text index: lowercased, split on everything that is
 * not a letter or digit, and sorted. Repeats are kept so the index still weighs how often a word
 * occurs, but the order is gone, so the graph holds no readable note text (00 · Boundaries).
 */
export function termsOf(...texts: string[]): string {
  return texts
    .join(" ")
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== "")
    .sort()
    .join(" ");
}

/** A string list in front matter: one string, or a list of strings; anything else is ignored. */
export function stringList(v: unknown): string[] {
  if (typeof v === "string") return v.trim() === "" ? [] : [v.trim()];
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim());
  return [];
}

/** The front matter tag that marks a note as ignored by the note itself (03 · Front matter). */
export const VAULT_ONLY_TAG = "cai/vault-only";

/** True when the front matter `tags` hold `cai/vault-only`, with or without a leading `#`. */
export function isVaultOnly(frontMatter: unknown): boolean {
  const fm = typeof frontMatter === "string" ? safeParse(frontMatter) : frontMatter;
  if (typeof fm !== "object" || fm === null || Array.isArray(fm)) return false;
  return stringList((fm as Record<string, unknown>).tags).some((tag) => tag.replace(/^#/, "") === VAULT_ONLY_TAG);
}

/** A note is ignored when a person ignored it (`props.ignored`) or its front matter has the vault-only tag. */
export function isIgnoredNote(props: Record<string, unknown> | undefined): boolean {
  return props?.ignored === true || isVaultOnly(props?.front_matter);
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
