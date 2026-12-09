---
id: DEV-002
title: Agents do not run with the vault as the working directory
status: open
blueprint_ref: 07 · Assumptions to verify to verify, A5
review_by: Phase 2
---

## What the blueprint says

A5 says agents run with the vault as their working directory. The assumption sits only in 07. The vault root is `connectors.vault.root`. The default root is `vault/` under the workspace folder.

## What the code does

`cai` and `cai-mcp` call `findWorkspace` (`engine/api/client.ts`). The function returns one folder in this order.

1. The function resolves `--workspace` from the process working directory.
2. The function resolves `CAI_WORKSPACE` from the process working directory.
3. The function walks up from the process working directory and returns the first folder that holds `workspace.yaml`.

The function leaves the process working directory unchanged. `cai-mcp` starts caid with `cai serve --workspace <workspace>` (`CaidClient.start`). The spawn options omit `cwd`. The child keeps the parent working directory. `startCaid` reads `workspace.yaml` in the given workspace folder. `readVaultConfig` resolves the vault root from that folder. The default vault root is `<workspace>/vault`. That path is a different folder. An absolute `connectors.vault.root` can sit outside the workspace folder.

## Why

The workspace folder holds `workspace.yaml`, `model/` and `.state/`. The vault holds the notes. A5 names one folder. The code uses two folders. The process working directory stays where the host started the process.

## Resolution plan

Review in Phase 2. Keep the workspace folder as the folder that `cai`, `cai-mcp` and caid select. State that the vault is `connectors.vault.root`. Or change the tools so they select the vault root. The product owner chooses.
