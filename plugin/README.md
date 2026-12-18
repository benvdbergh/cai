# CAI plugin for Claude Code

This plugin connects Claude Code to your CAI knowledge graph (FEAT-076). It holds two parts:

- The `cai` skill: how an agent uses CAI. It is generated from [`methods/agent-guide.md`](../methods/agent-guide.md). Do not edit `skills/cai/SKILL.md`; run `npm run gen:plugin` instead.
- The `cai` MCP server: `scripts/cai-mcp.mjs` starts the `cai-mcp` that you installed with npm.

The plugin does not hold the engine. Install the engine first.

## Install

1. Install the engine (Node.js 22.18 or later):

   ```sh
   npm install -g @benvdbergh/cai
   ```

2. In Claude Code, add the marketplace and install the plugin:

   ```
   /plugin marketplace add benvdbergh/cai#release
   /plugin install cai@benvdbergh-cai
   ```

   From a shell, use `claude plugin marketplace add benvdbergh/cai#release`, then `claude plugin install cai@benvdbergh-cai`.

The `release` branch holds the latest release. It exists after the first release that includes the plugin. Until then, add `benvdbergh/cai` (the default branch).

## Configure

The plugin has two settings. Claude Code shows them in `/config`, and `claude plugin configure cai@benvdbergh-cai` lists them.

| Setting | Use |
| --- | --- |
| `workspace` | The CAI workspace folder. Leave it empty to use `CAI_WORKSPACE`, or the folder that Claude Code opens when it holds a `workspace.yaml`. |
| `profile` | An autonomy profile from `workspace.yaml`. Leave it empty for the general profile. |

To set a value when you install, add `--config workspace=<folder>` to `claude plugin install`.

The plugin registers the MCP server `cai`. If you also registered `cai-mcp` with `claude mcp add`, remove that registration (`claude mcp remove cai`). Otherwise Claude Code lists each tool two times.

## Update

Update the engine with `npm install -g @benvdbergh/cai@latest`. Update the plugin with `claude plugin update cai@benvdbergh-cai`, or turn on auto-update for the marketplace in `/plugin`. Each release changes the plugin version.

## Remove an earlier CAI skill

Two skills with the name `cai` both load. If you copied a CAI skill into `~/.claude/skills/cai/` by hand, delete that folder after you install the plugin.
