/** Import boundaries (04 · Architecture). Run with `npm run lint:deps`. */
module.exports = {
  forbidden: [
    {
      name: "ladybug-only-in-store",
      comment: "LadybugDB stays behind the store port: only engine/store imports it (and the storage spikes in tools/spikes).",
      severity: "error",
      from: { pathNot: "^(engine/store|tools/spikes)/" },
      to: { path: "@ladybugdb" },
    },
    {
      name: "views-not-engine",
      comment: "Studio views talk to caid through the host, never to engine code directly.",
      severity: "error",
      from: { path: "^studio/src/views/" },
      to: { path: "^engine/" },
    },
    {
      name: "studio-engine-surface",
      comment:
        "The Studio host uses only the engine's client surface: engine/api (client, operation registry and types), the model loader for offline diagnostics, and the asset resolver. vaultPrefix is the one shared path rule. Anything else is a call to caid.",
      severity: "error",
      from: { path: "^studio/src/" },
      to: {
        path: "^engine/",
        pathNot: "^engine/(api/|model/load\\.ts$|assets\\.ts$|ingest/plan/default-classify\\.ts$)",
      },
    },
    {
      name: "mcp-not-store",
      comment: "cai-mcp is a client of caid and never opens the store. (The CLI may: it runs one-shot when caid is not running, 04 · Containers.)",
      severity: "error",
      from: { path: "^mcp/" },
      to: { path: "^engine/store/" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "^studio/out/|^tests/fixtures/" },
    tsPreCompilationDeps: true,
    // TypeScript 7 has no compiler API for dependency-cruiser, so it parses with swc.
    parser: "swc",
  },
};
