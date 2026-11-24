// Per-folder enforcement (FEAT-030). Callers import from this folder.
export {
  coverageByFolder,
  DEFAULT_COVERAGE_TARGET,
  enforcedFoldersPath,
  ENFORCED_FOLDERS_FILE,
  type FolderCoverage,
  FolderEnforcementError,
  type FolderFinding,
  folderCoverage,
  folderFindings,
  folderOf,
  type GraduatedFolder,
  graduateFolder,
  meetsCoverageTarget,
  readCoverageTarget,
  readEnforcedFolders,
} from "./enforce.ts";
