// Ingest view (FEAT-035). Layout comes from studio/src/ui/kit.
import { useEffect, useRef, useState, type RefObject } from "react";
import { browserCall as caidBrowserCall, errorText, isCaidDown } from "../../caid/browser.ts";
import {
  Card,
  DataRow,
  DiffBlock,
  domainTint,
  DropZone,
  Field,
  Id,
  Meter,
  Notice,
  OfflineFixtureNotice,
  Page as StudioPage,
  Pill,
  SectionLabel,
  Segmented,
  Split,
  Toolbar,
} from "../../ui/kit/index.tsx";
import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import type { ConnectionMode } from "../../ui/useCaidLoad.ts";
import {
  APPLY_LEVEL,
  COVERAGE_TARGET,
  FIXTURE_BATCHES,
  FIXTURE_DOMAINS,
  FIXTURE_FILES,
  FIXTURE_FOLDERS,
  FIXTURE_PLAN_NOTES,
  applyPlanFrontMatter,
  canApplyFolder,
  canGraduateFolder,
  coverageRatio,
  folderDiffLines,
  foldersFromPlan,
  inboxDiffLines,
  isTrusted,
  parseBatches,
  parseDomains,
  parseItems,
  parseNeedsText,
  parsePlan,
  pastedInboxFile,
  rankInbox,
  type DomainOption,
  type FolderRow,
  type InboxFile,
  type IngestBatch,
  type Placement,
  type PlanNote,
} from "./fixture.ts";
import { CAID_DOWN_DETAIL, SAMPLES } from "../../samples.ts";

const STEPS = [
  { label: "Scan", note: "Inventory every note." },
  { label: "Plan", note: "Domain first, then type, then folder." },
  { label: "Apply", note: "Apply one folder after the diff." },
  { label: "Review", note: "Ambiguous notes wait in the review queue." },
  { label: "Graduate", note: "Graduate at the coverage target." },
];

export type CaidMethod = "GET" | "POST";
export type CaidCall = (method: CaidMethod, path: string, body?: unknown) => Promise<unknown>;

export interface ViewProps {
  /** A caller for tests. The extension host forwards the call when this is omitted. */
  call?: CaidCall;
  /** `offline` skips the probe. Tests use `live` with a caller. */
  connection?: ConnectionMode;
}

type Source = "fixture" | "live";
type Mode = "inbox" | "bulk";
type Group = "folder" | "domain";

interface Page {
  status: "loading" | "ready" | "error";
  /** The error text of a failed first load. */
  detail?: string;
  /** Non-fatal warnings from secondary endpoints on a live load. */
  warnings?: string[];
  source: Source;
  items: InboxFile[];
  batches: IngestBatch[];
  domains: DomainOption[];
  folders: FolderRow[];
  planNotes: PlanNote[];
  needsText: number;
}

interface DiffState {
  lines: string[];
  confirm: boolean;
  folder: string | null;
}

interface PlacementEdit {
  domain: string;
  type: string;
  folder: string;
  link: string;
}

type TableEntry = { kind: "head"; title: string; notes: number } | { kind: "row"; row: FolderRow };

/** The sample page in the preview; without samples, the "caid is not running" error. */
function fixturePage(): Page {
  if (SAMPLES) {
    return {
      status: "ready",
      source: "fixture",
      items: FIXTURE_FILES,
      batches: FIXTURE_BATCHES,
      domains: FIXTURE_DOMAINS,
      folders: FIXTURE_FOLDERS,
      planNotes: FIXTURE_PLAN_NOTES,
      needsText: 2,
    };
  }
  return { ...loadingPage(), status: "error", detail: CAID_DOWN_DETAIL };
}

function loadingPage(): Page {
  return {
    status: "loading",
    source: "live",
    items: [],
    batches: [],
    domains: [],
    folders: [],
    planNotes: [],
    needsText: 0,
  };
}

export async function browserCall(method: CaidMethod, path: string, body?: unknown): Promise<unknown> {
  return caidBrowserCall(method, path, body);
}

function confidenceTone(value: number): "ok" | "warn" {
  return isTrusted(value) ? "ok" : "warn";
}

function tintIndex(domains: readonly DomainOption[], domainId: string): number {
  const index = domains.findIndex((domain) => domain.id === domainId);
  return index < 0 ? 0 : index;
}

function tintForTitle(domains: readonly DomainOption[], title: string): string {
  const id = domains.find((domain) => domain.title === title)?.id ?? "";
  return domainTint(tintIndex(domains, id));
}

function goesToReview(file: InboxFile): boolean {
  return !isTrusted(file.confidence);
}

async function loadLive(run: CaidCall, connection: ConnectionMode): Promise<Page> {
  const [itemsR, batchesR, modelR, scanR, planR] = await Promise.allSettled([
    run("GET", "/ingest/items"),
    run("GET", "/ingest/batches"),
    run("GET", "/model"),
    run("POST", "/ingest/scan", {}),
    run("POST", "/ingest/plan", {}),
  ]);
  if (itemsR.status === "rejected") {
    // Fixture fallback only when probing an unreachable caid; live mode and non-network errors surface ErrorState.
    if (connection === "probe" && isCaidDown(itemsR.reason)) return fixturePage();
    return { ...loadingPage(), status: "error", detail: errorText(itemsR.reason) };
  }
  const warnings: string[] = [];
  if (modelR.status === "rejected") warnings.push(`Could not load model domains: ${errorText(modelR.reason)}`);
  if (batchesR.status === "rejected") warnings.push(`Could not load batch history: ${errorText(batchesR.reason)}`);
  if (scanR.status === "rejected") warnings.push(`Could not run scan: ${errorText(scanR.reason)}`);
  if (planR.status === "rejected") warnings.push(`Could not build plan: ${errorText(planR.reason)}`);

  const domains = modelR.status === "fulfilled" ? parseDomains(modelR.value) : [];
  const plan = planR.status === "fulfilled" ? parsePlan(planR.value) : { notes: [], byFolder: {} };
  return {
    status: "ready",
    source: "live",
    warnings,
    items: parseItems(itemsR.value, domains, plan.notes),
    batches: batchesR.status === "fulfilled" ? parseBatches(batchesR.value) : [],
    domains,
    folders: foldersFromPlan(plan, domains),
    planNotes: plan.notes,
    needsText: scanR.status === "fulfilled" ? parseNeedsText(scanR.value) : 0,
  };
}

function tableEntries(rows: FolderRow[], group: Group): TableEntry[] {
  if (group === "folder") return rows.map((row) => ({ kind: "row", row }));
  const order: string[] = [];
  const buckets = new Map<string, FolderRow[]>();
  for (const row of rows) {
    const list = buckets.get(row.domainTitle);
    if (!list) {
      buckets.set(row.domainTitle, [row]);
      order.push(row.domainTitle);
    } else {
      list.push(row);
    }
  }
  const entries: TableEntry[] = [];
  for (const title of order) {
    const list = buckets.get(title) ?? [];
    const notes = list.reduce((sum, row) => sum + row.notes, 0);
    entries.push({ kind: "head", title, notes });
    for (const row of list) entries.push({ kind: "row", row });
  }
  return entries;
}

function typeOptions(domains: DomainOption[], domainId: string, current: string): string[] {
  const types = domains.find((domain) => domain.id === domainId)?.types ?? [];
  if (current !== "" && !types.includes(current)) return [current, ...types];
  return types.length > 0 ? types : current === "" ? [] : [current];
}

export function View({ call, connection = "probe" }: ViewProps) {
  const run = call ?? browserCall;
  const [page, setPage] = useState<Page>(() => (connection === "offline" ? fixturePage() : loadingPage()));
  const [mode, setMode] = useState<Mode>("inbox");
  const [group, setGroup] = useState<Group>("folder");
  const [selectedId, setSelectedId] = useState("");
  const [checked, setChecked] = useState<string[]>([]);
  const [held, setHeld] = useState<string[]>([]);
  const [edits, setEdits] = useState<Record<string, PlacementEdit>>({});
  const [editing, setEditing] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [paste, setPaste] = useState("");
  const [batchOpen, setBatchOpen] = useState(false);
  const [diff, setDiff] = useState<DiffState | null>(null);
  const [notice, setNotice] = useState("");
  const [graduation, setGraduation] = useState<{ folder: string; lines: string[]; undo: boolean; done?: boolean } | null>(null);
  const [actionError, setActionError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [reload, setReload] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (connection === "offline") return;
    let cancel = false;
    setPage((current) => ({ ...current, status: "loading" }));
    loadLive(run, connection).then((next) => {
      if (!cancel) setPage(next);
    });
    return () => {
      cancel = true;
    };
  }, [call, connection, run, reload]);

  const ranked = rankInbox(page.items);
  const selected = ranked.find((file) => file.id === selectedId) ?? ranked[0] ?? null;
  const trusted = ranked.filter((file) => isTrusted(file.confidence));

  function placementOf(file: InboxFile): Placement {
    const edit = edits[file.id];
    if (!edit) {
      return {
        domain: file.domain,
        domainTitle: file.domainTitle,
        type: file.type,
        folder: file.folder,
        link: file.link,
      };
    }
    const domain = page.domains.find((item) => item.id === edit.domain);
    return {
      domain: edit.domain,
      domainTitle: domain?.title ?? edit.domain,
      type: edit.type,
      folder: edit.folder,
      link: edit.link,
    };
  }

  function baseEdit(file: InboxFile): PlacementEdit {
    return edits[file.id] ?? { domain: file.domain, type: file.type, folder: file.folder, link: file.link };
  }

  function openDiff(lines: string[], confirm: boolean, folder: string | null) {
    setDiff({ lines, confirm, folder });
  }

  function onApplyOne() {
    if (!selected) return;
    openDiff(inboxDiffLines(selected, placementOf(selected)), false, null);
  }

  function onApplySelected() {
    const chosen = ranked.filter((file) => checked.includes(file.id));
    if (chosen.length === 0) return;
    openDiff(chosen.flatMap((file) => inboxDiffLines(file, placementOf(file))), false, null);
  }

  function onApplyTrusted() {
    if (trusted.length === 0) return;
    openDiff(trusted.flatMap((file) => inboxDiffLines(file, placementOf(file))), false, null);
  }

  function onPreview(row: FolderRow) {
    openDiff(folderDiffLines(row.name, page.planNotes), false, null);
  }

  function onApplyPlan(row: FolderRow) {
    openDiff(folderDiffLines(row.name, page.planNotes), true, row.name);
  }

  async function onConfirm() {
    if (!diff?.confirm || !diff.folder || confirming) return;
    if (page.source !== "live") {
      setNotice("Nothing was written. The screen shows fixture data.");
      return;
    }
    setActionError("");
    setConfirming(true);
    try {
      await run("POST", "/ingest/apply", { folder: diff.folder, dry_run: false });
      // Close the diff so that a second click cannot send dry_run false again (behaviour 25).
      setDiff(null);
      setNotice("The folder plan is applied.");
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setConfirming(false);
    }
  }

  function onLeave(file: InboxFile) {
    setHeld((current) => (current.includes(file.id) ? current : [...current, file.id]));
    setNotice("The file stays in the inbox.");
  }

  async function onIgnore(file: InboxFile) {
    if (page.source !== "live" || !file.noteId) {
      setNotice(file.noteId ? "caid is down. Ignore makes no call." : "This file has no note id. Ignore makes no call.");
      return;
    }
    setActionError("");
    try {
      await run("POST", `/ingest/items/${encodeURIComponent(file.noteId)}/decide`, { decision: "ignore" });
      setNotice("The note is ignored.");
    } catch (error) {
      setActionError(errorText(error));
    }
  }

  async function submitText(text: string) {
    if (text.trim() === "") return;
    if (SAMPLES && page.source !== "live") {
      const first = text.trim().split("\n")[0] ?? "pasted.md";
      const name = first.endsWith(".md") ? first : "pasted.md";
      setPage((current) => ({ ...current, items: [pastedInboxFile(name, text), ...current.items] }));
      setPaste("");
      setPasteOpen(false);
      setNotice("The note is in the fixture inbox.");
      return;
    }
    setActionError("");
    try {
      const body = await run("POST", "/ingest/items", { text });
      setPage((current) => ({ ...current, items: parseItems(body, current.domains, current.planNotes) }));
      setPaste("");
      setPasteOpen(false);
      setNotice("The note is in the inbox.");
    } catch (error) {
      setActionError(errorText(error));
    }
  }

  async function onAddFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    for (const file of Array.from(list)) {
      try {
        await submitText(await file.text());
      } catch (error) {
        setActionError(errorText(error));
        return;
      }
    }
  }

  async function onScan() {
    if (page.source !== "live") {
      setNotice("The scan wrote nothing.");
      return;
    }
    setActionError("");
    try {
      const body = await run("POST", "/ingest/scan", {});
      const needsText = parseNeedsText(body);
      setPage((current) => ({ ...current, needsText }));
      setNotice("The scan wrote nothing.");
    } catch (error) {
      setActionError(errorText(error));
    }
  }

  async function onPlan() {
    if (page.source !== "live") {
      setNotice("The plan wrote nothing.");
      return;
    }
    setActionError("");
    try {
      const body = await run("POST", "/ingest/plan", {});
      const plan = parsePlan(body);
      setPage((current) => ({
        ...current,
        planNotes: plan.notes,
        folders: foldersFromPlan(plan, current.domains),
        items: applyPlanFrontMatter(current.items, plan.notes),
      }));
      setNotice("The plan wrote nothing.");
    } catch (error) {
      setActionError(errorText(error));
    }
  }

  const setFolderStatus = (name: string, status: string) =>
    setPage((current) => ({ ...current, folders: current.folders.map((f) => (f.name === name ? { ...f, status } : f)) }));

  /** Graduation writes a setting, so it shows the `validation.enforced_folders` diff first (00 · Principle 9). */
  async function onGraduate(row: FolderRow) {
    setActionError("");
    if (page.source !== "live") {
      setGraduation({ folder: row.name, lines: [`+ validation.enforced_folders: ${row.name}`], undo: false });
      return;
    }
    try {
      const body = (await run("POST", "/ingest/folders/graduate", { folder: row.name })) as { diff?: unknown };
      const lines = Array.isArray(body?.diff) ? body.diff.filter((l): l is string => typeof l === "string") : [];
      setGraduation({ folder: row.name, lines, undo: false });
    } catch (error) {
      setActionError(errorText(error));
    }
  }

  async function onConfirmGraduation() {
    if (!graduation) return;
    const { folder, undo } = graduation;
    if (page.source === "live") {
      try {
        await run("POST", "/ingest/folders/graduate", { folder, dry_run: false, undo });
      } catch (error) {
        setActionError(errorText(error));
        return;
      }
    }
    setFolderStatus(folder, undo ? "Adoption" : "Enforced");
    setGraduation(undo ? null : { folder, lines: [`- validation.enforced_folders: ${folder}`], undo: true, done: true });
    setNotice(undo ? `Undid the graduation of ${folder}.` : `Graduated ${folder}. New unlinked notes there are now errors.`);
  }

  async function onRevert(batch: IngestBatch) {
    if (batch.revertedAt) return;
    if (page.source !== "live") {
      setPage((current) => ({
        ...current,
        batches: current.batches.map((item) => (item.id === batch.id ? { ...item, revertedAt: "local" } : item)),
      }));
      setNotice("The batch is reverted on this screen.");
      return;
    }
    setActionError("");
    try {
      await run("POST", `/ingest/batches/${encodeURIComponent(batch.id)}/revert`, {});
      setPage((current) => ({
        ...current,
        batches: current.batches.map((item) => (item.id === batch.id ? { ...item, revertedAt: "reverted" } : item)),
      }));
      setNotice("The batch is reverted.");
    } catch (error) {
      setActionError(errorText(error));
    }
  }

  function onDomain(file: InboxFile, domainId: string) {
    const domain = page.domains.find((item) => item.id === domainId);
    const current = baseEdit(file);
    setEdits((prev) => ({
      ...prev,
      [file.id]: {
        ...current,
        domain: domainId,
        type: domain?.types[0] ?? current.type,
        folder: domain ? `vault/${domain.id}/` : current.folder,
      },
    }));
  }

  return (
    <div className="cai-shell">
    <StudioPage
      banner
      title="Ingest"
      lede="Turn unsorted notes, meeting notes, emails, and whole folders into placed, linked knowledge. The view writes only after you apply."
      actions={
        <>
          <p className="cai-muted">
            Apply ingest items: <Id>{APPLY_LEVEL}</Id>
          </p>
          <Segmented
            label="Ingest mode"
            value={mode}
            options={[
              { id: "inbox", label: "Inbox", count: ranked.length },
              { id: "bulk", label: "Bulk adoption" },
            ]}
            onChange={(id) => setMode(id === "bulk" ? "bulk" : "inbox")}
          />
        </>
      }
    >
      {page.status === "loading" ? <LoadingState label="Loading ingest" /> : null}

      {page.status === "error" ? (
        <ErrorState title="Ingest did not load" detail={page.detail ?? ""} onRetry={() => setReload((value) => value + 1)} />
      ) : null}

      {page.status === "ready" ? (
        <>
          {page.source === "fixture" ? <OfflineFixtureNotice /> : null}
          {page.warnings?.map((warning) => (
            <Notice key={warning} tone="warn">
              {warning}
            </Notice>
          ))}
          {actionError !== "" ? (
            <ErrorState title="The call failed" detail={actionError} onRetry={() => setActionError("")} />
          ) : null}
          {notice !== "" ? <Notice tone="info">{notice}</Notice> : null}

          <section aria-label="Batch history">
            <Card>
              <Toolbar>
                <SectionLabel>Batch history</SectionLabel>
                <button type="button" className="cai-button" aria-expanded={batchOpen} onClick={() => setBatchOpen((open) => !open)}>
                  {batchOpen ? "Hide batch history" : "Show batch history"}
                </button>
              </Toolbar>
              {batchOpen ? (
                <ul className="cai-list" aria-label="Applied batches">
                  {page.batches.map((batch) => (
                    <li key={batch.id} aria-label={batch.id}>
                      <DataRow>
                        <span className="cai-row">
                          <Id>{batch.id}</Id>
                          <span>{`${batch.files.length} files`}</span>
                          <span className="cai-muted">{batch.createdAt}</span>
                        </span>
                        {batch.revertedAt ? <Pill tone="warn">reverted</Pill> : (
                          <button type="button" className="cai-button" onClick={() => void onRevert(batch)}>
                            Revert
                          </button>
                        )}
                      </DataRow>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Card>
          </section>

          {mode === "inbox" ? (
            <InboxPane
              files={ranked}
              selected={selected}
              checked={checked}
              held={held}
              domains={page.domains}
              needsText={page.needsText}
              editing={editing}
              pasteOpen={pasteOpen}
              paste={paste}
              placementOf={placementOf}
              onSelect={setSelectedId}
              onToggle={(id) => setChecked((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))}
              onApplyOne={onApplyOne}
              onApplySelected={onApplySelected}
              onApplyTrusted={onApplyTrusted}
              trustedCount={trusted.length}
              onEditToggle={() => setEditing((value) => !value)}
              onDomain={onDomain}
              onType={(file, type) => setEdits((prev) => ({ ...prev, [file.id]: { ...baseEdit(file), type } }))}
              onFolder={(file, folder) => setEdits((prev) => ({ ...prev, [file.id]: { ...baseEdit(file), folder } }))}
              onLink={(file, link) => setEdits((prev) => ({ ...prev, [file.id]: { ...baseEdit(file), link } }))}
              onReset={(file) =>
                setEdits((prev) => {
                  const next = { ...prev };
                  delete next[file.id];
                  return next;
                })
              }
              onLeave={onLeave}
              onIgnore={(file) => void onIgnore(file)}
              onPasteToggle={() => setPasteOpen((value) => !value)}
              onPasteChange={setPaste}
              onPasteAdd={() => void submitText(paste)}
              onAddClick={() => fileInput.current?.click()}
              onAddFiles={(list) => void onAddFiles(list)}
              fileInput={fileInput}
              empty={page.source === "live" && ranked.length === 0}
            />
          ) : (
            <BulkPane
              folders={page.folders}
              domains={page.domains}
              group={group}
              onGroup={setGroup}
              onScan={() => void onScan()}
              onPlan={() => void onPlan()}
              onPreview={onPreview}
              onApplyPlan={onApplyPlan}
              onGraduate={onGraduate}
            />
          )}

          {graduation ? (
            <Card>
              <div role="region" aria-label="Graduation">
                <SectionLabel as="h2">{graduation.done ? `${graduation.folder} is enforced` : "Settings diff"}</SectionLabel>
                {graduation.done ? (
                  <button type="button" className="cai-button" onClick={() => setGraduation({ ...graduation, done: false })}>
                    Undo graduation
                  </button>
                ) : (
                  <>
                    <DiffBlock lines={graduation.lines} />
                    <p>workspace.yaml changes only when you confirm.</p>
                    <button type="button" className="cai-button-primary" onClick={() => void onConfirmGraduation()}>
                      {graduation.undo ? "Confirm undo" : "Confirm graduate"}
                    </button>
                  </>
                )}
              </div>
            </Card>
          ) : null}

          {diff ? (
            <Card>
              <div role="region" aria-label="Diff">
                <SectionLabel as="h2">Diff</SectionLabel>
                <DiffBlock lines={diff.lines} />
                {diff.confirm ? (
                  <>
                    <p>The write waits until you confirm.</p>
                    <button type="button" className="cai-button-primary" disabled={confirming} onClick={() => void onConfirm()}>
                      Confirm apply
                    </button>
                  </>
                ) : (
                  <p>Preview keeps the folder unchanged.</p>
                )}
              </div>
            </Card>
          ) : null}
        </>
      ) : null}
    </StudioPage>
    </div>
  );
}

function InboxPane(props: {
  files: InboxFile[];
  selected: InboxFile | null;
  checked: string[];
  held: string[];
  domains: DomainOption[];
  needsText: number;
  editing: boolean;
  pasteOpen: boolean;
  paste: string;
  placementOf: (file: InboxFile) => Placement;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  onApplyOne: () => void;
  onApplySelected: () => void;
  onApplyTrusted: () => void;
  trustedCount: number;
  onEditToggle: () => void;
  onDomain: (file: InboxFile, domainId: string) => void;
  onType: (file: InboxFile, type: string) => void;
  onFolder: (file: InboxFile, folder: string) => void;
  onLink: (file: InboxFile, link: string) => void;
  onReset: (file: InboxFile) => void;
  onLeave: (file: InboxFile) => void;
  onIgnore: (file: InboxFile) => void;
  onPasteToggle: () => void;
  onPasteChange: (value: string) => void;
  onPasteAdd: () => void;
  onAddClick: () => void;
  onAddFiles: (list: FileList | null) => void;
  fileInput: RefObject<HTMLInputElement | null>;
  empty: boolean;
}) {
  const place = props.selected ? props.placementOf(props.selected) : null;
  return (
    <>
      <DropZone
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          props.onAddFiles(event.dataTransfer.files);
        }}
      >
        <Toolbar>
          <span>
            Drop files here, or paste text. Watching <Id>vault/TO BE SORTED</Id>.
          </span>
          <button type="button" className="cai-button" onClick={props.onAddClick}>
            Add files
          </button>
          <button type="button" className="cai-button" aria-pressed={props.pasteOpen} onClick={props.onPasteToggle}>
            Paste text
          </button>
          <input
            ref={props.fileInput}
            type="file"
            multiple
            hidden
            aria-label="Add files"
            onChange={(event) => {
              props.onAddFiles(event.target.files);
              event.target.value = "";
            }}
          />
        </Toolbar>
      </DropZone>
      {props.pasteOpen ? (
        <Toolbar>
          <input
            aria-label="Pasted note text"
            className="cai-input"
            value={props.paste}
            onChange={(event) => props.onPasteChange(event.target.value)}
          />
          <button type="button" className="cai-button" onClick={props.onPasteAdd}>
            Add to inbox
          </button>
        </Toolbar>
      ) : null}
      <Toolbar>
        <button type="button" className="cai-button" disabled={props.checked.length === 0} onClick={props.onApplySelected}>
          {`Apply selected (${props.checked.length})`}
        </button>
        <button type="button" className="cai-button-primary" disabled={props.trustedCount === 0} onClick={props.onApplyTrusted}>
          {`Apply all sure (${props.trustedCount})`}
        </button>
        <span className="cai-muted">{`Sure means a classifier score of 0.70 or higher (classifier.sure_score). Apply ingest items: ${APPLY_LEVEL}.`}</span>
        {props.needsText > 0 ? (
          <span className="cai-muted">{`${props.needsText} files need text and are not classified in v1.`}</span>
        ) : null}
      </Toolbar>
      {props.empty ? (
        <EmptyState title="Inbox is empty" detail="New files in TO BE SORTED appear here as they arrive." />
      ) : (
        <Split
          main={
            <Card>
              <ul className="cai-list" aria-label="Inbox files">
                {props.files.map((file) => {
                  const rowPlace = props.placementOf(file);
                  const on = props.selected?.id === file.id;
                  return (
                    <li key={file.id}>
                      <DataRow selected={on}>
                        <div className="cai-row">
                          <input
                            type="checkbox"
                            aria-label={`Select ${file.name}`}
                            checked={props.checked.includes(file.id)}
                            onChange={() => props.onToggle(file.id)}
                          />
                          <button type="button" className="cai-row" aria-pressed={on} onClick={() => props.onSelect(file.id)}>
                            <Id>{file.name}</Id>
                            <Pill tone="neutral">{rowPlace.type}</Pill>
                            <span style={{ color: domainTint(tintIndex(props.domains, rowPlace.domain)) }}>{rowPlace.domainTitle}</span>
                            <span className="cai-muted">{rowPlace.folder}</span>
                            {goesToReview(file) ? <Pill tone="warn">goes to Review</Pill> : null}
                            <span className="cai-muted">{file.sourceLabel}</span>
                            {file.touched ? <span>touched this session</span> : null}
                            {props.held.includes(file.id) ? <span>left in inbox</span> : null}
                          </button>
                        </div>
                        <div>
                          <Id>{file.confidence.toFixed(2)}</Id>
                          <Meter value={file.confidence} tone={confidenceTone(file.confidence)} label={`Confidence ${file.name}`} />
                        </div>
                      </DataRow>
                    </li>
                  );
                })}
              </ul>
            </Card>
          }
          side={
            props.selected && place ? (
              <FileDetail
                file={props.selected}
                place={place}
                domains={props.domains}
                editing={props.editing}
                onApply={props.onApplyOne}
                onEditToggle={props.onEditToggle}
                onDomain={(domainId) => props.onDomain(props.selected as InboxFile, domainId)}
                onType={(type) => props.onType(props.selected as InboxFile, type)}
                onFolder={(folder) => props.onFolder(props.selected as InboxFile, folder)}
                onLink={(link) => props.onLink(props.selected as InboxFile, link)}
                onReset={() => props.onReset(props.selected as InboxFile)}
                onLeave={() => props.onLeave(props.selected as InboxFile)}
                onIgnore={() => props.onIgnore(props.selected as InboxFile)}
              />
            ) : null
          }
        />
      )}
    </>
  );
}

function FileDetail(props: {
  file: InboxFile;
  place: Placement;
  domains: DomainOption[];
  editing: boolean;
  onApply: () => void;
  onEditToggle: () => void;
  onDomain: (domainId: string) => void;
  onType: (type: string) => void;
  onFolder: (folder: string) => void;
  onLink: (link: string) => void;
  onReset: () => void;
  onLeave: () => void;
  onIgnore: () => void;
}) {
  const types = typeOptions(props.domains, props.place.domain, props.place.type);
  const tint = tintIndex(props.domains, props.place.domain);
  return (
    <Card>
      <SectionLabel>{props.file.sourceLabel}</SectionLabel>
      <h2>
        <Id>{props.file.name}</Id>
      </h2>
      <div role="region" aria-label="Proposal">
        <SectionLabel>Proposal</SectionLabel>
        <Field label="Proposed domain">
          <span style={{ color: domainTint(tint) }}>{props.place.domainTitle}</span>
        </Field>
        <Field label="Proposed type">{props.place.type}</Field>
        <p>{`Confidence ${props.file.confidence.toFixed(2)}`}</p>
        <p>{`Folder ${props.place.folder}`}</p>
        <p>
          Links to <Pill tone="accent">{props.place.link}</Pill>
        </p>
        {props.file.method !== "" ? <p className="cai-muted">{`Method: ${props.file.method}`}</p> : null}
        {goesToReview(props.file) ? <Pill tone="warn">goes to Review</Pill> : null}
      </div>
      {props.editing ? (
        <>
          <SectionLabel>Edit placement</SectionLabel>
          <Field label="Domain">
            <select className="cai-input" value={props.place.domain} onChange={(event) => props.onDomain(event.target.value)}>
              {props.domains.map((domain) => (
                <option key={domain.id} value={domain.id}>
                  {domain.title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Type">
            <select className="cai-input" value={props.place.type} onChange={(event) => props.onType(event.target.value)}>
              {types.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Folder">
            <input className="cai-input" value={props.place.folder} onChange={(event) => props.onFolder(event.target.value)} />
          </Field>
          <Field label="Link">
            <input className="cai-input" value={props.place.link} onChange={(event) => props.onLink(event.target.value)} />
          </Field>
          <button type="button" className="cai-button" onClick={props.onReset}>
            Reset to proposal
          </button>
        </>
      ) : null}
      <section role="region" aria-label="Front matter">
        <SectionLabel as="h3">Front matter that would be written</SectionLabel>
        <DiffBlock lines={props.file.frontMatter.map((line) => `+ ${line}`)} />
      </section>
      <section role="region" aria-label="Extracted items">
        <SectionLabel as="h3">Extracted items</SectionLabel>
        {props.file.extracted.map((item) => (
          <p key={`${item.kind}-${item.text}`}>
            <Pill tone="neutral">{item.kind}</Pill>
            {` ${item.text} ${item.confidence.toFixed(2)} ${item.destination}`}
          </p>
        ))}
      </section>
      <section role="region" aria-label="Evidence">
        <SectionLabel as="h3">Evidence</SectionLabel>
        {props.file.evidence.map((item) => (
          <p key={`${item.ref}-${item.text}`}>
            <Id>{item.ref}</Id>
            {`: ${item.text}`}
          </p>
        ))}
      </section>
      <Toolbar>
        <button type="button" className="cai-button-primary" onClick={props.onApply}>
          Apply
        </button>
        <button type="button" className="cai-button" aria-pressed={props.editing} onClick={props.onEditToggle}>
          Edit placement
        </button>
        <button type="button" className="cai-button" onClick={props.onLeave}>
          Leave in inbox
        </button>
        <button type="button" className="cai-button" onClick={props.onIgnore}>
          Ignore
        </button>
      </Toolbar>
      <p className="cai-muted">The edit stays on screen. The apply body has no placement fields.</p>
    </Card>
  );
}

function BulkPane(props: {
  folders: FolderRow[];
  domains: DomainOption[];
  group: Group;
  onGroup: (group: Group) => void;
  onScan: () => void;
  onPlan: () => void;
  onPreview: (row: FolderRow) => void;
  onApplyPlan: (row: FolderRow) => void;
  onGraduate: (row: FolderRow) => Promise<void>;
}) {
  const entries = tableEntries(props.folders, props.group);
  return (
    <>
      <ol className="cai-list cai-toolbar" aria-label="Bulk adoption steps">
        {STEPS.map((step, index) => (
          <li key={step.label}>
            <Card>
              <span>{index + 1}</span>
              <span>{step.label}</span>
              <span className="cai-muted">{step.note}</span>
            </Card>
          </li>
        ))}
      </ol>
      <Toolbar>
        <Segmented
          label="Folder table grouping"
          value={props.group}
          options={[
            { id: "folder", label: "By folder" },
            { id: "domain", label: "Group by domain" },
          ]}
          onChange={(id) => props.onGroup(id === "domain" ? "domain" : "folder")}
        />
        <button type="button" className="cai-button" onClick={props.onScan}>
          Run scan
        </button>
        <button type="button" className="cai-button" onClick={props.onPlan}>
          Build plan
        </button>
      </Toolbar>
      <Card>
      <table aria-label="Folder table">
        <thead>
          <tr>
            <th>Folder</th>
            <th>Domain</th>
            <th>Notes</th>
            <th>Linked</th>
            <th>Planned</th>
            <th>In review</th>
            <th>{`Coverage (target ${Math.round(COVERAGE_TARGET * 100)}%)`}</th>
            <th>Status</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) =>
            entry.kind === "head" ? (
              <tr key={`head-${entry.title}`}>
                <th scope="row" colSpan={9}>
                  <span style={{ color: tintForTitle(props.domains, entry.title) }}>
                    {`${entry.title} · ${entry.notes} notes`}
                  </span>
                </th>
              </tr>
            ) : (
              <tr key={entry.row.name}>
                <td><Id>{entry.row.name}</Id></td>
                <td>
                  <span style={{ color: domainTint(tintIndex(props.domains, entry.row.domainId)) }}>{entry.row.domainTitle}</span>
                </td>
                <td>{entry.row.notes}</td>
                <td>{entry.row.linked}</td>
                <td>{entry.row.planned}</td>
                <td>{entry.row.review}</td>
                <td>
                  <Meter
                    value={coverageRatio(entry.row)}
                    tone={coverageRatio(entry.row) >= COVERAGE_TARGET ? "ok" : "warn"}
                    label={`Coverage ${entry.row.name}`}
                  />
                  {`${Math.round(coverageRatio(entry.row) * 100)}%`}
                </td>
                <td><Pill tone={entry.row.status === "Enforced" ? "ok" : entry.row.status === "Adoption" ? "warn" : "neutral"}>{entry.row.status}</Pill></td>
                <td>
                  <div className="cai-toolbar">
                    {canApplyFolder(entry.row) ? (
                      <>
                        <button type="button" className="cai-button" onClick={() => props.onPreview(entry.row)}>
                          Preview diff
                        </button>
                        <button type="button" className="cai-button" onClick={() => props.onApplyPlan(entry.row)}>
                          Apply plan
                        </button>
                      </>
                    ) : null}
                    {canGraduateFolder(entry.row) ? (
                      <button type="button" className="cai-button" onClick={() => void props.onGraduate(entry.row)}>
                        Graduate
                      </button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ),
          )}
        </tbody>
      </table>
      </Card>
      <p className="cai-muted">A folder can graduate at the coverage target. Graduation turns on enforced validation there.</p>
    </>
  );
}
