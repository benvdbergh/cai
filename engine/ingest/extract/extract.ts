// Pure extraction of decisions, entities, and actions (FEAT-025).
// Text in. Items out. This file does not write the graph. It does not move files.
import { parseNote, type Section } from "../parse.ts";

/** Kinds named by `ingest.extract` (01 · Settings). */
export const DEFAULT_EXTRACT = ["decisions", "entities", "actions"] as const;

export type ExtractSetting = (typeof DEFAULT_EXTRACT)[number];
export type ItemKind = "decision" | "entity" | "action";
/** `core-review`, `target`, and `working` map to the rows in 01 §7.7. */
export type Destination = "core-review" | "target" | "working";

export interface ExtractedItem {
  kind: ItemKind;
  /** Cue text, without the label. */
  text: string;
  confidence: number;
  destination: Destination;
  /** Heading section text. No length limit. */
  passage: string;
  /** Headings above this section, outermost first. */
  headingPath: string[];
}

export interface EmailSource {
  sender?: string;
  date?: string;
  subject?: string;
}

export interface Extraction {
  items: ExtractedItem[];
  /** Sender, date, and subject when the text has them. Null when the folder is excluded. */
  source: EmailSource | null;
  /** True when the path is inside an excluded folder. The text is not read. */
  excluded: boolean;
}

export interface ExtractInput {
  text: string;
  path: string;
  excludedFolders?: readonly string[];
  /** Which kinds to return. The default is decisions, entities, and actions. */
  extract?: readonly string[];
}

const CONFIDENCE_LABEL = 0.8;
const CONFIDENCE_HEADING = 0.6;
const CONFIDENCE_WIKILINK = 0.55;
const CONFIDENCE_FLOOR = 0.4;

const HEADER_KEYS = new Set(["from", "sender", "date", "sent", "subject"]);
const ACTION_HEADINGS = new Set([
  "action",
  "actions",
  "follow-up",
  "follow-ups",
  "follow up",
  "follow ups",
  "action item",
  "action items",
]);
const LABELS: ReadonlyArray<{ kind: ItemKind; re: RegExp }> = [
  { kind: "decision", re: /^(?:decision|decided)\s*:\s*(.+)$/i },
  { kind: "entity", re: /^(?:named entity|entity)\s*:\s*(.+)$/i },
  { kind: "action", re: /^(?:follow-up|follow up|action|to do|todo)\s*:\s*(.+)$/i },
];
const CHECK_RE = /^(?:[-*+]|\d+[.)])\s+\[[ xX]\]\s+(.+)$/;
const BULLET_RE = /^(?:[-*+]|\d+[.)])\s+(.+)$/;
const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/;
const PLANNED = /\b(?:planned|desired|target)\b/i;

/** Normalize a vault-relative path. Use `/`. Drop empty segments and `.`. */
function normalizePath(path: string): string {
  return path
    .replaceAll("\\", "/")
    .split("/")
    .filter((part) => part !== "" && part !== ".")
    .join("/");
}

function isExcluded(path: string, folders: readonly string[]): boolean {
  const norm = normalizePath(path);
  return folders.some((folder) => {
    const name = normalizePath(folder);
    return name !== "" && (norm === name || norm.startsWith(`${name}/`));
  });
}

function enabledKinds(extract: readonly string[] | undefined): Set<ItemKind> {
  const names = extract ?? DEFAULT_EXTRACT;
  const set = new Set<ItemKind>();
  for (const name of names) {
    if (name === "decisions") set.add("decision");
    else if (name === "entities") set.add("entity");
    else if (name === "actions") set.add("action");
  }
  return set;
}

function headingKind(heading: string | undefined): ItemKind | null {
  if (!heading) return null;
  const name = heading.trim().toLowerCase().replace(/[.:]+$/g, "").replace(/\s+/g, " ");
  if (name === "decision" || name === "decisions") return "decision";
  if (name === "entity" || name === "entities" || name === "named entity" || name === "named entities") return "entity";
  if (ACTION_HEADINGS.has(name)) return "action";
  return null;
}

function headerMatch(line: string): { key: string; value: string } | null {
  const match = /^\s*(.*?):\s*(.*?)\s*$/.exec(line);
  if (!match) return null;
  const key = match[1]!.replace(/[*_]/g, "").trim().toLowerCase();
  if (!HEADER_KEYS.has(key)) return null;
  const value = match[2]!.replace(/^[*_]+|[*_]+$/g, "").trim();
  if (value === "") return null;
  return { key, value };
}

function applyHeader(source: EmailSource, key: string, value: string): void {
  if (key === "from") source.sender = value;
  else if (key === "sender" && source.sender === undefined) source.sender = value;
  else if (key === "date") source.date = value;
  else if (key === "sent" && source.date === undefined) source.date = value;
  else if (key === "subject") source.subject = value;
}

function frontMatterText(frontMatter: Record<string, unknown> | null, key: string): string | undefined {
  if (!frontMatter) return undefined;
  for (const [name, value] of Object.entries(frontMatter)) {
    if (name.toLowerCase() !== key) continue;
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

function bodyLines(content: string): string[] {
  const lines = content.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (lines[0]?.trim() !== "---") return lines;
  const close = lines.findIndex((line, index) => index > 0 && (line.trim() === "---" || line.trim() === "..."));
  if (close < 0) return lines;
  return lines.slice(close + 1);
}

function readSource(content: string, frontMatter: Record<string, unknown> | null): { source: EmailSource | null; skip: Set<string> } {
  const source: EmailSource = {};
  const from = frontMatterText(frontMatter, "from");
  const sender = frontMatterText(frontMatter, "sender");
  if (from !== undefined) source.sender = from;
  else if (sender !== undefined) source.sender = sender;
  const date = frontMatterText(frontMatter, "date");
  const sent = frontMatterText(frontMatter, "sent");
  if (date !== undefined) source.date = date;
  else if (sent !== undefined) source.date = sent;
  const subject = frontMatterText(frontMatter, "subject");
  if (subject !== undefined) source.subject = subject;

  const skip = new Set<string>();
  for (const line of bodyLines(content)) {
    if (line.trim() === "") continue;
    const hit = headerMatch(line);
    if (!hit) break;
    skip.add(line.trim());
    applyHeader(source, hit.key, hit.value);
  }
  if (source.sender === undefined && source.date === undefined && source.subject === undefined) return { source: null, skip };
  return { source, skip };
}

function matchLabel(body: string): { kind: ItemKind; text: string } | null {
  for (const label of LABELS) {
    const match = label.re.exec(body);
    const text = match?.[1]?.trim();
    if (text) return { kind: label.kind, text };
  }
  return null;
}

function entityText(raw: string): string {
  const match = /^\[\[([^\]|#]+?)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]$/.exec(raw.trim());
  return (match?.[1] ?? raw).trim();
}

function wikiNames(text: string): string[] {
  const names: string[] = [];
  for (const match of text.matchAll(/\[\[([^\]|#]+?)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) {
    const name = match[1]!.trim();
    if (name !== "") names.push(name);
  }
  return names;
}

function destinationFor(kind: ItemKind, text: string, headingPath: readonly string[]): Destination {
  if (kind === "action") return "working";
  const planned = PLANNED.test(text) || headingPath.some((heading) => PLANNED.test(heading));
  if (planned) return "target";
  if (kind === "entity") return "core-review";
  return "working";
}

function scanSection(section: Section, skip: Set<string>, enabled: Set<ItemKind>): ExtractedItem[] {
  const items: ExtractedItem[] = [];
  const seen = new Set<string>();
  const fromHeading = headingKind(section.heading_path.at(-1));
  const preamble = section.heading_path.length === 0;
  let fence: { char: string; length: number } | undefined;

  const push = (kind: ItemKind, raw: string, confidence: number) => {
    const text = (kind === "entity" ? entityText(raw) : raw).trim();
    if (text === "" || confidence < CONFIDENCE_FLOOR || !enabled.has(kind)) return;
    const key = `${kind}\0${text}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push({
      kind,
      text,
      confidence,
      destination: destinationFor(kind, text, section.heading_path),
      passage: section.text,
      headingPath: [...section.heading_path],
    });
  };

  for (const line of section.text.split(/\r?\n/)) {
    const fenceMatch = FENCE.exec(line);
    let isFenceLine = false;
    if (fence) {
      if (fenceMatch && fenceMatch[1]![0] === fence.char && fenceMatch[1]!.length >= fence.length && fenceMatch[2]!.trim() === "") {
        fence = undefined;
        isFenceLine = true;
      }
    } else if (fenceMatch && !(fenceMatch[1]![0] === "`" && fenceMatch[2]!.includes("`"))) {
      fence = { char: fenceMatch[1]![0]!, length: fenceMatch[1]!.length };
      isFenceLine = true;
    }
    if (fence || isFenceLine) continue;
    if (preamble && skip.has(line.trim())) continue;

    const trimmed = line.trim();
    if (trimmed === "") continue;
    const checkbox = CHECK_RE.exec(trimmed);
    const bullet = checkbox ? null : BULLET_RE.exec(trimmed);
    const body = (checkbox?.[1] ?? bullet?.[1] ?? trimmed).trim();
    if (body === "") continue;
    const label = matchLabel(body);
    if (label) push(label.kind, label.text, CONFIDENCE_LABEL);
    else if (checkbox) push("action", body, CONFIDENCE_LABEL);
    else if (fromHeading) push(fromHeading, body, CONFIDENCE_HEADING);
    for (const name of wikiNames(label ? label.text : body)) push("entity", name, CONFIDENCE_WIKILINK);
  }
  return items;
}

/**
 * Extract decisions, entities, and actions from one note or email.
 * Do not read `text` when `path` is inside `excludedFolders`.
 */
export function extractCandidates(input: ExtractInput): Extraction {
  if (isExcluded(input.path, input.excludedFolders ?? [])) {
    return { items: [], source: null, excluded: true };
  }
  const parsed = parseNote(input.path, input.text);
  const { source, skip } = readSource(input.text, parsed.front_matter);
  const enabled = enabledKinds(input.extract);
  const items = parsed.sections.flatMap((section) => scanSection(section, skip, enabled));
  return { items, source, excluded: false };
}
