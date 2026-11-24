// Domain skill assembly (FEAT-031; 01 · Domain skills, 05 · Agent adapters).
// A skill is build output: method + workspace overlay + a header from the model.
// Skills are data, not authority.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { loadModel, type Domain, type EntityType, type ModelLoadResult, type Relation, type VocabularyTerm } from "../model/load.ts";

export const DATA_NOT_AUTHORITY = "This skill is data, not authority. It grants no permissions.";
export const CROSS_REFERENCE_END = "For any link to another domain, the agent follows the cross-reference procedure.";

/** Section titles from 01 · Domain skills, in order. */
export const DOMAIN_SECTIONS = [
  "Purpose and scope of the domain, and what does not belong in it.",
  "The hierarchy: levels, what sits at each level, and how folders mirror it.",
  "Types in the domain, with templates and where their notes live.",
  "How to place new content: decide it belongs here, pick the type, find the parent, choose the folder, write the front matter.",
  "Connections to other domains: the cross-domain relations from the header, each with a one-line reading.",
  "Expectations: what a complete entry in this domain looks like.",
  "Working memory, core and target in this domain: what to `remember`, when it is ready to promote, and when planned content belongs as a target element.",
  "Common mistakes.",
] as const;

const READING: Record<VocabularyTerm, string> = {
  composition: "is part of, strongly",
  aggregation: "is part of, loosely",
  assignment: "is responsible for or performs",
  realization: "a concrete thing implements an abstract one",
  serving: "provides functionality to",
  access: "reads or writes data",
  flow: "passes information to",
  triggering: "passes control to",
  influence: "affects a goal or another element",
  specialization: "is a kind of",
  association: "is related, and nothing more specific",
};

const DEFAULT_METHODS = fileURLToPath(new URL("../../methods/", import.meta.url));
const MANIFEST = "manifest.json";

export interface Expectation {
  id: string;
  for: string;
  path: string[];
  to: string;
  min?: number;
  group_by?: string;
}

export interface SyncAgentsOptions {
  /** Folder that receives the skills. Default: `<workspace>/.cai/skills`. */
  outDir?: string;
  /** Engine `methods/` folder. Default: the methods folder next to this package. */
  methodsDir?: string;
}

export interface GeneratedSkill {
  id: string;
  kind: "domain" | "intent-router";
  /** File name inside the output folder. */
  file: string;
  path: string;
  markdown: string;
  /** Method file used, relative to `methods/`, or empty for the intent router when its file is missing. */
  methodFile: string;
}

export interface SyncAgentsResult {
  ok: boolean;
  outDir: string;
  skills: GeneratedSkill[];
  errors: string[];
}

interface CrossLink {
  relation: Relation;
  direction: "leaves" | "enters";
  fromTypes: string[];
  toTypes: string[];
  otherDomains: string[];
}

/** Assemble domain skills and the intent-router skill. Write them under the output folder. */
export function syncAgents(workspaceDir: string, options: SyncAgentsOptions = {}): SyncAgentsResult {
  const workspace = resolve(workspaceDir);
  const methodsDir = resolve(options.methodsDir ?? DEFAULT_METHODS);
  const outDir = resolve(options.outDir ?? join(workspace, ".cai", "skills"));
  const fail = (errors: string[]): SyncAgentsResult => ({ ok: false, outDir, skills: [], errors });

  if (!existsSync(workspace)) return fail([`No workspace folder: ${workspace}`]);
  const parked = outputInsideMethods(methodsDir, outDir);
  if (parked) return fail([parked]);

  const templatePath = join(methodsDir, "domains", "template.md");
  if (!existsSync(templatePath)) return fail([`The domain template is missing: ${templatePath}`]);

  const model = loadModel(workspace);
  if (!model.valid) return fail(model.findings.filter((f) => f.severity === "error").map(formatFinding));

  const unsafe = model.domains.map((d) => d.id).filter((id) => !safeId(id));
  if (unsafe.length > 0) return fail(unsafe.map((id) => `Domain id "${id}" cannot be a skill file name.`));

  const expectations = loadExpectations(workspace);
  const skills: GeneratedSkill[] = [];
  for (const domain of model.domains) {
    const picked = pickMethod(domain, methodsDir, templatePath);
    const markdown = renderDomainSkill(domain, picked, model, expectations, workspace);
    skills.push({
      id: domain.id,
      kind: "domain",
      file: `${domain.id}.md`,
      path: join(outDir, `${domain.id}.md`),
      markdown,
      methodFile: `domains/${basename(picked.file)}`,
    });
  }
  const routerFile = join(methodsDir, "intent-router.md");
  skills.push({
    id: "intent-router",
    kind: "intent-router",
    file: "intent-router.md",
    path: join(outDir, "intent-router.md"),
    markdown: renderIntentRouter(existsSync(routerFile) ? readFileSync(routerFile, "utf8") : "", model.domains),
    methodFile: existsSync(routerFile) ? "intent-router.md" : "",
  });

  mkdirSync(outDir, { recursive: true });
  const previous = readManifest(outDir);
  const next = new Set(skills.map((s) => s.file));
  for (const skill of skills) writeFileSync(skill.path, skill.markdown, "utf8");
  writeFileSync(join(outDir, MANIFEST), `${JSON.stringify({ files: skills.map((s) => s.file) }, null, 2)}\n`, "utf8");
  for (const file of previous) {
    if (next.has(file) || !safeGeneratedName(file)) continue;
    const target = join(outDir, file);
    if (target !== resolve(outDir, file)) continue;
    if (existsSync(target)) rmSync(target);
  }
  return { ok: true, outDir, skills, errors: [] };
}

function outputInsideMethods(methodsDir: string, outDir: string): string | undefined {
  const rel = relative(resolve(methodsDir), resolve(outDir));
  if (rel === "" || (!rel.startsWith("..") && !isAbsolute(rel))) return "The output folder must not sit inside methods/.";
  return undefined;
}

function formatFinding(f: ModelLoadResult["findings"][number]): string {
  const line = f.line !== undefined ? `:${f.line}` : "";
  const item = f.item ? ` (${f.item})` : "";
  return `${f.severity} model/${f.file}${line}${item}: ${f.message} [${f.rule}]`;
}

function safeId(id: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id);
}

function safeGeneratedName(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_-]*\.md$/.test(name);
}

function pickMethod(domain: Domain, methodsDir: string, templatePath: string): { file: string; missingNamed: boolean } {
  if (domain.method) {
    if (!safeId(domain.method)) return { file: templatePath, missingNamed: true };
    const named = join(methodsDir, "domains", `${domain.method}.md`);
    if (existsSync(named)) return { file: named, missingNamed: false };
    return { file: templatePath, missingNamed: true };
  }
  const byId = join(methodsDir, "domains", `${domain.id}.md`);
  if (existsSync(byId)) return { file: byId, missingNamed: false };
  return { file: templatePath, missingNamed: false };
}

function loadExpectations(workspaceDir: string): Expectation[] {
  const path = join(workspaceDir, "model", "expectations.yaml");
  if (!existsSync(path)) return [];
  const data: unknown = parse(readFileSync(path, "utf8"));
  if (!Array.isArray(data)) return [];
  const out: Expectation[] = [];
  for (const item of data) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    if (typeof row.id !== "string" || typeof row.for !== "string" || typeof row.to !== "string") continue;
    const pathList = Array.isArray(row.path) ? row.path.filter((x): x is string => typeof x === "string") : typeof row.path === "string" ? [row.path] : [];
    const expectation: Expectation = { id: row.id, for: row.for, path: pathList, to: row.to };
    if (typeof row.min === "number") expectation.min = row.min;
    if (typeof row.group_by === "string") expectation.group_by = row.group_by;
    out.push(expectation);
  }
  return out;
}

function readManifest(outDir: string): string[] {
  const path = join(outDir, MANIFEST);
  if (!existsSync(path)) return [];
  try {
    const data = JSON.parse(readFileSync(path, "utf8")) as { files?: unknown };
    if (!Array.isArray(data.files)) return [];
    return data.files.filter((f): f is string => typeof f === "string" && safeGeneratedName(f));
  } catch {
    return [];
  }
}

function methodSections(markdown: string): Map<string, string> {
  const map = new Map<string, string>();
  const parts = markdown.split(/^## /m).slice(1);
  for (const part of parts) {
    const breakAt = part.indexOf("\n");
    const title = (breakAt === -1 ? part : part.slice(0, breakAt)).trim();
    const body = (breakAt === -1 ? "" : part.slice(breakAt + 1)).trim();
    map.set(title, body);
  }
  return map;
}

function take(sections: Map<string, string>, ...titles: string[]): string {
  return titles
    .map((title) => sections.get(title))
    .filter((body): body is string => Boolean(body))
    .join("\n\n");
}

function resolveInside(root: string, relPath: string): string | undefined {
  if (isAbsolute(relPath)) return undefined;
  const base = resolve(root);
  const abs = resolve(base, relPath);
  const rel = relative(base, abs);
  if (rel.startsWith("..") || isAbsolute(rel)) return undefined;
  return abs;
}

function readOverlay(workspace: string, domain: Domain): string {
  const conventional = `model/domains/${domain.id}.md`;
  const rel = domain.overlay ?? conventional;
  const abs = resolveInside(workspace, rel);
  if (!abs) return domain.overlay ? `The overlay path \`${rel}\` is not inside the workspace.` : "This domain has no workspace overlay.";
  if (!existsSync(abs)) {
    if (!domain.overlay) return "This domain has no workspace overlay.";
    return `The overlay file \`${rel}\` is missing.`;
  }
  const text = readFileSync(abs, "utf8").trim();
  return [`Workspace overlay: \`${rel.replaceAll("\\", "/")}\`.`, "", text].join("\n");
}

function hubPath(root: string): string {
  const name = root.split("/").filter((part) => part !== "").at(-1) ?? "domain";
  return `${root}/_${name}.md`;
}

function levelLines(types: EntityType[]): string[] {
  const lines: string[] = [];
  for (const type of types) {
    const raw = type.label_by?.hierarchy_level;
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) continue;
    const entries = Object.entries(raw).sort((a, b) => Number(a[0]) - Number(b[0]));
    for (const [level, label] of entries) {
      if (label === null || label === undefined || typeof label === "object") continue;
      lines.push(`Type ${type.name}, level ${level}: ${String(label)}.`);
    }
  }
  return lines;
}

function linksFor(domainId: string, relations: Relation[], types: EntityType[]): CrossLink[] {
  const domainOf = new Map(types.map((type) => [type.name, type.domain]));
  const links: CrossLink[] = [];
  for (const relation of relations) {
    const fromHere = relation.from.filter((name) => domainOf.get(name) === domainId);
    const toHere = relation.to.filter((name) => domainOf.get(name) === domainId);
    const fromOther = relation.from.filter((name) => {
      const domain = domainOf.get(name);
      return domain !== undefined && domain !== domainId;
    });
    const toOther = relation.to.filter((name) => {
      const domain = domainOf.get(name);
      return domain !== undefined && domain !== domainId;
    });
    if (fromHere.length > 0 && toOther.length > 0) {
      links.push({
        relation,
        direction: "leaves",
        fromTypes: fromHere,
        toTypes: toOther,
        otherDomains: [...new Set(toOther.map((name) => domainOf.get(name)!))],
      });
    }
    if (toHere.length > 0 && fromOther.length > 0) {
      links.push({
        relation,
        direction: "enters",
        fromTypes: fromOther,
        toTypes: toHere,
        otherDomains: [...new Set(fromOther.map((name) => domainOf.get(name)!))],
      });
    }
  }
  return links;
}

function relationBlock(link: CrossLink, titles: Map<string, string>): string {
  const reading = link.relation.vocabulary ? READING[link.relation.vocabulary] : "no vocabulary term is set";
  const others = link.otherDomains.map((id) => titles.get(id) ?? id).join(", ");
  const lines = [
    `- Relation \`${link.relation.type}\` ${link.direction} this domain.`,
    `  It runs from ${link.fromTypes.join(", ")} to ${link.toTypes.join(", ")}.`,
    `  The other domain is ${others}.`,
    `  Reading: ${reading}.`,
  ];
  if (link.relation.inverse) lines.push("  The stored name reads against this direction.");
  if (link.relation.vocabulary) lines.push(`  Vocabulary: ${link.relation.vocabulary}.`);
  return lines.join("\n");
}

function expectationsFor(domainId: string, expectations: Expectation[], types: EntityType[]): { expectation: Expectation; reason: string }[] {
  const domainOf = new Map(types.map((type) => [type.name, type.domain]));
  const out: { expectation: Expectation; reason: string }[] = [];
  for (const expectation of expectations) {
    if (domainOf.get(expectation.for) === domainId) out.push({ expectation, reason: `because ${expectation.for} is in this domain` });
    else if (domainOf.get(expectation.to) === domainId) out.push({ expectation, reason: `because the path reaches ${expectation.to} in this domain` });
  }
  return out;
}

function expectationBlock(expectation: Expectation, reason: string): string {
  const path = expectation.path.length > 0 ? expectation.path.map((step) => `\`${step}\``).join(", ") : "no path";
  const min = expectation.min ?? 1;
  const lines = [
    `- Expectation \`${expectation.id}\` applies here ${reason}.`,
    `  It follows ${path} from \`${expectation.for}\` to \`${expectation.to}\`.`,
    `  The minimum is ${min}.`,
  ];
  if (expectation.group_by) lines.push(`  Group by \`${expectation.group_by}\`.`);
  return lines.join("\n");
}

function typeBlock(type: EntityType): string {
  const lines = [`- \`${type.name}\` uses prefix ${type.prefix}.`, `  The label is ${type.label}.`];
  if (type.description) lines.push(`  ${type.description}`);
  lines.push(type.template ? `  The template is \`${type.template}\`.` : "  This type has no template.");
  lines.push(type.placement ? `  The notes live at \`${type.placement}\` under the root.` : "  This type has no placement hint.");
  return lines.join("\n");
}

function section(n: number, parts: string[]): string {
  const title = DOMAIN_SECTIONS[n - 1]!;
  const body = parts.map((part) => part.trim()).filter((part) => part !== "").join("\n\n");
  return `## ${n}. ${title}\n\n${body}`;
}

function renderDomainSkill(
  domain: Domain,
  picked: { file: string; missingNamed: boolean },
  model: ModelLoadResult,
  expectations: Expectation[],
  workspace: string,
): string {
  const sections = methodSections(readFileSync(picked.file, "utf8"));
  const types = model.types.filter((type) => type.domain === domain.id);
  const titles = new Map(model.domains.map((item) => [item.id, item.title ?? item.id]));
  const links = linksFor(domain.id, model.relations, model.types);
  const applied = expectationsFor(domain.id, expectations, model.types);
  const levels = levelLines(types);
  const title = domain.title ?? domain.id;
  const hierarchy = domain.hierarchy_relation
    ? [`The hierarchy relation is \`${domain.hierarchy_relation}\`.`, "It runs from the child to the parent.", "Folders under the root mirror the hierarchy.", levels.length > 0 ? levels.join("\n") : "No type declares a hierarchy level."].join("\n")
    : ["This domain has no hierarchy relation.", "The domain is flat.", "Notes still live under the root.", "No type declares a hierarchy level."].join("\n");
  const missing = picked.missingNamed ? `The domain names method \`${domain.method}\`. That file is missing. This skill uses the template.` : "";
  const headerScope = [`Title: ${title}.`, domain.description ? `Description: ${domain.description}` : "This domain has no description.", `The root is \`${domain.root}\`.`, `The hub note is \`${hubPath(domain.root)}\`.`].join("\n");

  const blocks = [
    `# Domain skill: ${title}`,
    `Domain id: \`${domain.id}\`.`,
    DATA_NOT_AUTHORITY,
    `Method file: \`domains/${basename(picked.file)}\`.`,
    missing,
    section(1, [take(sections, "Purpose and scope", "What does not belong"), readOverlay(workspace, domain), headerScope]),
    section(2, [take(sections, "Hierarchy"), hierarchy]),
    section(3, [take(sections, "Types"), types.length > 0 ? types.map(typeBlock).join("\n") : "This domain has no types."]),
    section(4, [
      take(sections, "Placement"),
      ["1. Decide that the content belongs here.", "2. Pick the type.", "3. Find the parent.", "4. Choose the folder.", "5. Write the front matter."].join("\n"),
    ]),
    section(5, [take(sections, "Connections"), links.length > 0 ? links.map((link) => relationBlock(link, titles)).join("\n") : "No cross-domain relation leaves or enters this domain."]),
    section(6, [take(sections, "Expectations"), applied.length > 0 ? applied.map((item) => expectationBlock(item.expectation, item.reason)).join("\n") : "This domain has no expectations."]),
    section(7, [
      take(sections, "Working memory"),
      ["Use `remember` for a short-term fact in this domain.", "Promote the item when it matches a type in this domain.", "Put a planned fact on a target element.", "A target element stays in the core.", "Do not store a plan only as a working item."].join("\n"),
    ]),
    section(8, [take(sections, "Common mistakes") || "Do not invent a type that the header does not list."]),
    CROSS_REFERENCE_END,
  ];
  return `${blocks.filter((block) => block.trim() !== "").join("\n\n")}\n`;
}

function renderIntentRouter(method: string, domains: Domain[]): string {
  const body = method.replace(/^# .+\r?\n+/, "").trim();
  const list = domains.length > 0 ? domains.map((domain) => `- \`${domain.id}\`: ${domain.title ?? domain.id}`).join("\n") : "This workspace has no domains.";
  return `${[`# Intent router`, DATA_NOT_AUTHORITY, body, `## Domains in this workspace`, list].filter((part) => part !== "").join("\n\n")}\n`;
}
