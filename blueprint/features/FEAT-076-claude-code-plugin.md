---
id: FEAT-076
title: CAI agent skill as a Claude Code plugin
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-18
docs: [04, 05, 06, 07]
source: "Product owner, Dec 17, 2026: CAI MCP gap analysis"
---

# FEAT-076 · CAI agent skill as a Claude Code plugin

## Problem & outcome

The CAI skill reaches Claude Code only as a folder that a person copies by hand. The copy drifts from the tools: it names tools that changed, and it misses new ones. The user also registers `cai-mcp` by hand, in a separate step.

**Outcome.** A Claude Code user installs the CAI skill and the `cai-mcp` registration from the cai repository with two commands. The skill is generated from the one agent guide (FEAT-031), so it changes with the tools. Each release updates the plugin.

## Scope

**In:**

1. **Marketplace.** `.claude-plugin/marketplace.json` at the repository root lists one plugin, `cai`, from `./plugin`.
2. **Plugin.** `plugin/` holds the manifest, the generated skill `skills/cai/SKILL.md` and a launcher for `cai-mcp`.
3. **Settings.** The plugin asks for two optional settings: `workspace` (a folder) and `profile` (an autonomy profile).
4. **Launcher.** The launcher runs the `cai-mcp` that npm installed (06 § Install and upgrade, D52). It passes the settings that are set. Without a workspace, cai-mcp finds it from `CAI_WORKSPACE` or the project folder.
5. **Release.** After npm publishes, the release workflow stamps the plugin version and moves the `release` branch to the tagged tree. Users add the marketplace from that branch.
6. **Install notes** in `plugin/README.md` and `README.md`.

**Out:**

- Plugins for other agents.
- The engine inside the plugin. Users install the npm package (06).
- Hooks and slash commands.
- Auto-update settings. Each user turns them on per marketplace.
- Removing the user's own copy of a CAI skill. The user removes it.

## Acceptance criteria

- AC-076.1: Given the repository, when `.claude-plugin/marketplace.json` is read, then it lists one plugin `cai` with source `./plugin`, and the plugin manifest has the name `cai`.
- AC-076.2: Given the plugin, when its skill is read, then `plugin/skills/cai/SKILL.md` equals the generator output from the agent guide, with `name: cai` and a description.
- AC-076.3: Given the manifest, when it is read, then it registers one MCP server `cai` that runs the launcher, and it declares the user settings `workspace` (a folder) and `profile` (a string), both empty by default.
- AC-076.4: Given the launcher, when it starts with a workspace and a profile, then it runs the installed `cai-mcp` with `--workspace` and `--profile`. With empty values, it passes neither and runs in the project folder.
- AC-076.5: Given no `cai-mcp` on PATH, when the launcher starts, then it exits 1 and its error names `npm install -g @benvdbergh/cai`.
- AC-076.6: Given a release tag `v<x.y.z>`, when the release workflow ends, then the branch `release` holds the tagged tree, and the plugin manifest version is `<x.y.z>`.
- AC-076.7: Given the plugin and the marketplace with the version that the release stamps, when `claude plugin validate --strict` runs on each, then both pass. On `main`, the manifest has no version, and that is the only warning. This is a manual check, recorded in the pull request.

## Decided

- **The launcher sits in `plugin/scripts/`, not `plugin/bin/`.** Claude Code puts a plugin's `bin/` folder on the Bash tool's PATH, and claude.ai and Cowork do not install a plugin that has one.
- **`main` has no plugin version.** A plugin without a version follows the commits of its source. The `release` branch carries the version of each release, so an update reaches users once per release (D61, D65).
- **Two names stay apart.** The plugin's skill loads as `cai:cai`. A user's own skill folder named `cai` also loads, so the install notes tell the user to remove it.

## Open questions

None.
