// Shared types for scan, plan and apply (FEAT-023).
import type { ModelLoadResult } from "../../model/load.ts";

/** Legacy front matter keys. Apply removes them only when the diff lists the removal (03 · Front matter). */
export const LEGACY_KEYS = ["confidence", "graph_table", "classification_method"] as const;

/** One note the planner sends to the classifier. */
export interface ClassifyNote {
  /** Vault-relative path with `/` separators. */
  path: string;
  /** Parent folder, or "" at the vault root. */
  folder: string;
  title: string;
  summary?: string;
  /** Parsed front matter, or null when the note has none or it cannot be parsed. */
  front_matter: Record<string, unknown> | null;
  /** Values of `tags` and `template`, plus `template/*` keys. */
  template_tags: string[];
  entity_id: string | null;
  /** Absolute file path. The planner sets it so a domain root can be matched on disk. */
  absolutePath?: string;
  /** Absolute vault root. The planner sets it. */
  vaultRoot?: string;
  /** Absolute workspace directory. The planner sets it. */
  workspace?: string;
}

/** The domain a classifier proposes for one note. */
export interface DomainClassification {
  /** A domain id from the loaded model, or null when none is proposed. */
  domain: string | null;
  confidence: number;
  /** How the domain was chosen. The default method is "folder". */
  method: string;
  /** True when the note must wait and must not be written. */
  ambiguous: boolean;
  evidence: string[];
}

/**
 * Domain classifier. Another task owns the real classifier.
 * This feature calls this function and ships a folder default.
 */
export type ClassifyFn = (note: ClassifyNote, model: ModelLoadResult) => DomainClassification | Promise<DomainClassification>;

export interface Scored<T> {
  value: T;
  confidence: number;
  evidence: string[];
  method: string;
}

export interface FrontMatterChange {
  op: "add" | "remove";
  key: string;
  from?: unknown;
  to?: unknown;
}

export interface LinkProposal {
  role: "primary" | "supporting";
  to: string;
  relation: "DESCRIBES";
  cross_domain: boolean;
  confidence: number;
  evidence: string[];
  method: string;
}

export type PlanStatus = "linked" | "planned" | "review" | "hub" | "ignored";

export interface PlanNote {
  path: string;
  folder: string;
  status: PlanStatus;
  /** True when the note is on the review list and must not be written. */
  ambiguous: boolean;
  review_reasons: string[];
  domain: Scored<string | null>;
  type: Scored<string | null>;
  /** Proposed vault-relative path. Apply does not move the file. */
  placement: Scored<string>;
  links: LinkProposal[];
  /** Front matter keys this apply would add or remove. A review note has an empty diff. */
  diff: FrontMatterChange[];
  /** Front matter after the diff. Apply writes it only when the diff is not empty. */
  front_matter: Record<string, unknown>;
  entity_id: string | null;
}

export interface FolderCounts {
  linked: number;
  planned: number;
  review: number;
}

export interface PlanReport {
  dry_run: true;
  notes: PlanNote[];
  /** Paths of ambiguous notes. Apply does not write them. */
  review: string[];
  counts: {
    by_folder: Record<string, FolderCounts>;
    by_domain: Record<string, FolderCounts>;
  };
}

export interface ScanNote {
  path: string;
  folder: string;
  /** True when front matter is absent or a YAML mapping. False when it cannot be used. */
  parseable: boolean;
  has_front_matter: boolean;
  missing_keys: string[];
  legacy_aliases: string[];
  entity_id: string | null;
  template_tags: string[];
  title: string;
  summary?: string;
  front_matter: Record<string, unknown> | null;
  front_matter_error?: string;
}

export interface ScanReport {
  notes: ScanNote[];
  /** Files that are not text notes (01 · Inputs). */
  needs_text: string[];
}

/** One applied batch. Revert is another task. `commit` stays null here. */
export interface IngestBatchRecord {
  id: string;
  files: string[];
  commit: null;
  createdAt: string;
}
