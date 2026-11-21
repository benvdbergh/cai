// Ingestion (FEAT-013): vault changes into note nodes, entity links and chunks.
export { type Embed, EMBED_BATCH, type IngestFinding, ingestVault, type IngestOptions, type IngestReport, typeForId } from "./ingest.ts";
export { isTextFile, parseNote, type ParsedNote, type Section, termsOf } from "./parse.ts";
