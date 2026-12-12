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
import { DiffBlock, Field, Notice, OfflineFixtureNotice } from "../../ui/kit/index.tsx";
import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import { useCaidLoad, type ConnectionMode } from "../../ui/useCaidLoad.ts";
import { SAMPLES } from "../../samples.ts";
import { FIXTURE_DOMAINS, FIXTURE_ITEMS, type ReviewItem, type ReviewKind } from "./fixture.ts";
import "./review.css";

export type { ReviewItem, ReviewKind } from "./fixture.ts";

/** Default for `confidence.trusted` when the workspace payload omits it (03 · Confidence). */
export const DEFAULT_TRUSTED = 0.7;

/** Chosen bulk thresholds from the Studio design canvas. The screen starts at 0.85. */
export const BULK_THRESHOLDS = [0.8, 0.85, 0.9] as const;
export const DEFAULT_BULK_THRESHOLD = 0.85;

const BULK_KINDS = new Set<ReviewKind>(["edge", "promotion", "merge", "realization"]);
export const BULK_WHY = "Bulk accept counts edges, promotions, merges, and realizations. It skips notes and model proposals.";
export const EDIT_WHY = "Edit is not available. No review call stores a new type, folder, or link.";
const NOTE_KINDS = new Set<ReviewKind>(["unlinked_note", "unclassified", "ambiguous"]);
const FLOOR = 0.4;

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
  applyModel?: (id: string) => Promise<{ status: string; version?: number }>;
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

const KIND_LABEL: Record<ReviewKind, string> = {
  edge: "Edge",
  unlinked_note: "Unlinked note",
  unclassified: "Unclassified",
  ambiguous: "Classification",
  promotion: "Promotion",
  merge: "Merge",
  model_proposal: "Model proposal",
  realization: "Realization",
};

type KindFilter = "all" | ReviewKind;

const CHIP_ORDER: { id: KindFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "edge", label: "Edge" },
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
  modelError: string;
}

const FIXTURE_BUNDLE: ReviewBundle | undefined = SAMPLES
  ? {
      items: FIXTURE_ITEMS,
      domains: FIXTURE_DOMAINS,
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

function band(confidence: number | null, trusted: number): { label: string; className: string } {
  if (confidence === null) return { label: "No confidence", className: "cai-muted" };
  if (confidence < FLOOR) return { label: "Below floor", className: "cai-band-fail" };
  if (confidence < trusted) return { label: "Needs review", className: "cai-band-warn" };
  return { label: "Trusted", className: "cai-band-ok" };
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
  if (item.kind === "promotion") return { label: "Promote to core", decision: "confirm" };
  if (item.kind === "merge") return { label: "Merge nodes", decision: "merge" };
  if (item.kind === "realization") return { label: "Confirm realization", decision: "confirm" };
  if (item.kind === "model_proposal") return { label: "Apply", decision: "confirm" };
  if (item.kind === "unlinked_note") return { label: "Reassign", decision: "reassign" };
  if (item.kind === "unclassified") return { label: "Classify", decision: "reassign" };
  if (item.kind === "ambiguous") return { label: "Assign domain", decision: "reassign" };
  return null;
}

function displayKind(item: ReviewItem): string {
  if (item.kind === "edge" && text(item.proposal?.supersedes)) return "Supersede";
  return KIND_LABEL[item.kind];
}

function sourceLine(item: ReviewItem): string {
  if (item.path) return item.path;
  const first = item.evidence[0];
  if (!first) return "";
  if (first.length <= 96) return first;
  return `${first.slice(0, 93)}...`;
}

function sourceCount(count: number): string {
  return count === 1 ? "1 source" : `${count} sources`;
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

function diffLines(item: ReviewItem): string[] {
  if (item.kind === "model_proposal") return modelDiff(item);
  if (item.kind === "edge") return edgeDiff(item);
  if (item.kind === "promotion") {
    const type = text(item.proposal?.type) ?? "entity";
    return [`+ A core ${type} is created.`, "- The working item is archived."];
  }
  if (item.kind === "merge") {
    const into = text(item.proposal?.into) ?? "the core node";
    return [`~ The working item merges into ${into}.`, "- The working item is archived."];
  }
  if (item.kind === "realization") {
    return ["~ The element state changes from target to baseline.", "~ The engine stamps valid_from."];
  }
  return ["~ Reassign writes the domain on the note.", "~ The file stays unchanged."];
}

function edgeDiff(item: ReviewItem): string[] {
  const relation = text(item.proposal?.type) ?? "edge";
  const from = text(item.proposal?.from);
  const to = text(item.proposal?.to);
  const ends = from && to ? ` ${relation} from ${from} to ${to}.` : ` ${relation}.`;
  const lines = [`+ The write goes to the graph.${ends}`, "~ The confidence becomes 1.", "~ Front matter stays unchanged."];
  const old = text(item.proposal?.supersedes);
  if (old) lines.unshift(`- The old edge ${old} closes.`);
  if (item.cross_domain) lines.push("~ The edge is cross-domain.");
  return lines;
}

function modelDiff(item: ReviewItem): string[] {
  const lines: string[] = [];
  const groups: [string, string, string][] = [
    ["domains", "id", "model/domains.yaml"],
    ["types", "name", "model/types.yaml"],
    ["relations", "type", "model/relations.yaml"],
  ];
  for (const [key, field, file] of groups) {
    const raw = item.proposal?.[key];
    if (!Array.isArray(raw)) continue;
    for (const entry of raw) {
      const row = asRecord(entry);
      if (row?.action !== "add") continue;
      const name = text(row[field]);
      if (name) lines.push(`+ ${file}: ${name}`);
    }
  }
  if (lines.length === 0) {
    const id = text(item.proposal?.id);
    lines.push(id ? `~ Proposal ${id}.` : "~ Model proposal.");
  }
  lines.push("~ The model version increases by one.");
  return lines;
}

function whyText(item: ReviewItem): string {
  if (item.kind === "edge") return "This edge waits for a decision. Accept writes the graph. Front matter stays unchanged.";
  if (item.kind === "model_proposal") return "Apply writes the model files. A held proposal stays in the queue.";
  if (item.kind === "promotion") return "Promote creates the core node from the stored type. The working item is archived.";
  if (item.kind === "merge") return "Merge archives the working item into the stored core node.";
  if (item.kind === "realization") return "Confirm flips the target element to baseline. The engine stamps valid_from.";
  if (item.kind === "unlinked_note") return "Reassign writes the domain on the note. The file stays unchanged. This screen does not link the note.";
  if (item.kind === "unclassified") return "Classify writes the domain on the note. Confirm does not link the note.";
  return "Assign domain writes the domain on the note. Confirm does not link the note.";
}

function layerText(kind: ReviewKind): string {
  if (kind === "promotion" || kind === "merge" || kind === "model_proposal") return "working";
  return "core";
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

function makeCaller(run: CaidCall): ReviewCaller {
  return {
    async list() {
      return parseItems(await run("GET", "/review"));
    },
    async decide(id, body) {
      return (await run("POST", `/review/${encodeURIComponent(id)}/decide`, body)) as DecideResponse;
    },
    async domains() {
      return parseDomains(await run("GET", "/model"));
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
      return { items: [], domains: [], modelError: "" };
    }
    try {
      const domains = await active.domains();
      return { items, domains, modelError: "" };
    } catch (error) {
      return { items, domains: [], modelError: `Could not load domains: ${caidErrorText(error)}` };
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
  const score = selected ? band(selected.confidence, trusted) : null;

  const domainName = selected ? text(selected.proposal?.domain) : undefined;
  const typeName = selected && selected.kind !== "edge" ? text(selected.proposal?.type) : undefined;
  const relationName = selected && selected.kind === "edge" ? text(selected.proposal?.type) : undefined;
  const termName = selected ? text(selected.proposal?.vocabulary) : undefined;
  const proposedBy = selected ? (text(selected.proposal?.by) ?? "Not recorded") : "";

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
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        className={on ? "review-row is-selected" : "review-row"}
                        aria-current={on ? "true" : undefined}
                        onClick={() => setSelectedId(item.id)}
                      >
                        <span className="review-row-main">
                          <span className="review-kicker">
                            <span className="review-kind">{displayKind(item)}</span>
                            <span className="review-id">{item.target_id}</span>
                            {item.cross_domain ? <span className="review-cross">Cross-domain</span> : null}
                          </span>
                          <span className="review-title">{item.title ?? item.target_id}</span>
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
            {selected && action && score ? (
              <div className="review-detail-body">
                <div>
                  <div className="review-kind">{displayKind(selected)}</div>
                  <h2>{selected.title ?? selected.target_id}</h2>
                </div>
                <div className="review-meta">
                  {domainName ? <span className="review-meta-chip">domain {domainName}</span> : null}
                  {typeName ? <span className="review-meta-chip">type {typeName}</span> : null}
                  {relationName ? <span className="review-meta-chip">relation {relationName}</span> : null}
                  {termName ? <span className="review-meta-term">{termName}</span> : null}
                  {selected.kind === "realization" ? <span className="review-meta-state">target to baseline</span> : null}
                </div>
                {NOTE_KINDS.has(selected.kind) ? (
                  <div className="review-candidates">
                    {candidatesOf(selected).length > 0 ? (
                      <>
                        <p className="review-label">Candidate domains</p>
                        {candidatesOf(selected).map((row) => (
                          <div key={row.domain} className="review-cand">
                            <span>{row.domain}</span>
                            <span className="review-bar" aria-hidden="true">
                              <span className={fillClass(row.confidence, trusted)} style={{ width: `${Math.round(row.confidence * 100)}%` }} />
                            </span>
                            <span>{row.confidence.toFixed(2)}</span>
                          </div>
                        ))}
                      </>
                    ) : null}
                    <Field label="Reassign">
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
                ) : null}
                <div className="review-stats">
                  <div className="review-stat">
                    <span>Confidence</span>
                    <strong>{confidenceText(selected.confidence)}</strong>
                    <p>{score.label}</p>
                  </div>
                  <div className="review-stat">
                    <span>Evidence</span>
                    <strong>{sourceCount(selected.evidence.length)}</strong>
                  </div>
                  <div className="review-stat">
                    <span>Layer</span>
                    <strong>{layerText(selected.kind)}</strong>
                  </div>
                  <div className="review-stat">
                    <span>Proposed by</span>
                    <strong>{proposedBy}</strong>
                  </div>
                </div>
                <div>
                  <p className="review-label">Why this was proposed</p>
                  <p className="review-why">{whyText(selected)}</p>
                  <DiffBlock lines={diffLines(selected)} />
                </div>
                <div>
                  <p className="review-label">Evidence</p>
                  {selected.evidence.map((line) => {
                    const parts = evidenceParts(line);
                    return (
                      <div key={line} className="review-evidence">
                        <div className="review-evidence-ref cai-ref">{parts.ref}</div>
                        {parts.text !== "" ? <div className="review-evidence-text">{parts.text}</div> : null}
                      </div>
                    );
                  })}
                </div>
                <div className="review-actions">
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
                  <button type="button" className="cai-button" disabled aria-describedby="review-edit-why" title={EDIT_WHY}>
                    Edit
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
                </div>
                <p id="review-edit-why" className="review-foot">
                  {EDIT_WHY}
                </p>
                <p className="review-foot">
                  Accepting an edge writes the graph. The confidence becomes 1. Front matter stays unchanged. A lower item stays in the list.
                  Confirm realization flips the element to baseline. The engine stamps valid_from. Apply increases the model version by one. A held
                  proposal stays in the queue. Reject keeps the record.
                </p>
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
