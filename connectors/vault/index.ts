// Vault connector (FEAT-007; 05 · Connector catalog, 04 · Change detection).
export { DEFAULT_VAULT_ROOT, isSkipped, normalizeFolder, readVaultConfig, type VaultConfig, VaultError } from "./config.ts";
export { type ChangeKind, type CheckMode, type CheckOptions, checkVault, readVaultFile, type VaultChange, type VaultCheck, type VaultFile, VaultPathError, vaultPaths } from "./vault.ts";
