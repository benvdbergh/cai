# checks/

Built-in health checks, one file per check (→ blueprint/01-product.md § Health checks, FEAT-050).

Each file exports one `HealthCheckDef` (`engine/health/types.ts`): an id, a title, a one-line detail, its group and a `run` that returns the subjects it measured and the problems it found. The runner in `engine/health/` turns that into a score from 0 to 100, a band (ok, warn, fail) from `health.thresholds`, a weighted overall score from `health.weights`, and the per-domain and per-type cuts. A check reads only; it never writes the graph, the vault or settings.

To add a built-in check: add a file here, add it to `BUILTIN_CHECKS` in `index.ts`, and cover it in `engine/health/health.test.ts`.
