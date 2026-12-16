# CAI Studio

Browse and maintain your [CAI](https://github.com/benvdbergh/cai) knowledge graph inside the editor: a dashboard per domain, a 3D graph explorer, the review queue for agent proposals, viewpoints for stakeholders, and every workspace setting as a native setting.

## Before you start

The Studio is a front end for **caid**, the local CAI engine. Install the engine once with npm:

```sh
npm install -g @benvdbergh/cai
```

You also need [Node.js](https://nodejs.org) 22.18 or later on your PATH, and a CAI workspace: a folder with a `workspace.yaml`. The [project README](https://github.com/benvdbergh/cai#quick-start) shows how to start one.

## What it does

- **Starts and stops caid for you.** Open a trusted folder that holds a `workspace.yaml` and the Studio starts caid (setting `cai.autoStart`). The status bar shows whether caid is reachable; **CAI: Service actions** starts, stops or restarts it.
- **Registers the CAI MCP server** for the open workspace, so agents in the editor can use the graph.
- **Domains and views.** **CAI: Open domain** and **CAI: Open view** open dashboards, the graph explorer and viewpoints.
- **Health.** **CAI: Run check** opens the health view: validity, completeness, orphans, staleness and the review backlog per domain.
- **Settings.** **CAI: Open settings** shows the workspace's settings as `cai.*` settings. Each change is shown as a diff and written into `workspace.yaml` once you confirm.

Everything stays on your machine: the Studio talks only to caid on `127.0.0.1`, with a per-session token.

## License

MIT. Bundled libraries and their licenses are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Developing the Studio

This folder holds the extension and a browser preview. From the repository root: `npm ci --prefix studio`, then `npm run studio:test`, `npm run studio:build`, or `npm run studio:preview` for the preview with sample data. The preview uses a dark stand-in for the VS Code theme variables; it is not the product palette, and the Studio follows the VS Code theme. Designs stay in `design/studio/`.
