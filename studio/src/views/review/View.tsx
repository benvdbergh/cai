// Review queue view (FEAT-038). The layout follows design/studio/CAI Studio.html.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  browserCall,
  CaidError,
  CaidUnreachableError,
  errorText as caidErrorText,
  openVaultNote,
  type CaidCall,
} from "../../caid/browser.ts";
import { DetailPanel, EMPTY_LABELS, NodeDetailPanel, readModelLabels, type ChangeNode, type ModelLabels } from "../../graph/index.ts";
import { Field, Notice, OfflineFixtureNotice } from "../../ui/kit/index.tsx";
import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import { useCaidLoad, type ConnectionMode } from "../../ui/useCaidLoad.ts";
import { SAMPLES } from "../../samples.ts";
import { FIXTURE_DOMAINS, FIXTURE_ITEMS, FIXTURE_RELATIONS, FIXTURE_TYPE_DOMAINS, type ReviewItem, type ReviewKind, type ReviewNodeRef } from "./fixture.ts";
import { ChangePanel } from "./ChangePanel.tsx";
import { EditEdgeForm, type EditField } from "./EditEdgeForm.tsx";
import { EditNodeForm } from "./EditNodeForm.tsx";
import {
  edgeDraftOf,
  edgeEditBody,
  isChanged,
  isNodeValid,
  isValid,
  nodeDraftOf,
  nodeEditBody,
  nodeRefOfHit,
  parseRelations,
  previewItem,
  previewNodeItem,
  type CatalogRelation,
  type EdgeDraft,
  type NodeDraft,
} from "./edit.ts";
import { modelFileLines, panelFor, type Tone } from "./panel.ts";
import "./review.css";

export type { ReviewItem, ReviewKind } from "./fixture.ts";

/** Default for `confidence.trusted` when the workspace payload omits it (03 · Confidence). */
export const DEFAULT_TRUSTED = 0.7;

/** Chosen bulk thresholds from the Studio design canvas. The screen starts at 0.85. */
export const BULK_THRESHOLDS = [0.8, 0.85, 0.9] as const;
export const DEFAULT_BULK_THRESHOLD = 0.85;

const BULK_KINDS = new Set<ReviewKind>(["edge", "node", "promotion", "merge", "realization"]);
export const BULK_WHY = "Bulk accept counts edges, nodes, promotions, merges, and realizations. It skips notes and model proposals.";
const NOTE_KINDS = new Set<ReviewKind>(["unlinked_note", "unclassified", "ambiguous"]);
const FLOOR = 0.4;
/** Leaves a node opened from the change graph and returns to its review item (AC-064.7). */
export const BACK_TO_ITEM = "Back to the item";

export interface DecideBody {
  decision: "confirm" | "reject" | "merge" | "reassign";
  min_confidence?: number;
  domain?: string;
}

export interface DecideResponse {
  applied?: boolean;
  status?: string;
}

export interface ReviewCaller {
  list: () => Promise<ReviewItem[]>;
  decide: (id: string, body: DecideBody) => Promise<DecideResponse>;
  domains: () => Promise<string[]>;
  /** Type name → domain id. Optional: without it a promotion shows the type alone. */
  typeDomains?: () => Promise<Record<string, string>>;
  /** Type labels and domain titles from GET /model, for the change graph (FEAT-064). */
  labels?: () => Promise<ModelLabels>;
  applyModel?: (id: string) => Promise<{ status: string; version?: number }>;
  /** Catalog relations from GET /model, for the Edit form (FEAT-061). */
  relations?: () => Promise<CatalogRelation[]>;
  /** Nodes to pick as an edge end in the Edit form. */
  searchNodes?: (text: string) => Promise<ReviewNodeRef[]>;
  /** Store an edit on a proposal (FEAT-060 `PATCH /proposals/{id}`). Answers the proposal's id after the edit. */
  editProposal?: (id: string, body: Record<string, unknown>) => Promise<{ id: string; replaced: string | null }>;
}

export interface ViewProps {
  caller?: ReviewCaller;
  call?: CaidCall;
  connection?: ConnectionMode;
  trusted?: number;
  onOpenNote?: (target: { id: string; path: string | null }) => void;
}

/** caid did not answer. The view shows fixture data in probe mode. */
export class CaidDown extends CaidUnreachableError {
  constructor() {
    super("caid is down");
    this.name = "CaidDown";
  }
}

/** caid answered with an error. The view shows the error state. */
export class CaidHttpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CaidHttpError";
  }
}


type KindFilter = "all" | ReviewKind;

const CHIP_ORDER: { id: KindFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "edge", label: "Edge" },
  { id: "node", label: "Node" },
  { id: "merge", label: "Merge" },
  { id: "promotion", label: "Promotion" },
  { id: "realization", label: "Realization" },
  { id: "ambiguous", label: "Classification" },
  { id: "unclassified", label: "Unclassified" },
  { id: "unlinked_note", label: "Unlinked note" },
  { id: "model_proposal", label: "Model proposal" },
];

interface ReviewBundle {
  items: ReviewItem[];
  domains: string[];
  /** Type name → domain id, for a promotion's new node (FEAT-059). */
  typeDomains: Record<string, string>;
  /** Catalog relations for the Edit form (FEAT-061). */
  relations: CatalogRelation[];
  labels: ModelLabels;
  modelError: string;
}

const FIXTURE_BUNDLE: ReviewBundle | undefined = SAMPLES
  ? {
      items: FIXTURE_ITEMS,
      domains: FIXTURE_DOMAINS,
      typeDomains: FIXTURE_TYPE_DOMAINS,
      relations: FIXTURE_RELATIONS,
      labels: EMPTY_LABELS,
      modelError: "",
    }
  : undefined;

function text(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
  return null;
}

function confidenceText(value: number | null): string {
  return value === null ? "none" : value.toFixed(2);
}

function byConfidence(a: ReviewItem, b: ReviewItem): number {
  if (a.confidence === null && b.confidence === null) return a.id < b.id ? -1 : 1;
  if (a.confidence === null) return 1;
  if (b.confidence === null) return -1;
  if (a.confidence !== b.confidence) return b.confidence - a.confidence;
  return a.id < b.id ? -1 : 1;
}

export function isBulkEligible(item: ReviewItem, trusted: number): boolean {
  return BULK_KINDS.has(item.kind) && typeof item.confidence === "number" && item.confidence >= trusted;
}

function candidatesOf(item: ReviewItem): { domain: string; confidence: number }[] {
  const raw = item.proposal?.candidates;
  if (!Array.isArray(raw)) return [];
  const rows: { domain: string; confidence: number }[] = [];
  for (const entry of raw) {
    const row = asRecord(entry);
    const domain = text(row?.domain);
    if (!domain || typeof row?.confidence !== "number") continue;
    rows.push({ domain, confidence: row.confidence });
  }
  return rows;
}

/** Only a proposed domain is preselected. Without one, the user must choose before Reassign is active. */
function defaultDomain(item: ReviewItem): string {
  return text(item.proposal?.domain) ?? candidatesOf(item)[0]?.domain ?? "";
}

function domainOptions(item: ReviewItem, domains: string[]): string[] {
  const values = [...domains, ...candidatesOf(item).map((row) => row.domain)];
  const own = text(item.proposal?.domain);
  if (own) values.unshift(own);
  return [...new Set(values)];
}

function primaryAction(item: ReviewItem): { label: string; decision: DecideBody["decision"] } | null {
  if (item.kind === "edge") {
    const successor = text(item.proposal?.supersedes);
    return {
      label: successor ? "Accept and retire old edge" : "Accept edge",
      decision: "confirm",
    };
  }
  if (item.kind === "node") return { label: item.original ? "Accept change" : "Accept node", decision: "confirm" };
  if (item.kind === "promotion") return { label: "Promote to core", decision: "confirm" };
  if (item.kind === "merge") return { label: "Merge nodes", decision: "merge" };
  if (item.kind === "realization") return { label: "Confirm realization", decision: "confirm" };
  if (item.kind === "model_proposal") return { label: "Apply", decision: "confirm" };
  if (item.kind === "unlinked_note") return { label: "Reassign", decision: "reassign" };
  if (item.kind === "unclassified") return { label: "Classify", decision: "reassign" };
  if (item.kind === "ambiguous") return { label: "Assign domain", decision: "reassign" };
  return null;
}

/** The list row's mark: start node, edge, end node, in the panel's colors (FEAT-059). */
const GLYPH: Record<string, [Tone | "none", Tone | "none", Tone | "none"]> = {
  "New edge": ["ctx", "add", "ctx"],
  "Edge confidence": ["ctx", "chg", "ctx"],
  Supersede: ["ctx", "del", "add"],
  "New node": ["none", "none", "add"],
  "Node change": ["none", "none", "chg"],
  Merge: ["del", "chg", "chg"],
  Realization: ["chg", "chg", "none"],
  Classification: ["ctx", "pick", "add"],
  Unclassified: ["ctx", "pick", "pick"],
  "Unlinked note": ["ctx", "pick", "pick"],
  "Model proposal": ["ctx", "add", "add"],
};


function sourceLine(item: ReviewItem): string {
  if (item.path) return item.path;
  const first = item.evidence[0];
  if (!first) return "";
  if (first.length <= 96) return first;
  return `${first.slice(0, 93)}...`;
}

function evidenceParts(line: string): { ref: string; text: string } {
  const index = line.indexOf(": ");
  if (index <= 0) return { ref: line, text: "" };
  return { ref: line.slice(0, index), text: line.slice(index + 2) };
}

function fillClass(confidence: number, trusted: number): string {
  if (confidence >= trusted) return "review-fill-ok";
  if (confidence < FLOOR) return "review-fill-fail";
  return "review-fill-warn";
}

/** The edit field a catalog refusal names (FEAT-060 `details[].path`), or undefined. */
export function refusalField(error: unknown): EditField | undefined {
  const details = asRecord(asRecord(asRecord(error)?.body)?.error)?.details;
  if (!Array.isArray(details)) return undefined;
  for (const d of details) {
    const path = text(asRecord(d)?.path);
    if (path === "/type") return "type";
    if (path === "/from") return "from";
    if (path === "/to") return "to";
  }
  return undefined;
}

function reviewErrorText(error: unknown): string {
  if (error instanceof Error && error.message !== "") return error.message;
  return "The review call failed.";
}

function parseItems(body: unknown): ReviewItem[] {
  const items = asRecord(body)?.items;
  if (!Array.isArray(items)) throw new CaidHttpError("The review list has no items array.");
  return items as ReviewItem[];
}

function parseDomains(body: unknown): string[] {
  const domains = asRecord(body)?.domains;
  if (!Array.isArray(domains)) throw new CaidError(0, "The model response has no domains array.");
  const ids: string[] = [];
  for (const entry of domains) {
    const id = text(asRecord(entry)?.id);
    if (id) ids.push(id);
  }
  return ids;
}

function parseTypeDomains(body: unknown): Record<string, string> {
  const types = asRecord(body)?.types;
  const map: Record<string, string> = {};
  if (!Array.isArray(types)) return map;
  for (const entry of types) {
    const row = asRecord(entry);
    const name = text(row?.name);
    const domain = text(row?.domain);
    if (name && domain) map[name] = domain;
  }
  return map;
}

function makeCaller(run: CaidCall): ReviewCaller {
  let model: Promise<unknown> | undefined;
  const readModel = () => (model ??= run("GET", "/model"));
  return {
    async list() {
      return parseItems(await run("GET", "/review"));
    },
    async decide(id, body) {
      return (await run("POST", `/review/${encodeURIComponent(id)}/decide`, body)) as DecideResponse;
    },
    async domains() {
      return parseDomains(await readModel());
    },
    async typeDomains() {
      return parseTypeDomains(await readModel());
    },
    async relations() {
      return parseRelations(await readModel());
    },
    async labels() {
      return readModelLabels(await readModel());
    },
    async searchNodes(text) {
      const body = asRecord(await run("POST", "/search", { text, include_target: true, limit: 10 }));
      const nodes = Array.isArray(body?.nodes) ? body.nodes : [];
      return nodes.flatMap((hit) => nodeRefOfHit(hit) ?? []);
    },
    async editProposal(id, body) {
      const answer = asRecord(await run("PATCH", `/proposals/${encodeURIComponent(id)}`, body));
      return { id: text(answer?.id) ?? id, replaced: text(answer?.replaced) ?? null };
    },
    async applyModel(id) {
      const body = asRecord(await run("POST", "/model/apply", { id }));
      return { status: text(body?.status) ?? "applied", version: typeof body?.version === "number" ? body.version : undefined };
    },
  };
}

function pushLog(setLog: (update: (lines: string[]) => string[]) => void, line: string) {
  setLog((lines) => [line, ...lines].slice(0, 4));
}

export function View({ caller, call, connection = "probe", trusted = DEFAULT_TRUSTED, onOpenNote }: ViewProps) {
  const callerRef = useRef(caller);
  callerRef.current = caller;

  const loadReview = useCallback(async (run: CaidCall): Promise<ReviewBundle> => {
    const active = callerRef.current ?? makeCaller(run);
    const items = await active.list();
    if (items.length === 0) {
      return { items: [], domains: [], typeDomains: {}, relations: [], labels: EMPTY_LABELS, modelError: "" };
    }
    try {
      const domains = await active.domains();
      const typeDomains = active.typeDomains ? await active.typeDomains().catch(() => ({})) : {};
      const relations = active.relations ? await active.relations().catch(() => []) : [];
      const labels = active.labels ? await active.labels().catch(() => EMPTY_LABELS) : EMPTY_LABELS;
      return { items, domains, typeDomains, relations, labels, modelError: "" };
    } catch (error) {
      return { items, domains: [], typeDomains: {}, relations: [], labels: EMPTY_LABELS, modelError: `Could not load domains: ${caidErrorText(error)}` };
    }
  }, []);

  const loaded = useCaidLoad<ReviewBundle>({
    connection,
    call,
    load: loadReview,
    fixture: FIXTURE_BUNDLE,
  });

  const [itemsOverride, setItemsOverride] = useState<ReviewItem[] | null>(null);
  const [kind, setKind] = useState<KindFilter>("all");
  const [threshold, setThreshold] = useState(DEFAULT_BULK_THRESHOLD);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [domainChoice, setDomainChoice] = useState<Record<string, string>>({});
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  /** The Edit form's draft and the item it belongs to (FEAT-061). Nothing is stored until save. */
  const [editing, setEditing] = useState<{ itemId: string; draft: EdgeDraft } | { itemId: string; node: NodeDraft } | null>(null);
  const [refusal, setRefusal] = useState<{ field: EditField; message: string } | null>(null);
  /** A node opened from the change graph; its panel replaces the item panel until Back (FEAT-064). */
  const [opened, setOpened] = useState<{ itemId: string; node: ChangeNode } | null>(null);

  useEffect(() => {
    setItemsOverride(null);
  }, [loaded.data, loaded.source, loaded.status]);

  const activeCaller = caller ?? makeCaller(call ?? browserCall);
  const isFixture = loaded.status === "ready" && loaded.source === "fixture";
  const currentItems = loaded.status === "ready" ? (itemsOverride ?? loaded.data.items) : [];
  const currentDomains = loaded.status === "ready" ? loaded.data.domains : [];
  const modelError = loaded.status === "ready" ? loaded.data.modelError : "";

  async function reloadLive() {
    const items = await activeCaller.list();
    setItemsOverride(items);
  }

  function applyFixture(next: (items: ReviewItem[]) => ReviewItem[], line: string) {
    setItemsOverride((prev) => next(prev ?? currentItems));
    pushLog(setLog, line);
  }

  async function commit(id: string, body: DecideBody, fixtureNext: (items: ReviewItem[]) => ReviewItem[], done?: string) {
    if (isFixture) {
      applyFixture(fixtureNext, "caid is down. The graph was not written.");
      return;
    }
    setBusy(true);
    try {
      const result = await activeCaller.decide(id, body);
      if (result.status === "queued") {
        pushLog(setLog, "The decision is queued. The graph stays unchanged.");
        return;
      }
      await reloadLive();
      if (done) pushLog(setLog, done);
    } catch (error) {
      pushLog(setLog, reviewErrorText(error));
    } finally {
      setBusy(false);
    }
  }

  function stopEditing() {
    setEditing(null);
    setRefusal(null);
  }

  async function onSaveEdit(item: ReviewItem, draft: EdgeDraft | { node: NodeDraft }) {
    const node = "node" in draft ? draft.node : null;
    const edge = "node" in draft ? null : draft;
    const body = node ? nodeEditBody(item, node) : edgeEditBody(item, edge!);
    const preview = (row: ReviewItem) => (node ? previewNodeItem(row, node) : previewItem(row, edge!));
    if (isFixture) {
      applyFixture((items) => items.map((row) => (row.id === item.id ? preview(row) : row)), "caid is down. The edit was not stored.");
      stopEditing();
      return;
    }
    if (!activeCaller.editProposal) {
      pushLog(setLog, "This caid cannot store an edit yet.");
      return;
    }
    setBusy(true);
    try {
      const saved = await activeCaller.editProposal(item.target_id, body);
      stopEditing();
      await reloadLive();
      setSelectedId(`${node ? "node" : "edge"}:${saved.id}`);
      pushLog(
        setLog,
        node
          ? `The proposal for ${node.title} is saved${node.confidence !== null ? ` at ${node.confidence.toFixed(2)}` : ""}.`
          : `The proposal now reads ${edge!.from.title} ${edge!.type} ${edge!.to.title} at ${edge!.confidence.toFixed(2)}.`,
      );
    } catch (error) {
      const field = node ? "type" : refusalField(error);
      if (field) setRefusal({ field, message: reviewErrorText(error) });
      else pushLog(setLog, reviewErrorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function onApply(item: ReviewItem) {
    const proposalId = text(item.proposal?.id);
    if (isFixture) {
      applyFixture(
        (items) => items.filter((row) => row.id !== item.id),
        "caid is down. The model version was not increased.",
      );
      return;
    }
    setBusy(true);
    try {
      if (proposalId && activeCaller.applyModel) {
        const applied = await activeCaller.applyModel(proposalId);
        if (applied.status === "held") {
          pushLog(setLog, "The proposal stays held. The model files stay unchanged.");
          return;
        }
        if (applied.status === "queued") {
          pushLog(setLog, "The apply is queued. The model files stay unchanged.");
          return;
        }
      }
      const result = await activeCaller.decide(item.id, { decision: "confirm" });
      if (result.status === "queued") {
        pushLog(setLog, "The decision is queued. The graph stays unchanged.");
        return;
      }
      await reloadLive();
    } catch (error) {
      pushLog(setLog, reviewErrorText(error));
    } finally {
      setBusy(false);
    }
  }

  const isEmpty = loaded.status === "ready" && currentItems.length === 0;
  const ready = loaded.status === "ready" && currentItems.length > 0;
  const visible = ready ? currentItems.filter((item) => kind === "all" || item.kind === kind).slice().sort(byConfidence) : [];
  const selected = visible.find((item) => item.id === selectedId) ?? visible[0] ?? null;
  const bulkCount = ready ? currentItems.filter((item) => isBulkEligible(item, threshold)).length : 0;
  const bulkLabel = `Accept all above confidence ${threshold.toFixed(2)} (${bulkCount})`;
  const action = selected ? primaryAction(selected) : null;
  const chosenDomain = selected ? (domainChoice[selected.id] ?? defaultDomain(selected)) : "";
  const relations = loaded.status === "ready" ? loaded.data.relations : [];
  const mine = selected && editing?.itemId === selected.id ? editing : null;
  const draft = mine && "draft" in mine ? mine.draft : null;
  const nodeDraft = mine && "node" in mine ? mine.node : null;
  const startDraft = selected ? edgeDraftOf(selected) : undefined;
  const startNode = selected ? nodeDraftOf(selected) : undefined;
  const shownItem = selected && draft ? previewItem(selected, draft) : selected && nodeDraft ? previewNodeItem(selected, nodeDraft) : selected;
  const panel = shownItem
    ? panelFor(shownItem, {
        trusted,
        floor: FLOOR,
        typeDomains: loaded.status === "ready" ? loaded.data.typeDomains : {},
        labels: loaded.status === "ready" ? loaded.data.labels : EMPTY_LABELS,
        chosenDomain,
      })
    : null;
  const openNode = selected && opened?.itemId === selected.id ? opened.node : null;
  const backToItem = () => setOpened(null);

  return (
    <section className="review-queue" aria-label="Review queue">
      {loaded.status === "loading" ? (
        <div className="review-state">
          <header className="review-head">
            <h1>Review queue</h1>
          </header>
          <LoadingState label="Loading the review queue." />
        </div>
      ) : null}
      {isEmpty ? (
        <div className="review-state">
          <header className="review-head">
            <h1>Review queue</h1>
          </header>
          <EmptyState
            title="The queue is clear."
            detail="New proposals appear here when connectors and sessions add evidence."
          />
        </div>
      ) : null}
      {loaded.status === "error" ? (
        <div className="review-state">
          <header className="review-head">
            <h1>Review queue</h1>
          </header>
          <ErrorState title="The review queue did not load." detail={loaded.detail} onRetry={loaded.reload} />
        </div>
      ) : null}
      {ready ? (
        <div className="review-split">
          <div className="review-list">
            <header className="review-head">
              <h1>Review queue</h1>
              <p className="review-count">{currentItems.length} open · sorted by confidence</p>
            </header>
            <div className="review-chips" role="group" aria-label="Queue kind">
              {CHIP_ORDER.map((chip) => {
                const count = chip.id === "all" ? currentItems.length : currentItems.filter((item) => item.kind === chip.id).length;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    className="review-chip"
                    aria-pressed={kind === chip.id}
                    onClick={() => setKind(chip.id)}
                  >
                    {chip.label} {count}
                  </button>
                );
              })}
            </div>
            <div className="review-bulk">
              <span className="review-bulk-label">Bulk accept</span>
              <div className="review-thresholds" role="group" aria-label="Confidence threshold">
                {BULK_THRESHOLDS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className="review-threshold"
                    aria-pressed={threshold === value}
                    onClick={() => setThreshold(value)}
                  >
                    {value.toFixed(2)}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="cai-button"
                disabled={busy || bulkCount === 0}
                onClick={() =>
                  void commit("bulk", { decision: "confirm", min_confidence: threshold }, (items) =>
                    items.filter((item) => !isBulkEligible(item, threshold)),
                  )
                }
              >
                {bulkLabel}
              </button>
              <p className="review-bulk-hint">{BULK_WHY}</p>
            </div>
            {isFixture || modelError !== "" || log.length > 0 ? (
              <div className="review-notices">
                {isFixture ? <OfflineFixtureNotice /> : null}
                {modelError !== "" ? <Notice tone="warn">{modelError}</Notice> : null}
                {log.map((line, index) => (
                  <Notice key={`${index}-${line}`} tone="info">
                    {line}
                  </Notice>
                ))}
              </div>
            ) : null}
            {visible.length === 0 ? <p className="review-empty-filter">No items of this kind.</p> : null}
            {visible.length > 0 ? (
              <ul className="review-items" aria-label="Review items">
                {visible.map((item) => {
                  const on = selected?.id === item.id;
                  const line = sourceLine(item);
                  const width = item.confidence === null ? 0 : Math.round(Math.min(1, Math.max(0, item.confidence)) * 100);
                  const row = panelFor(item, { trusted, floor: FLOOR, typeDomains: {}, chosenDomain: "" });
                  const glyph = GLYPH[row.kindLabel] ?? GLYPH["New edge"]!;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        className={on ? "review-row is-selected" : "review-row"}
                        aria-current={on ? "true" : undefined}
                        onClick={() => {
                          setSelectedId(item.id);
                          setOpened(null);
                        }}
                      >
                        <span className="review-glyph" aria-hidden="true">
                          <span className={`g-${glyph[0]}`} />
                          <span className={`review-glyph-bar g-${glyph[1]}`} />
                          <span className={`g-${glyph[2]}`} />
                        </span>
                        <span className="review-row-main">
                          <span className="review-kicker">
                            <span className="review-kind">{row.kindLabel}</span>
                            <span className="review-id">{item.target_id}</span>
                            {item.cross_domain ? <span className="review-cross">Cross-domain</span> : null}
                          </span>
                          <span className="review-title">{row.title}</span>
                          {line !== "" ? <span className="review-source">{line}</span> : null}
                        </span>
                        <span className="review-score">
                          <span className="review-conf">{confidenceText(item.confidence)}</span>
                          <span
                            className="review-bar"
                            role="meter"
                            aria-valuemin={0}
                            aria-valuemax={1}
                            aria-valuenow={item.confidence ?? 0}
                            aria-label={`Confidence ${confidenceText(item.confidence)}`}
                          >
                            {item.confidence !== null ? (
                              <span className={fillClass(item.confidence, trusted)} style={{ width: `${width}%` }} />
                            ) : null}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
          <div className="review-detail" aria-label="Review item">
            {selected && openNode ? (
              <div className="review-detail-body rq-opened">
                <button type="button" className="cai-button rq-back" onClick={backToItem}>
                  {`${BACK_TO_ITEM}: ${panel?.title ?? selected.id}`}
                </button>
                {openNode.ref !== null ? (
                  <NodeDetailPanel
                    nodeId={openNode.ref}
                    call={call ?? browserCall}
                    include={{ include_working: true, include_target: true }}
                    onClose={backToItem}
                  />
                ) : (
                  <DetailPanel state={{ status: "proposed", node: openNode, values: openNode.proposed ?? [] }} onClose={backToItem} />
                )}
              </div>
            ) : selected && action && panel ? (
              <div className="review-detail-body">
                <ChangePanel
                  model={panel!}
                  queueId={selected.id}
                  evidence={selected.evidence.map(evidenceParts)}
                  files={selected.kind === "model_proposal" ? modelFileLines(selected) : undefined}
                  onPickDomain={NOTE_KINDS.has(selected.kind) ? (domain) => setDomainChoice((current) => ({ ...current, [selected.id]: domain })) : undefined}
                  onOpenNode={(node) => setOpened({ itemId: selected.id, node })}
                  call={isFixture ? undefined : (call ?? browserCall)}
                  domainField={
                    NOTE_KINDS.has(selected.kind) ? (
                      <div className="rq-domain">
                        <Field label="Other domain">
                          <select
                            className="cai-input"
                            aria-label="Domain"
                            value={chosenDomain}
                            onChange={(event) => setDomainChoice((current) => ({ ...current, [selected.id]: event.target.value }))}
                          >
                            {chosenDomain === "" ? (
                              <option value="" disabled>
                                Choose a domain
                              </option>
                            ) : null}
                            {domainOptions(selected, currentDomains).map((domain) => (
                              <option key={domain} value={domain}>
                                {domain}
                              </option>
                            ))}
                          </select>
                        </Field>
                      </div>
                    ) : null
                  }
                  editor={
                    nodeDraft ? (
                      <EditNodeForm
                        draft={nodeDraft}
                        onChange={(next) => {
                          setRefusal(null);
                          setEditing({ itemId: selected.id, node: next });
                        }}
                        refusal={refusal?.message ?? null}
                      />
                    ) : draft ? (
                      <EditEdgeForm
                        draft={draft}
                        relations={relations}
                        onChange={(next) => {
                          setRefusal(null);
                          setEditing({ itemId: selected.id, draft: next });
                        }}
                        search={isFixture ? undefined : activeCaller.searchNodes}
                        refusal={refusal}
                      />
                    ) : null
                  }
                  actions={
                    draft || nodeDraft ? (
                      <>
                        <button
                          type="button"
                          className="cai-button-primary"
                          disabled={
                            busy ||
                            (draft
                              ? !isChanged(selected, draft) || !isValid(draft, relations)
                              : Object.keys(nodeEditBody(selected, nodeDraft!)).length === 0 || !isNodeValid(nodeDraft!))
                          }
                          onClick={() => void onSaveEdit(selected, draft ?? { node: nodeDraft! })}
                        >
                          Save changes
                        </button>
                        <button type="button" className="cai-button" onClick={stopEditing}>
                          Cancel
                        </button>
                      </>
                    ) : (
                    <>
                      <button
                        type="button"
                        className="cai-button-primary"
                        disabled={busy || (action.decision === "reassign" && chosenDomain === "")}
                        onClick={() => {
                          if (selected.kind === "model_proposal") {
                            void onApply(selected);
                            return;
                          }
                          if (action.decision === "reassign") {
                            void commit(
                              selected.id,
                              { decision: "reassign", domain: chosenDomain },
                              (items) => (selected.kind === "unlinked_note" ? items : items.filter((row) => row.id !== selected.id)),
                              selected.kind === "unlinked_note"
                                ? `The domain of ${selected.target_id} is now ${chosenDomain}. The note stays in the queue until a link exists.`
                                : `The domain of ${selected.target_id} is now ${chosenDomain}.`,
                            );
                            return;
                          }
                          void commit(selected.id, { decision: action.decision }, (items) => items.filter((row) => row.id !== selected.id));
                        }}
                      >
                        {action.label}
                      </button>
                      {selected.path ? (
                        <button
                          type="button"
                          className="cai-button"
                          onClick={() => {
                            const target = { id: selected.target_id, path: selected.path };
                            if (onOpenNote) onOpenNote(target);
                            else if (!openVaultNote(selected.path ?? "")) pushLog(setLog, "The note opens only in VS Code.");
                          }}
                        >
                          Open the note
                        </button>
                      ) : null}
                      {selected.kind !== "unlinked_note" ? (
                        <button
                          type="button"
                          className="cai-button review-reject"
                          disabled={busy}
                          onClick={() => void commit(selected.id, { decision: "reject" }, (items) => items.filter((row) => row.id !== selected.id))}
                        >
                          Reject
                        </button>
                      ) : null}
                      {startDraft || startNode ? (
                        <button
                          type="button"
                          className="cai-button"
                          disabled={busy}
                          onClick={() => {
                            setRefusal(null);
                            setEditing(startDraft ? { itemId: selected.id, draft: startDraft } : { itemId: selected.id, node: startNode! });
                          }}
                        >
                          Edit
                        </button>
                      ) : null}
                    </>
                    )
                  }
                />
              </div>
            ) : (
              <p className="review-empty-filter">No items of this kind.</p>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
