// One loader for workspace.yaml (codebase optimization review, B-9; 06 · Settings).
// Every reader parses the file here. caid keeps one live copy, parsed again after its own writes
// and when the file changes on disk, so a saved setting applies without a restart (D50).
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "yaml";
import { ConfigError } from "../errors.ts";

export const WORKSPACE_FILE = "workspace.yaml";

/** A parsed workspace.yaml, or a section of one. */
export type ConfigDoc = Record<string, unknown>;

/** workspace.yaml cannot be read or is not YAML. */
export class WorkspaceFileError extends ConfigError {
  constructor(message: string) {
    super(message);
    this.name = "WorkspaceFileError";
  }
}

/** The path of a workspace's settings file. */
export function workspaceFile(workspaceDir: string): string {
  return join(resolve(workspaceDir), WORKSPACE_FILE);
}

/** `value` when it is a map, else an empty one. Settings code reads sections with it. */
export function section(value: unknown): ConfigDoc {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as ConfigDoc) : {};
}

/** Parse the text of a workspace.yaml. A file that is empty or not a map reads as `{}`. */
export function parseWorkspaceText(text: string): ConfigDoc {
  try {
    return section(parse(text));
  } catch (e) {
    throw new WorkspaceFileError(`workspace.yaml cannot be parsed: ${(e as Error).message}`);
  }
}

/**
 * Read and parse a workspace's workspace.yaml. A missing file reads as `{}` (every setting takes
 * its default), unless `required` is set. Throws WorkspaceFileError when the file is not YAML.
 */
export function readWorkspaceDoc(workspaceDir: string, options: { required?: boolean } = {}): ConfigDoc {
  const file = workspaceFile(workspaceDir);
  if (!existsSync(file)) {
    if (options.required) throw new WorkspaceFileError(`${file} does not exist.`);
    return {};
  }
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (e) {
    throw new WorkspaceFileError(`workspace.yaml cannot be read: ${(e as Error).message}`);
  }
  return parseWorkspaceText(text);
}

/** What identifies one version of the file on disk. */
function stampOf(file: string): string {
  try {
    const s = statSync(file, { bigint: true });
    return `${s.mtimeNs}:${s.ctimeNs}:${s.size}:${s.ino}`;
  } catch {
    return "missing";
  }
}

export interface LiveConfigOptions<T> {
  /** Runs after the settings changed, with the new ones. */
  onChange?: (settings: T, doc: ConfigDoc) => void;
  /** An edit that cannot be applied: the last good settings stay in force. Defaults to stderr. */
  onError?: (error: Error) => void;
}

/**
 * workspace.yaml held by a long-running process (caid). It is parsed once; `current()` parses it
 * again when the file changed on disk, and `reload()` does so at once, for a write of the
 * process's own. `derive` turns the document into typed settings and throws on an invalid value;
 * an edit that fails keeps the last good settings and is reported once.
 */
export class LiveWorkspaceConfig<T> {
  readonly file: string;
  #derive: (doc: ConfigDoc) => T;
  #options: LiveConfigOptions<T>;
  #stamp: string;
  #doc: ConfigDoc;
  #settings: T;
  #failedStamp: string | undefined;

  /** Reads the file now; throws when it is missing, not YAML, or `derive` refuses it. */
  constructor(workspaceDir: string, derive: (doc: ConfigDoc) => T, options: LiveConfigOptions<T> = {}) {
    this.file = workspaceFile(workspaceDir);
    this.#derive = derive;
    this.#options = options;
    this.#stamp = stampOf(this.file);
    this.#doc = readWorkspaceDoc(workspaceDir, { required: true });
    this.#settings = derive(this.#doc);
  }

  /** The parsed document in force. */
  get doc(): ConfigDoc {
    this.refresh();
    return this.#doc;
  }

  /** The typed settings in force. */
  get settings(): T {
    this.refresh();
    return this.#settings;
  }

  /** Parse the file again if it changed on disk since the last read. Cheap: one stat. */
  refresh(): void {
    const stamp = stampOf(this.file);
    if (stamp === this.#stamp || stamp === this.#failedStamp) return;
    this.#load(stamp);
  }

  /** Parse the file again now, whatever its stamp says. Call it after writing the file. */
  reload(): void {
    this.#load(stampOf(this.file));
  }

  #load(stamp: string): void {
    let doc: ConfigDoc;
    let settings: T;
    try {
      if (stamp === "missing") throw new WorkspaceFileError(`${this.file} is missing.`);
      doc = parseWorkspaceText(readFileSync(this.file, "utf8"));
      settings = this.#derive(doc);
    } catch (e) {
      // Report a broken edit once; the settings already in force stay.
      if (this.#failedStamp !== stamp) {
        this.#failedStamp = stamp;
        const error = e instanceof Error ? e : new Error(String(e));
        (this.#options.onError ?? ((err: Error) => console.error(`caid: kept the previous settings, because ${err.message}`)))(error);
      }
      return;
    }
    this.#stamp = stamp;
    this.#failedStamp = undefined;
    this.#doc = doc;
    this.#settings = settings;
    this.#options.onChange?.(settings, doc);
  }
}
