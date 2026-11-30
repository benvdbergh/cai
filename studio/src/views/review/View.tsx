// Review queue view (FEAT-038). The layout follows design/studio/CAI Studio.html.
import { useCallback, useEffect, useRef, useState } from "react";
import { browserCall, CaidError, openVaultNote, type CaidMethod } from "../../caid/browser.ts";
import { DiffBlock, Field, Notice } from "../../ui/kit/index.tsx";
import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import "./review.css";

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

export type ReviewKind =
  | "edge"
  | "unlinked_note"
  | "unclassified"
  | "ambiguous"
  | "promotion"
  | "merge"
  | "model_proposal"
  | "realization";

export interface ReviewItem {
  id: string;
  kind: ReviewKind;
  target_id: string;
  confidence: number | null;
  evidence: string[];
  cross_domain: boolean;
  title: string | null;
  path: string | null;
  proposal: Record<string, unknown> | null;
}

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
  trusted?: number;
  onOpenNote?: (target: { id: string; path: string | null }) => void;
}

/** caid did not answer. The view shows fixture data. */
export class CaidDown extends Error {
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

const FIXTURE_DOMAINS = ["markets", "organization", "portfolio", "processes", "systems"];

const FIXTURE_ITEMS: ReviewItem[] = [
  {
    id: "edge:EDG-a1b2c3d4-e5f6",
    kind: "edge",
    target_id: "EDG-a1b2c3d4-e5f6",
    confidence: 0.58,
    evidence: ["vault/systems/payments-gateway.md: The gateway calls the ledger."],
    cross_domain: true,
    title: "XYZ-a1b2c3d4-e5f6 DEPENDS_ON SRV-b2c3d4e5-f6a7",
    path: null,
    proposal: {
      type: "DEPENDS_ON",
      from: "XYZ-a1b2c3d4-e5f6",
      to: "SRV-b2c3d4e5-f6a7",
      domain: "systems",
    },
  },
  {
    id: "edge:EDG-c3d4e5f6-a7b8",
    kind: "edge",
    target_id: "EDG-c3d4e5f6-a7b8",
    confidence: 0.66,
    evidence: ["vault/systems/billing-engine.md: The host is the new cluster."],
    cross_domain: false,
    title: "Billing engine HOSTED_ON APP-c3d4e5f6-a7b8",
    path: null,
    proposal: {
      type: "HOSTED_ON",
      from: "APP-d4e5f6a7-b8c9",
      to: "APP-c3d4e5f6-a7b8",
      supersedes: "EDG-d4e5f6a7-b8c9",
      domain: "systems",
    },
  },
  {
    id: "note:NOTE-e5f6a7b8-c9d0",
    kind: "unlinked_note",
    target_id: "NOTE-e5f6a7b8-c9d0",
    confidence: null,
    evidence: ["inbox/loose-note.md: The note names no entity."],
    cross_domain: false,
    title: "Loose note",
    path: "inbox/loose-note.md",
    proposal: { domain: "systems" },
  },
  {
    id: "unclassified:NOTE-f6a7b8c9-d0e1",
    kind: "unclassified",
    target_id: "NOTE-f6a7b8c9-d0e1",
    confidence: 0.35,
    evidence: ["inbox/q1-roadmap-ideas.md: The note has no domain above the floor."],
    cross_domain: false,
    title: "Roadmap ideas",
    path: "inbox/q1-roadmap-ideas.md",
    proposal: { domain: "strategy" },
  },
  {
    id: "ambiguous:NOTE-a7b8c9d0-e1f2",
    kind: "ambiguous",
    target_id: "NOTE-a7b8c9d0-e1f2",
    confidence: 0.62,
    evidence: ["inbox/chargeback.md: The text fits a process and a capability."],
    cross_domain: false,
    title: "Chargeback workflow",
    path: "inbox/chargeback.md",
    proposal: {
      domain: "processes",
      type: "Process",
      confidence: 0.62,
      candidates: [
        { domain: "processes", confidence: 0.62 },
        { domain: "portfolio", confidence: 0.38 },
      ],
    },
  },
  {
    id: "promotion:MEM-b8c9d0e1-f2a3",
    kind: "promotion",
    target_id: "MEM-b8c9d0e1-f2a3",
    confidence: 0.71,
    evidence: ["vault/processes/settlement-run.md: Settlement runs at 02:00."],
    cross_domain: false,
    title: "Settlement runs nightly",
    path: null,
    proposal: { type: "ProcessStep", confidence: 0.71, domain: "processes", by: "session recorder" },
  },
  {
    id: "merge:MEM-c9d0e1f2-a3b4",
    kind: "merge",
    target_id: "MEM-c9d0e1f2-a3b4",
    confidence: 0.93,
    evidence: ["APP-d0e1f2a3-b4c5: Customer portal already exists."],
    cross_domain: false,
    title: "Client portal matches APP-d0e1f2a3-b4c5",
    path: null,
    proposal: { into: "APP-d0e1f2a3-b4c5", similarity: 0.93, domain: "systems", by: "resolver" },
  },
  {
    id: "model:MEM-e1f2a3b4-c5d6",
    kind: "model_proposal",
    target_id: "MEM-e1f2a3b4-c5d6",
    confidence: 0.72,
    evidence: ["vault/markets/acquirer-onboarding.md: Four notes fit no type."],
    cross_domain: false,
    title: "New type Partner",
    path: null,
    proposal: {
      id: "proposal-partner",
      domain: "markets",
      by: "classifier",
      types: [{ action: "add", name: "Partner", prefix: "PTN", domain: "markets", label: "Partner" }],
      relations: [{ action: "add", type: "WORKS_WITH", vocabulary: "association" }],
    },
  },
  {
    id: "realization:APP-f2a3b4c5-d6e7",
    kind: "realization",
    target_id: "APP-f2a3b4c5-d6e7",
    confidence: 0.9,
    evidence: ["APP-f2a3b4c5-d6e7: The target element is live."],
    cross_domain: false,
    title: "Fraud scoring APP-f2a3b4c5-d6e7 is live",
    path: null,
    proposal: { domain: "systems", type: "Application", by: "connector" },
  },
];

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

function errorText(error: unknown): string {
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
  if (!Array.isArray(domains)) return [];
  const ids: string[] = [];
  for (const entry of domains) {
    const id = text(asRecord(entry)?.id);
    if (id) ids.push(id);
  }
  return ids;
}

function caidMethod(method: string | undefined): CaidMethod {
  if (method === "POST" || method === "PUT") return method;
  return "GET";
}

async function caidFetch(path: string, init?: { method?: string; body?: unknown }): Promise<unknown> {
  try {
    return await browserCall(caidMethod(init?.method), path, init?.body);
  } catch (error) {
    if (error instanceof CaidError) throw new CaidHttpError(error.message);
    throw new CaidDown();
  }
}

const defaultCaller: ReviewCaller = {
  async list() {
    return parseItems(await caidFetch("/review"));
  },
  async decide(id, body) {
    return (await caidFetch(`/review/${encodeURIComponent(id)}/decide`, { method: "POST", body })) as DecideResponse;
  },
  async domains() {
    return parseDomains(await caidFetch("/model"));
  },
  async applyModel(id) {
    const body = asRecord(await caidFetch("/model/apply", { method: "POST", body: { id } }));
    return { status: text(body?.status) ?? "applied", version: typeof body?.version === "number" ? body.version : undefined };
  },
};

type Phase =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "empty" }
  | { status: "ready"; items: ReviewItem[]; domains: string[]; fixture: boolean };

function pushLog(setLog: (update: (lines: string[]) => string[]) => void, line: string) {
  setLog((lines) => [line, ...lines].slice(0, 4));
}

export function View({ caller, trusted = DEFAULT_TRUSTED, onOpenNote }: ViewProps) {
  const callerRef = useRef(caller ?? defaultCaller);
  callerRef.current = caller ?? defaultCaller;
  const [phase, setPhase] = useState<Phase>({ status: "loading" });
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const [kind, setKind] = useState<KindFilter>("all");
  const [threshold, setThreshold] = useState(DEFAULT_BULK_THRESHOLD);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [domainChoice, setDomainChoice] = useState<Record<string, string>>({});
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setPhase({ status: "loading" });
    try {
      const items = await callerRef.current.list();
      if (items.length === 0) {
        setPhase({ status: "empty" });
        return;
      }
      let domains: string[] = [];
      try {
        domains = await callerRef.current.domains();
      } catch {
        domains = [];
      }
      setPhase({ status: "ready", items, domains, fixture: false });
    } catch (error) {
      if (error instanceof CaidDown) {
        setPhase({ status: "ready", items: FIXTURE_ITEMS, domains: FIXTURE_DOMAINS, fixture: true });
        return;
      }
      setPhase({ status: "error", message: errorText(error) });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function reloadLive() {
    const items = await callerRef.current.list();
    if (items.length === 0) {
      setPhase({ status: "empty" });
      return;
    }
    const domains = phaseRef.current.status === "ready" ? phaseRef.current.domains : [];
    setPhase({ status: "ready", items, domains, fixture: false });
  }

  function applyFixture(next: (items: ReviewItem[]) => ReviewItem[], line: string) {
    const current = phaseRef.current;
    if (current.status !== "ready") return;
    const items = next(current.items);
    setPhase(items.length === 0 ? { status: "empty" } : { ...current, items });
    pushLog(setLog, line);
  }

  async function commit(id: string, body: DecideBody, fixtureNext: (items: ReviewItem[]) => ReviewItem[], done?: string) {
    const current = phaseRef.current;
    if (current.status === "ready" && current.fixture) {
      applyFixture(fixtureNext, "caid is down. The graph was not written.");
      return;
    }
    setBusy(true);
    try {
      const result = await callerRef.current.decide(id, body);
      if (result.status === "queued") {
        pushLog(setLog, "The decision is queued. The graph stays unchanged.");
        return;
      }
      await reloadLive();
      if (done) pushLog(setLog, done);
    } catch (error) {
      pushLog(setLog, errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function onApply(item: ReviewItem) {
    const current = phaseRef.current;
    const proposalId = text(item.proposal?.id);
    if (current.status === "ready" && current.fixture) {
      applyFixture(
        (items) => items.filter((row) => row.id !== item.id),
        "caid is down. The model version was not increased.",
      );
      return;
    }
    setBusy(true);
    try {
      if (proposalId && callerRef.current.applyModel) {
        const applied = await callerRef.current.applyModel(proposalId);
        if (applied.status === "held") {
          pushLog(setLog, "The proposal stays held. The model files stay unchanged.");
          return;
        }
        if (applied.status === "queued") {
          pushLog(setLog, "The apply is queued. The model files stay unchanged.");
          return;
        }
      }
      const result = await callerRef.current.decide(item.id, { decision: "confirm" });
      if (result.status === "queued") {
        pushLog(setLog, "The decision is queued. The graph stays unchanged.");
        return;
      }
      await reloadLive();
    } catch (error) {
      pushLog(setLog, errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const ready = phase.status === "ready" ? phase : null;
  const visible = ready ? ready.items.filter((item) => kind === "all" || item.kind === kind).slice().sort(byConfidence) : [];
  const selected = visible.find((item) => item.id === selectedId) ?? visible[0] ?? null;
  const bulkCount = ready ? ready.items.filter((item) => isBulkEligible(item, threshold)).length : 0;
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
      {phase.status === "loading" ? (
        <div className="review-state">
          <header className="review-head">
            <h1>Review queue</h1>
          </header>
          <LoadingState label="Loading the review queue." />
        </div>
      ) : null}
      {phase.status === "empty" ? (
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
      {phase.status === "error" ? (
        <div className="review-state">
          <header className="review-head">
            <h1>Review queue</h1>
          </header>
          <ErrorState title="The review queue did not load." detail={phase.message} onRetry={() => void load()} />
        </div>
      ) : null}
      {ready ? (
        <div className="review-split">
          <div className="review-list">
            <header className="review-head">
              <h1>Review queue</h1>
              <p className="review-count">{ready.items.length} open · sorted by confidence</p>
            </header>
            <div className="review-chips" role="group" aria-label="Queue kind">
              {CHIP_ORDER.map((chip) => {
                const count = chip.id === "all" ? ready.items.length : ready.items.filter((item) => item.kind === chip.id).length;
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
            {ready.fixture || log.length > 0 ? (
              <div className="review-notices">
                {ready.fixture ? <Notice tone="warn">caid is down. This list is fixture data.</Notice> : null}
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
                        {domainOptions(selected, ready.domains).map((domain) => (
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
