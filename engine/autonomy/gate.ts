// Autonomy-level enforcement and the action log (FEAT-006; table in blueprint/01-product.md
// § Autonomy levels). Pure decisions from the workspace settings, plus an append-only log.
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { ConfigError } from "../errors.ts";

export const LEVELS = ["auto", "notify", "propose", "blocked"] as const;
export type Level = (typeof LEVELS)[number];

/** One action class per row of 01 · Autonomy levels, with its default level. */
export const DEFAULT_LEVELS = {
  "notes.edit": "auto",
  "nodes.organize": "auto",
  "core.write": "auto",
  "working.write": "auto",
  "proposals.queue": "auto",
  "ingest.apply": "propose",
  "review.decide": "notify",
  "edge.supersede": "notify", // propose below confidence.trusted unless configured (behaviour 4)
  "working.promote": "propose",
  "working.merge": "propose",
  "node.retire": "notify",
  "bulk.change": "propose",
  "model.change": "propose",
  "viewpoint.change": "notify",
  "target.realize": "propose",
  "external.write": "blocked",
} as const satisfies Record<string, Level>;
export type ActionClass = keyof typeof DEFAULT_LEVELS;
export const ACTION_CLASSES = Object.keys(DEFAULT_LEVELS) as ActionClass[];

export const DEFAULT_PROFILE = "general";
const MATCH_KEYS = ["profile", "domain", "input_type", "target_type"] as const;
type MatchKey = (typeof MATCH_KEYS)[number];

export interface Override {
  class: ActionClass;
  level: Level;
  profile?: string;
  domain?: string;
  input_type?: string;
  target_type?: string;
}

export interface AutonomySettings {
  levels: Partial<Record<ActionClass, Level>>;
  overrides: Override[];
  trusted: number;
  autoConfidence: number;
  promotionAutoConfidence: number;
  promotionPerType: Record<string, number>;
  bulkLimit: number;
}

export class AutonomyConfigError extends ConfigError {
  constructor(message: string) {
    super(message);
    this.name = "AutonomyConfigError";
  }
}

const isClass = (v: unknown): v is ActionClass => typeof v === "string" && (ACTION_CLASSES as string[]).includes(v);
const isLevel = (v: unknown): v is Level => typeof v === "string" && (LEVELS as readonly string[]).includes(v);
const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function threshold(v: unknown, setting: string, fallback: number): number {
  if (v === undefined) return fallback;
  if (typeof v !== "number" || !(v >= 0 && v <= 1)) throw new AutonomyConfigError(`workspace.yaml: ${setting} must be a number from 0 to 1, not ${JSON.stringify(v)}.`);
  return v;
}

/** Read the autonomy settings from a parsed `workspace.yaml` (FEAT-006 behaviour 2). */
export function readAutonomySettings(workspace: unknown): AutonomySettings {
  const cfg = obj(workspace);
  if (cfg.autonomy !== undefined && (typeof cfg.autonomy !== "object" || cfg.autonomy === null || Array.isArray(cfg.autonomy))) {
    throw new AutonomyConfigError("workspace.yaml: autonomy must be a map of action class to level, with an optional overrides list.");
  }
  const autonomy = obj(cfg.autonomy);
  const levels: Partial<Record<ActionClass, Level>> = {};
  for (const [key, value] of Object.entries(autonomy)) {
    if (key === "overrides") continue;
    if (!isClass(key)) throw new AutonomyConfigError(`workspace.yaml: autonomy.${key} is not an action class (${ACTION_CLASSES.join(", ")}).`);
    if (!isLevel(value)) throw new AutonomyConfigError(`workspace.yaml: autonomy.${key} must be one of ${LEVELS.join(", ")}, not ${JSON.stringify(value)}.`);
    levels[key] = value;
  }
  const overrides: Override[] = [];
  const list = autonomy.overrides ?? [];
  if (!Array.isArray(list)) throw new AutonomyConfigError("workspace.yaml: autonomy.overrides must be a list.");
  list.forEach((raw, i) => {
    const o = obj(raw);
    const where = `workspace.yaml: autonomy.overrides[${i}]`;
    if (!isClass(o.class)) throw new AutonomyConfigError(`${where}.class ${JSON.stringify(o.class)} is not an action class.`);
    if (!isLevel(o.level)) throw new AutonomyConfigError(`${where}.level must be one of ${LEVELS.join(", ")}, not ${JSON.stringify(o.level)}.`);
    const entry: Override = { class: o.class, level: o.level };
    for (const k of Object.keys(o)) {
      if (k !== "class" && k !== "level" && !(MATCH_KEYS as readonly string[]).includes(k)) throw new AutonomyConfigError(`${where} has unknown key "${k}".`);
    }
    for (const k of MATCH_KEYS) {
      if (o[k] === undefined) continue;
      if (typeof o[k] !== "string" || o[k] === "") throw new AutonomyConfigError(`${where}.${k} must be a name.`);
      entry[k] = o[k] as string;
    }
    if (!MATCH_KEYS.some((k) => entry[k] !== undefined)) throw new AutonomyConfigError(`${where} needs at least one of ${MATCH_KEYS.join(", ")}.`);
    overrides.push(entry);
  });
  // v1 makes no external writes (00 · Non-goals): nothing may lift external.write.
  const lifted = [levels["external.write"], ...overrides.filter((o) => o.class === "external.write").map((o) => o.level)].find((l) => l !== undefined && l !== "blocked");
  if (lifted) throw new AutonomyConfigError(`workspace.yaml: external.write is blocked in v1 and cannot be set to ${lifted}.`);

  const confidence = obj(cfg.confidence);
  const promotion = obj(cfg.promotion);
  const ingest = obj(cfg.ingest);
  const perType: Record<string, number> = {};
  for (const [type, v] of Object.entries(obj(promotion.per_type))) {
    const t = obj(v).auto_confidence;
    if (t !== undefined) perType[type] = threshold(t, `promotion.per_type.${type}.auto_confidence`, 0);
  }
  const bulk = ingest.bulk_limit ?? 25;
  if (typeof bulk !== "number" || !Number.isInteger(bulk) || bulk < 0) throw new AutonomyConfigError(`workspace.yaml: ingest.bulk_limit must be a whole number of files, not ${JSON.stringify(bulk)}.`);
  return {
    levels,
    overrides,
    trusted: threshold(confidence.trusted, "confidence.trusted", 0.7),
    autoConfidence: threshold(confidence.auto, "confidence.auto", 0.85),
    promotionAutoConfidence: threshold(promotion.auto_confidence, "promotion.auto_confidence", 0.85),
    promotionPerType: perType,
    bulkLimit: bulk,
  };
}

export interface Action {
  class: ActionClass;
  /** `user` for actions the user performs in the Studio or with the CLI; they need no level. */
  actor: "agent" | "user";
  profile?: string;
  domain?: string;
  input_type?: string;
  target_type?: string;
  confidence?: number;
  /** Files the action changes, for the bulk limit. */
  files?: number;
  /** For the action log: the node, edge or file IDs the action concerns, and a short summary. */
  targets?: string[];
  summary?: string;
}

export type Outcome = "execute" | "queue" | "refuse";

export interface Decision {
  /** The class the action was decided as (a bulk action becomes `bulk.change`). */
  class: ActionClass;
  level: Level | "user";
  outcome: Outcome;
  /** True when the action is reported in the notifications list. */
  notify: boolean;
  reason: string;
}

const RANK: Record<Level, number> = { auto: 0, notify: 1, propose: 2, blocked: 3 };

function configuredLevel(settings: AutonomySettings, cls: ActionClass, action: Action): { level: Level; source: string } | undefined {
  const facts: Record<MatchKey, string | undefined> = { profile: action.profile ?? DEFAULT_PROFILE, domain: action.domain, input_type: action.input_type, target_type: action.target_type };
  let best: { override: Override; keys: number } | undefined;
  for (const o of settings.overrides) {
    if (o.class !== cls) continue;
    const keys = MATCH_KEYS.filter((k) => o[k] !== undefined);
    if (!keys.every((k) => o[k] === facts[k])) continue;
    if (!best || keys.length > best.keys || (keys.length === best.keys && RANK[o.level] > RANK[best.override.level])) best = { override: o, keys: keys.length };
  }
  if (best) {
    const by = MATCH_KEYS.filter((k) => best.override[k] !== undefined).map((k) => `${k} ${best.override[k]}`).join(", ");
    return { level: best.override.level, source: `override for ${by}` };
  }
  const level = settings.levels[cls];
  return level ? { level, source: `autonomy.${cls}` } : undefined;
}

/** Decide one action (FEAT-006 behaviours 3 to 5). Pure: no logging. */
export function decide(settings: AutonomySettings, action: Action): Decision {
  let cls = action.class;
  const bulk = (cls === "nodes.organize" || cls === "notes.edit") && (action.files ?? 0) > settings.bulkLimit;
  if (bulk) cls = "bulk.change";
  if (action.actor === "user") return { class: cls, level: "user", outcome: "execute", notify: false, reason: "A user action needs no autonomy level." };
  if (action.confidence !== undefined && !Number.isFinite(action.confidence)) {
    return { class: cls, level: "blocked", outcome: "refuse", notify: false, reason: `Confidence ${action.confidence} is not a number from 0 to 1.` };
  }
  if ((action.class === "nodes.organize" || action.class === "notes.edit") && !(Number.isInteger(action.files) && action.files! >= 0)) {
    return { class: cls, level: "blocked", outcome: "refuse", notify: false, reason: `${action.class} needs the number of files it changes.` };
  }

  const configured = configuredLevel(settings, cls, action);
  let level: Level;
  let reason: string;
  const conf = action.confidence;
  const below = (t: number) => conf === undefined || conf < t;
  if (configured) {
    level = configured.level;
    reason = `Level ${level} from ${configured.source}.`;
  } else if (cls === "edge.supersede") {
    level = below(settings.trusted) ? "propose" : "notify";
    reason = `Default for edge.supersede at confidence ${conf ?? "unknown"} (trusted at ${settings.trusted}).`;
  } else {
    level = DEFAULT_LEVELS[cls];
    reason = `Default level ${level} for ${cls}.`;
  }
  if (bulk) reason = `More than ${settings.bulkLimit} files, so decided as bulk.change. ${reason}`;

  if (cls === "working.merge" && (level === "auto" || level === "notify")) {
    level = "propose";
    reason += " A merge into the core always waits for a person.";
  }
  if (level === "auto" || level === "notify") {
    const cut =
      cls === "core.write" ? { t: settings.trusted, name: "confidence.trusted" }
      : cls === "ingest.apply" ? { t: settings.autoConfidence, name: "confidence.auto" }
      : cls === "working.promote"
        ? { t: (action.target_type ? settings.promotionPerType[action.target_type] : undefined) ?? settings.promotionAutoConfidence, name: "promotion.auto_confidence" }
        : undefined;
    // core.write: only edges and classifications carry a confidence that can fall below trust.
    if (cut && !(cls === "core.write" && conf === undefined) && below(cut.t)) {
      return { class: cls, level, outcome: "queue", notify: false, reason: `${reason} Confidence ${conf ?? "unknown"} is below ${cut.name} (${cut.t}), so it waits in the review queue.` };
    }
  }
  const outcome: Outcome = level === "blocked" ? "refuse" : level === "propose" ? "queue" : "execute";
  return { class: cls, level, outcome, notify: level === "notify", reason };
}

export interface LogEntry extends Decision {
  at: string;
  actor: Action["actor"];
  profile: string | null;
  requested_class: ActionClass;
  targets: string[];
  summary: string | null;
}

/** The autonomy gate caid holds: decides an action and appends the decision to the action log. */
export class AutonomyGate {
  #settings: AutonomySettings;
  readonly logPath: string;
  constructor(settings: AutonomySettings, logPath: string) {
    this.#settings = settings;
    this.logPath = logPath;
  }

  /** The levels in force. */
  get settings(): AutonomySettings {
    return this.#settings;
  }

  /** Apply changed levels from workspace.yaml; the next decision uses them (B-9). */
  update(settings: AutonomySettings): void {
    this.#settings = settings;
  }

  check(action: Action): Decision {
    const decision = decide(this.settings, action);
    this.writeLog(action, decision);
    return decision;
  }

  /** Record a held decision. `check` records the result of `decide` instead. */
  record(action: Action, decision: Decision): void {
    this.writeLog(action, decision);
  }

  private writeLog(action: Action, decision: Decision): void {
    const entry: LogEntry = {
      at: new Date().toISOString(),
      actor: action.actor,
      profile: action.actor === "agent" ? (action.profile ?? DEFAULT_PROFILE) : null,
      requested_class: action.class,
      ...decision,
      targets: action.targets ?? [],
      summary: action.summary ?? null,
    };
    mkdirSync(dirname(this.logPath), { recursive: true });
    appendFileSync(this.logPath, `${JSON.stringify(entry)}\n`);
  }
}
