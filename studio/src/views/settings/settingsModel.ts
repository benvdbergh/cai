// Settings catalog for the Studio Settings view (FEAT-041).
// The defaults come from the settings index in 06 and the owner tables.
// The view reads a fixture. The view does not write a file.

export const LEVELS = ["auto", "notify", "propose", "blocked"] as const;
export type Level = (typeof LEVELS)[number];

export type SettingControl = "text" | "level" | "readonly";
export type SettingSection = "appearance" | "autonomy" | "ranking" | "thresholds";

export interface SettingRow {
  key: string;
  defaultValue: string;
  meaning: string;
  section: SettingSection;
  control: SettingControl;
  disableLevels?: Level[];
  note?: string;
}

export interface SettingsOverride {
  classId: string;
  level: string;
  profile: string;
  domain: string;
  inputType: string;
  targetType: string;
}

export interface SettingsFixture {
  yaml: string;
  status?: "ready" | "loading" | "error" | "empty";
  hostedProvider?: boolean;
  errorDetail?: string;
}

export interface HealthCheckDefault {
  name: string;
  warn: string;
  fail: string;
}

export interface ScheduleDefault {
  name: string;
  trigger: string;
}

export interface ModelFileRow {
  file: string;
  what: string;
}

const level = (
  id: string,
  meaning: string,
  defaultValue: Level,
  note?: string,
  disableLevels?: Level[],
): SettingRow => ({
  key: `autonomy.${id}`,
  defaultValue,
  meaning,
  section: "autonomy",
  control: "level",
  note,
  disableLevels,
});

const text = (key: string, defaultValue: string, meaning: string, section: SettingSection = "thresholds"): SettingRow => ({
  key,
  defaultValue,
  meaning,
  section,
  control: "text",
});

const rank = (key: string, defaultValue: string, meaning: string): SettingRow => text(key, defaultValue, meaning, "ranking");

const frozen = (key: string, defaultValue: string, meaning: string): SettingRow => ({
  key,
  defaultValue,
  meaning,
  section: "thresholds",
  control: "readonly",
});

/** Every key in the 06 settings index, with the owner default. */
export const indexRows: SettingRow[] = [
  text("connectors.vault.root", "vault/", "Root folder of the vault."),
  text("excluded_folders", "none", "Folders that ingest skips."),
  text("folders.inbox", '["TO BE SORTED"]', "Inbox folder names."),
  text("ingest.watch_folders", '["TO BE SORTED"]', "Folders that the ingest watch reads."),
  text("folders.reviews", "reviews", "Folder for the review notes."),
  text("confidence.trusted", "0.7", "Trust threshold for apply all trusted."),
  text("confidence.floor", "0.4", "Score below which the engine creates nothing."),
  text("confidence.ambiguity_margin", "0.1", "Gap that marks two candidates as ambiguous."),
  text("confidence.auto", "0.85", "Score that auto ingest applies."),
  level("notes.edit", "Edit notes in the vault.", "auto"),
  level("nodes.organize", "Create, rename, or move nodes and notes (up to 25 files).", "auto"),
  level("core.write", "Agent writes to the core through MCP.", "auto", "Edges below the trust threshold wait in the review queue."),
  level("working.write", "Write working-layer nodes and edges.", "auto"),
  level("proposals.queue", "Classify and queue proposals.", "auto"),
  level("ingest.apply", "Apply ingest items without a person deciding.", "propose", "At level auto, items at or above confidence.auto are applied."),
  level("review.decide", "Decide edges that wait in the review queue.", "notify"),
  level("edge.supersede", "Supersede a core edge.", "notify", "Notify at confidence 0.7 or above. Propose below 0.7."),
  level("working.promote", "Promote a working item to the core.", "propose", "At level auto, promote at or above promotion.auto_confidence."),
  level("working.merge", "Merge a working node into a core node.", "propose", "Do not set this class to auto.", ["auto"]),
  level("node.retire", "Retire a node.", "notify"),
  level("bulk.change", "Hard-delete nodes, or change more than 25 files.", "propose", "This limit includes a folder move."),
  level("model.change", "Change domains, types, relations, or expectations.", "propose"),
  level("viewpoint.change", "Create, edit, or delete a saved viewpoint.", "notify"),
  level("target.realize", "Realize a target element.", "propose"),
  level("external.write", "External writes of any kind.", "blocked", "Do not lift this class in v1.", ["auto", "notify", "propose"]),
  text("validation.enforced_folders", "none", "Folders where a tier 1 error blocks."),
  text("ingest.coverage_target", "0.95", "Coverage that lets a folder graduate."),
  text("ingest.extract", "[decisions, entities, actions]", "Items that ingest extracts from notes."),
  text("ingest.bulk_limit", "25", "File count that needs approval."),
  text("promotion.min_evidence", "2", "Evidence count before a candidate."),
  text("promotion.min_confidence", "0.4", "Score below which no candidate is made."),
  text("promotion.auto_confidence", "0.85", "Score that auto promotion uses."),
  text("promotion.per_type", "none", "Promotion override for one target type."),
  text("resolution.merge_threshold", "0.9", "Similarity that queues a merge."),
  text("working.extract_from_notes", "off", "Extract working items from weak notes."),
  rank("ranking.core.layer_weight", "1.0", "Layer weight in the rank product."),
  rank("ranking.core.half_life_days", "180", "Half-life in days for priority decay."),
  rank("ranking.core.floor", "0.7", "Lowest priority after decay."),
  rank("ranking.core.use_bonus", "0.02", "Priority bonus for one use."),
  rank("ranking.core.max_bonus", "0.2", "Highest use bonus."),
  rank("ranking.working.layer_weight", "0.6", "Layer weight in the rank product."),
  rank("ranking.working.half_life_days", "30", "Half-life in days for priority decay."),
  rank("ranking.working.floor", "0.1", "Lowest priority after decay."),
  rank("ranking.working.use_bonus", "0.02", "Priority bonus for one use."),
  rank("ranking.working.max_bonus", "0.2", "Highest use bonus."),
  text("embedding.provider", "local", "Provider that embeds text."),
  text("agent.provider", "none", "Provider for agent steps in automations."),
  text("embedding.idle_minutes", "10", "Idle minutes before the local model stops."),
  text("embedding.dimensions", "768", "Size of each embedding vector."),
  text("embedding.model", "nomic-embed-text", "Model that the local runtime embeds with."),
  frozen("schedules.*", "per automation", "Schedule for each automation."),
  text("ports.caid", "7421", "Local port for caid."),
  text("ports.embedding", "11434", "Local port for the embedding runtime."),
  frozen("health.thresholds.*", "warn and fail columns in 01", "Warn and fail points for each health check."),
  frozen("health.weights.*", "no numeric default", "Health score weights with no numeric default."),
  {
    key: "studio.highlight_color",
    defaultValue: "theme",
    meaning: "Accent for selection, focus, and primary buttons.",
    section: "appearance",
    control: "text",
  },
];

export const indexedKeys = indexRows.map((row) => row.key);

export const autonomyRows = indexRows.filter((row) => row.section === "autonomy");

export const HEALTH_CHECKS: HealthCheckDefault[] = [
  { name: "Note coverage", warn: "below 90%", fail: "below 70%" },
  { name: "Front matter validity", warn: "below 95%", fail: "below 85%" },
  { name: "Expectations", warn: "below 70%", fail: "below 40%" },
  { name: "Question readiness", warn: "below 70%", fail: "below 40%" },
  { name: "Viewpoint validity", warn: "any", fail: "above 3" },
  { name: "Domain placement", warn: "below 95% placed", fail: "below 80% placed" },
  { name: "Hierarchy drift", warn: "any", fail: "not applicable" },
  { name: "Orphan nodes", warn: "above 5%", fail: "above 15%" },
  { name: "Dangling references", warn: "any", fail: "above 10" },
  { name: "Edges missing evidence", warn: "any", fail: "above 5%" },
  { name: "Unmapped relations", warn: "any", fail: "not applicable" },
  { name: "Low-confidence edges", warn: "above 20% or older than 30 days", fail: "above 40%" },
  { name: "Cardinality conflicts", warn: "any", fail: "above 5" },
  { name: "Staleness", warn: "above 10%", fail: "above 25%" },
  { name: "Source freshness", warn: "above 1 day", fail: "above 7 days" },
  { name: "Source link integrity", warn: "any", fail: "above 5%" },
  { name: "Duplicate detection", warn: "any pair", fail: "not applied" },
  { name: "Working duplicates", warn: "above 10", fail: "above 50" },
  { name: "Promotion backlog", warn: "above 50 or older than 30 days", fail: "above 200 or older than 90 days" },
  { name: "Inbox age", warn: "any older than 7 days", fail: "any older than 30 days" },
  { name: "Projection in sync", warn: "not applicable", fail: "any difference" },
];

export const SCHEDULES: ScheduleDefault[] = [
  { name: "Vault scan and front matter repair", trigger: "Manual, per folder" },
  { name: "Session sync", trigger: "End of an agent session" },
  { name: "Question-driven ingestion", trigger: "Manual, or when a viewpoint that names a question is saved" },
  { name: "Three-level improvement review", trigger: "Weekly" },
  { name: "Weekly vault review", trigger: "Monday 07:00" },
  { name: "Domain tree review", trigger: "Monthly, or manual per domain" },
  { name: "Working memory digest", trigger: "Weekly" },
  { name: "Completeness report", trigger: "Monthly, or manual per type or domain" },
  { name: "Source link report", trigger: "Daily" },
  { name: "Ownership sweep", trigger: "After an org chart import" },
];

export const MODEL_FILES: ModelFileRow[] = [
  { file: "model/domains.yaml", what: "The file lists each domain, the folder root, and the hierarchy relation." },
  { file: "model/types.yaml", what: "The file lists the entity types." },
  { file: "model/relations.yaml", what: "The file lists the relation catalog." },
  { file: "model/expectations.yaml", what: "The file lists the completeness rules." },
  { file: "model/domains/", what: "The folder holds one overlay for each domain." },
  { file: "model/viewpoints/", what: "The folder holds one file for each saved viewpoint." },
  { file: "model/templates/", what: "The folder holds the note templates." },
];

export const FIXTURE_YAML = [
  "name: Example workspace",
  "embedding:",
  "  provider: local",
  "agent:",
  "  provider: none",
  "studio:",
  "  highlight_color: theme",
  "",
].join("\n");

export const defaultFixture: SettingsFixture = {
  yaml: FIXTURE_YAML,
  status: "ready",
  hostedProvider: false,
};

export function isHighlight(value: string): boolean {
  return value === "theme" || /^#[0-9a-fA-F]{6}$/.test(value);
}

export function isLevel(value: string): value is Level {
  return (LEVELS as readonly string[]).includes(value);
}

function stripInlineComment(text: string): string {
  let quoted = "";
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' || char === "'") quoted = quoted === char ? "" : quoted || char;
    if (char === "#" && !quoted && (i === 0 || text[i - 1] === " ")) return text.slice(0, i).trimEnd();
  }
  return text;
}

function parseScalar(raw: string): string {
  const text = raw.trim();
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) return text.slice(1, -1);
  return text;
}

function parseFlow(rest: string): unknown {
  if (rest.startsWith("[") && rest.endsWith("]")) {
    const inner = rest.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(",").map((part) => parseScalar(part));
  }
  return parseScalar(rest);
}

function splitKey(text: string): { key: string; rest: string } | null {
  const index = text.indexOf(":");
  if (index <= 0) return null;
  return { key: text.slice(0, index).trim(), rest: text.slice(index + 1).trim() };
}

/** Read a small workspace.yaml subset. Keys may contain dots, as autonomy class ids do. */
export function parseWorkspaceYaml(yaml: string): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  const stack: { indent: number; value: Record<string, unknown> | unknown[] }[] = [{ indent: -1, value: root }];
  const items: { indent: number; text: string }[] = [];
  for (const raw of yaml.split(/\r?\n/)) {
    const trimmed = raw.trimStart();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const text = stripInlineComment(trimmed).trim();
    if (!text) continue;
    items.push({ indent: raw.length - trimmed.length, text });
  }
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item) continue;
    const { indent, text } = item;
    while (stack.length > 1 && indent <= (stack[stack.length - 1]?.indent ?? -1)) stack.pop();
    const parent = stack[stack.length - 1]?.value ?? root;
    if (text.startsWith("- ")) {
      if (!Array.isArray(parent)) continue;
      const body = text.slice(2).trim();
      const pair = splitKey(body);
      if (pair) {
        const map: Record<string, unknown> = {};
        map[pair.key] = pair.rest === "" ? {} : parseFlow(pair.rest);
        parent.push(map);
        stack.push({ indent, value: map });
      } else {
        parent.push(parseFlow(body));
      }
      continue;
    }
    if (Array.isArray(parent)) continue;
    const pair = splitKey(text);
    if (!pair) continue;
    if (pair.rest === "") {
      const next = items[i + 1];
      const child: Record<string, unknown> | unknown[] = next && next.indent > indent && next.text.startsWith("- ") ? [] : {};
      parent[pair.key] = child;
      stack.push({ indent, value: child });
    } else {
      parent[pair.key] = parseFlow(pair.rest);
    }
  }
  return root;
}

function formatUnknown(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((part) => {
      const text = String(part);
      return /[\s"]/.test(text) ? JSON.stringify(text) : text;
    }).join(", ")}]`;
  }
  if (value && typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export function readSetting(tree: Record<string, unknown>, key: string): unknown {
  if (key.startsWith("autonomy.")) {
    const id = key.slice("autonomy.".length);
    const autonomy = tree.autonomy;
    if (!autonomy || typeof autonomy !== "object" || Array.isArray(autonomy)) return undefined;
    return (autonomy as Record<string, unknown>)[id];
  }
  let current: unknown = tree;
  for (const part of key.split(".")) {
    if (!current || typeof current !== "object" || Array.isArray(current)) return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

export function shownValue(tree: Record<string, unknown>, row: SettingRow): string {
  const raw = readSetting(tree, row.key);
  if (row.control === "level") {
    const levelValue = raw === undefined ? row.defaultValue : formatUnknown(raw);
    if (!isLevel(levelValue) || row.disableLevels?.includes(levelValue)) return row.defaultValue;
    return levelValue;
  }
  if (raw === undefined) return row.defaultValue;
  return formatUnknown(raw);
}

export function valuesFromYaml(yaml: string): Record<string, string> {
  const tree = parseWorkspaceYaml(yaml);
  const values: Record<string, string> = {};
  for (const row of indexRows) values[row.key] = shownValue(tree, row);
  return values;
}

/**
 * A level in the yaml that the view cannot show: an unknown level, or one that the row disables.
 * The draft shows the default for it. This list keeps the raw value so that the view can flag it.
 */
export function illegalLevels(yaml: string): { key: string; raw: string }[] {
  const tree = parseWorkspaceYaml(yaml);
  const found: { key: string; raw: string }[] = [];
  for (const row of autonomyRows) {
    const raw = readSetting(tree, row.key);
    if (raw === undefined) continue;
    const value = formatUnknown(raw);
    if (!isLevel(value) || row.disableLevels?.includes(value)) found.push({ key: row.key, raw: value });
  }
  return found;
}

export function readOverrides(tree: Record<string, unknown>): SettingsOverride[] {
  const autonomy = tree.autonomy;
  if (!autonomy || typeof autonomy !== "object" || Array.isArray(autonomy)) return [];
  const list = (autonomy as Record<string, unknown>).overrides;
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const row = item as Record<string, unknown>;
    return [{
      classId: String(row.class ?? ""),
      level: String(row.level ?? ""),
      profile: typeof row.profile === "string" ? row.profile : "",
      domain: typeof row.domain === "string" ? row.domain : "",
      inputType: typeof row.input_type === "string" ? row.input_type : "",
      targetType: typeof row.target_type === "string" ? row.target_type : "",
    }];
  });
}

export function emptyOverride(): SettingsOverride {
  return { classId: "ingest.apply", level: "propose", profile: "", domain: "", inputType: "", targetType: "" };
}

export function overrideError(override: SettingsOverride): string | null {
  if (!override.classId || !override.level) return "Choose a class and a level.";
  if (override.classId === "external.write" && override.level !== "blocked") return "Do not lift external.write in v1.";
  if (override.classId === "working.merge" && override.level === "auto") return "Do not set working.merge to auto.";
  if (!override.profile && !override.domain && !override.inputType && !override.targetType) {
    return "Add a profile, a domain, an input type, or a target type.";
  }
  return null;
}

export function overrideLine(override: SettingsOverride): string {
  const match = [
    override.profile ? `profile ${override.profile}` : "",
    override.domain ? `domain ${override.domain}` : "",
    override.inputType ? `input_type ${override.inputType}` : "",
    override.targetType ? `target_type ${override.targetType}` : "",
  ].filter(Boolean).join(", ");
  return `~ autonomy.overrides: + ${override.classId} ${override.level}, ${match}`;
}

export function buildDiff(initial: Record<string, string>, draft: Record<string, string>, added: SettingsOverride[]): string[] {
  const lines: string[] = [];
  for (const row of indexRows) {
    if (row.control === "readonly") continue;
    const next = draft[row.key] ?? "";
    const previous = initial[row.key] ?? "";
    if (row.key === "studio.highlight_color" && !isHighlight(next)) continue;
    if (next !== previous) lines.push(`~ ${row.key}: ${previous} -> ${next}`);
  }
  for (const override of added) lines.push(overrideLine(override));
  return lines;
}

export function highlightCss(draft: string, saved: string): string {
  if (isHighlight(draft)) return draft;
  if (isHighlight(saved)) return saved;
  return "theme";
}
