# CAI: Corporate AI Infrastructure

**A second brain for a job that spans the company, shared by you and your AI agents.**

CAI keeps what you know, produce and touch at work in one local knowledge graph, mapped in your company's own terms. Your Markdown notes and the platforms where detail lives (wikis, ticketing tools, document stores) are linked into the graph, so there is one place to look instead of ten. You and any agent that speaks [MCP](https://modelcontextprotocol.io) read and write the same graph, and routine upkeep is automated.

Everything runs on your own machine. There are no accounts and no cloud service.

> **Status:** early and in active development. One person uses it daily. Expect breaking changes between `0.x` releases. Windows comes first; macOS and Linux work for development.

## What you can do with it

- **Ask grounded questions.** Agents answer from the graph and your notes and cite the node IDs they used.
- **Remember.** Agents and you record free-form knowledge as working memory, and promote it into the typed model once it proves itself.
- **Model your company.** Describe your own domains, types and relations. Agents propose changes; you approve them in a review queue.
- **Ingest the pile.** Unsorted notes are fitted into the model with assisted review, and nothing is silently dropped.
- **See quality.** Health checks show validity, completeness, orphans, staleness and the review backlog per domain.
- **Browse.** The Studio shows each domain as a dashboard, a 3D graph explorer and viewpoints you build for stakeholders.

## The parts

| Part | What it is | Get it |
| --- | --- | --- |
| **caid** | The local engine and the only writer of the graph. HTTP on loopback with a per-session token | npm: [`@benvdbergh/cai`](https://www.npmjs.com/package/@benvdbergh/cai) |
| **cai** | The command line: start caid, check the model, ingest, back up and restore | Same package |
| **cai-mcp** | MCP server over stdio for any agent. Starts caid when it isn't running | Same package |
| **CAI Studio** | VS Code extension: dashboards, graph explorer, review queue, settings and service controls | The `.vsix` on each [GitHub release](https://github.com/benvdbergh/cai/releases) |
| **CAI plugin** | Claude Code plugin: the `cai` agent skill and the `cai-mcp` registration | This repository's [marketplace](plugin/README.md) |

## Install

You need [Node.js](https://nodejs.org) 22.18 or later (26 LTS recommended) and Git.

```sh
npm install -g @benvdbergh/cai
cai help
```

Update to the latest release the same way: `npm install -g @benvdbergh/cai@latest`.

For the Studio, download `cai-studio-<version>.vsix` from the latest [release](https://github.com/benvdbergh/cai/releases) and install it: `code --install-extension cai-studio-<version>.vsix`, or `cursor --install-extension …` in Cursor. To update, install the newer vsix the same way. The Studio uses the `cai` you installed with npm.

The database's vector and full-text extensions download from LadybugDB's server the first time a workspace opens. On a machine that blocks the download, set `CAI_LBUG_EXTENSION_DIR` to a folder with local builds.

## Quick start

A workspace is one folder, usually its own Git repository, with a `workspace.yaml`, a `model/` and a vault of Markdown notes. [`tests/fixtures/pellucid-labs`](tests/fixtures/pellucid-labs) is a complete fictional example you can copy:

```sh
cp -r tests/fixtures/pellucid-labs ~/workspaces/demo
cd ~/workspaces/demo && git init && git add -A && git commit -m "Start"
cai check          # validate workspace.yaml and the model
cai serve          # start caid; it ingests the vault on start
```

Connect an agent, for example Claude Code:

```sh
claude mcp add cai -- cai-mcp --workspace ~/workspaces/demo
```

For Claude Code, the CAI plugin is the easier path: it adds the `cai` agent skill and registers `cai-mcp` for you. Run these in Claude Code after the npm install:

```
/plugin marketplace add benvdbergh/cai#release
/plugin install cai@benvdbergh-cai
```

The `release` branch holds the latest release. It exists after the first release that includes the plugin; until then, add `benvdbergh/cai`. Use the plugin or `claude mcp add`, not both. [`plugin/README.md`](plugin/README.md) covers its settings and updates.

Any other MCP client works the same way: run `cai-mcp --workspace <folder>` as a stdio server. In VS Code, the Studio registers the MCP server for the open workspace by itself.

`cai sync-agents` writes the CAI agent skill (`.cai/skills/cai/SKILL.md`) from the engine's agent guide and your model, for other agents that read skills.

## How it is built

- **TypeScript** throughout: the engine (`engine/`), the CLI (`cli/`), the MCP server (`mcp/`) and the Studio (`studio/`).
- **[LadybugDB](https://www.npmjs.com/package/@ladybugdb/core)**, an embedded graph database with vector and full-text indexes. Search fuses both by reciprocal rank fusion.
- **Local embeddings** through an Ollama-compatible runtime; a hosted provider is optional.
- **Git-first change detection**: no file watcher. caid re-ingests what `git diff` reports.

The design lives in [`blueprint/`](blueprint): start with the [product core](blueprint/00-product-core.md), then the [architecture](blueprint/04-architecture.md) and the [roadmap](blueprint/07-roadmap.md).

## Develop

```sh
npm install
npm run typecheck && npm test && npm run lint:deps
npm run cai -- help              # run the CLI from the checkout
npm ci --prefix studio
npm run studio:test && npm run studio:build
npm run studio:preview           # the Studio in a browser, with sample data
```

`npm run build:package` bundles `cai` and `cai-mcp` into `dist/`, as the npm package ships them. [`AGENTS.md`](AGENTS.md) has the rules for working in this repository, for people and agents alike.

## Releases

Every component shares one version. Pushing a tag `v<version>` runs the [release workflow](.github/workflows/release.yml): it tests, publishes the npm package, attaches the Studio's `.vsix` and the package to a GitHub release, and moves the `release` branch, with the Claude Code plugin at that version.

## License

[MIT](LICENSE). The Studio bundles third-party libraries under their own licenses, listed in [`studio/THIRD-PARTY-NOTICES.md`](studio/THIRD-PARTY-NOTICES.md).
