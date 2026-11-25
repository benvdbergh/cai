// Scan, plan and apply (FEAT-023).
export { appendIngestBatch, ingestBatchPath } from "./batch.ts";
export { defaultClassify, domainRootOnDisk, vaultPrefix } from "./default-classify.ts";
export { applyVault, type ApplyAdmit, type ApplyOptions, type ApplyResult, type LinkFinding, renderNote } from "./apply.ts";
export { planVault, type PlanOptions } from "./plan.ts";
export { scanVault, type ScanOptions } from "./scan.ts";
export type {
  ClassifyFn,
  ClassifyNote,
  DomainClassification,
  FolderCounts,
  FrontMatterChange,
  IngestBatchRecord,
  LinkProposal,
  PlanNote,
  PlanReport,
  PlanStatus,
  ScanNote,
  ScanReport,
  Scored,
} from "./types.ts";
export { LEGACY_KEYS } from "./types.ts";
