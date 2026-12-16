// caid handler for extraction routing (FEAT-049): `ingest.extract` (`POST /ingest/extract`).
// Reads one vault note, extracts its items (FEAT-025) and routes them (01 · Where extracted content goes).
import { newReviewRun, stampReviewRun } from "../../review/index.ts";
import { existsSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { ApiError, toApiError } from "../../api/index.ts";
import { decide, type Action, type AutonomyGate } from "../../autonomy/index.ts";
import { isSkipped, normalizeFolder, readVaultConfig } from "../../../connectors/vault/index.ts";
import type { GraphSettings } from "../../graph/index.ts";
import { classifyNote, readClassifySettings } from "../../ingest/classify/index.ts";
import { extractCandidates, type ExtractedItem, routeExtraction } from "../../ingest/extract/index.ts";
import { isTextFile, parseNote } from "../../ingest/parse.ts";
import type { ModelLoadResult } from "../../model/load.ts";
import type { Store } from "../../store/index.ts";
import { WorkingError } from "../../working/index.ts";
import { gate, type Handler, queued, type RequestContext } from "../dispatch.ts";
import { workspacePathOfVaultPath } from "../../paths.ts";

export interface ExtractRouteContext {
  store: Store;
  model: ModelLoadResult;
  settings: GraphSettings;
  autonomy: AutonomyGate;
  workspaceDir: string;
  /** The parsed workspace.yaml: `ingest.extract` and the `confidence.*` settings. */
  workspace: unknown;
  embedText?: (text: string) => Promise<number[]>;
}

const record = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Read `ingest.extract` (01 · Settings). Unset: the extractor's default list. */
export function readExtractSetting(workspace: unknown): string[] | undefined {
  const raw = record(record(workspace).ingest).extract;
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.some((v) => typeof v !== "string")) {
    throw new ApiError("conflict", "workspace.yaml: ingest.extract must be a list of decisions, entities and actions.");
  }
  return raw as string[];
}

/** Handlers keyed by FEAT-049 operation id. */
export function extractHandlers(c: ExtractRouteContext): Record<string, Handler> {
  return {
    "ingest.extract": async (ctx: RequestContext) => {
      const raw = ctx.body.path;
      if (typeof raw !== "string" || raw.trim() === "") throw new ApiError("bad-param", "path must be a vault path.");
      const dryRun = ctx.body.dry_run === true;
      const path = normalizeFolder(raw);
      if (path === "" || isAbsolute(raw) || path.split("/").includes("..")) throw new ApiError("bad-param", "path must be a file inside the vault.");
      if (!isTextFile(path)) throw new ApiError("bad-param", `${path} is not a text note. Non-text files need text first.`);

      let vault;
      try {
        vault = readVaultConfig(c.workspaceDir);
      } catch (e) {
        throw toApiError(e) ?? e;
      }
      const extract = readExtractSetting(c.workspace);
      let classifySettings;
      try {
        classifySettings = readClassifySettings(c.workspace);
      } catch (e) {
        throw new ApiError("conflict", (e as Error).message);
      }
      // An excluded folder is not read (FEAT-025 AC-025.3). Dot folders are skipped like the vault connector skips them.
      if (isSkipped(path, vault.excluded)) return { path, excluded: true, source: null, dry_run: dryRun, items: [] };
      const abs = join(vault.root, ...path.split("/"));
      if (!existsSync(abs) || !statSync(abs).isFile()) throw new ApiError("not-found", `There is no note ${path} in the vault.`);

      if (!dryRun) {
        const decision = gate(c.autonomy, ctx, { class: "working.write", targets: [path], summary: `extract ${path}` });
        if (decision.outcome === "queue") return queued(decision);
      }

      const text = readFileSync(abs, "utf8");
      const extraction = extractCandidates({ text, path, excludedFolders: vault.excluded, ...(extract ? { extract } : {}) });
      const parsed = parseNote(path, text);
      const noteKind = typeof parsed.front_matter?.note_kind === "string" ? parsed.front_matter.note_kind : undefined;
      // A note with no status counts as not live here, as before.
      const noteRow = (await c.store.graph.listNotes({ path })).find((n) => n.status !== null && n.status !== "archived");
      const classifyPath = workspacePathOfVaultPath(c.workspaceDir, vault.root, path);

      const classify = (item: ExtractedItem) =>
        classifyNote({ path: classifyPath, text: `${item.text}\n${item.passage}`, frontMatter: { title: item.text } }, c.model, classifySettings);
      // Routing is automated classification, so promotion is decided at the agent levels whoever asked (01 · Autonomy levels).
      const decidePromotion = (facts: { type: string; domain: string | null; confidence: number }) => {
        const action: Action = {
          class: "working.promote",
          actor: "agent",
          ...(ctx.profile ? { profile: ctx.profile } : {}),
          ...(facts.domain ? { domain: facts.domain } : {}),
          ...(noteKind ? { input_type: noteKind } : {}),
          target_type: facts.type,
          confidence: facts.confidence,
          targets: [path],
          summary: `route extracted item from ${path} to ${facts.type}`,
        };
        return dryRun ? decide(c.autonomy.settings, action) : c.autonomy.check(action);
      };

      try {
        // Everything this note proposes is one review batch (FEAT-069). A dry run writes nothing.
        const title = typeof parsed.front_matter?.title === "string" && parsed.front_matter.title.trim() !== "" ? parsed.front_matter.title.trim() : (path.split("/").pop() ?? path).replace(/\.md$/i, "");
        const store = dryRun ? c.store : stampReviewRun(c.store, newReviewRun({ title, source_kind: "note", source: path, created_by: ctx.actor }));
        return await routeExtraction(store, c.model, c.settings, path, extraction, {
          dryRun,
          classify,
          decidePromotion,
          noteId: typeof noteRow?.id === "string" ? noteRow.id : null,
          ...(c.embedText ? { embed: c.embedText } : {}),
        });
      } catch (e) {
        if (e instanceof WorkingError) throw new ApiError(e.code === "not-found" ? "not-found" : e.code === "bad-request" ? "bad-param" : "conflict", e.message);
        throw e;
      }
    },
  };
}
