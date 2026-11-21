# connectors/

One folder per connector: `vault/`, `confluence/` (links only), `jira/`, `orgchart/` (→ blueprint/05-interfaces.md § Connector catalog). Confluence, Jira and the org chart are empty until Phase 4.

| Folder | What |
| --- | --- |
| `vault/` | Vault connector (FEAT-007): `checkVault(workspaceDir)` lists the vault files added, modified, deleted or renamed since the last saved check, Git first with a content-hash fallback (→ blueprint/04-architecture.md § Change detection); `readVaultFile` reads one file with its hash |
