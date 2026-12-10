// The engine's storage (FEAT-003): use these interfaces and openStore, never the database directly.
export { openStore, type OpenOptions } from "./ladybug.ts";
export { DEFAULT_DIMENSIONS, ENGINE_RELATIONS, ENGINE_TABLES, planSchema, SchemaError } from "./schema.ts";
export * from "./types.ts";
export { MANIFEST, readManifest, restoreGraph } from "./backup.ts";
export type { MigrateOptions, MigrationReport } from "./migrate.ts";
