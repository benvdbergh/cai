import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { browserCall, errorText, type CaidCall } from "../../caid/browser.ts";
import type { ConnectionMode } from "../../ui/useCaidLoad.ts";
import { DiffBlock, domainTint, Field, Notice, Page, Pill, SampleNotice, Segmented, Toolbar } from "../../ui/kit/index.tsx";
import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import { callOperation } from "../../caid/operations.ts";
import { loadViewpointBundle, toCaid } from "./api.ts";
import {
  allowedRelations,
  autoPositions,
  canvasSize,
  domainTitle,
  emptyDiagram,
  graphModel,
  matrixModel,
  missingPositionIds,
  pendingLines,
  pipelinePreview,
  relationChoices,
  scopeRows,
  slug,
  toYaml,
  treeRows,
  tuplesFrom,
  unifiedDiff,
  uniqueId,
  validPositions,
  validate,
  type DiagramItem,
} from "./model.ts";
import {
  BOX_H,
  BOX_W,
  HANDOFF_EVENT,
  VIEWPOINT_TOOLS,
  type AgentHandoff,
  type DiagramEdit,
  type Layout,
  type NodeState,
  type Viewpoint,
  type ViewpointBundle,
} from "./types.ts";
import "./viewpoints.css";

import { CREATE_VIEWPOINT_FILTER } from "../../catalog.ts";

export { CREATE_VIEWPOINT_FILTER };

export interface ViewProps {
  load?: () => Promise<ViewpointBundle>;
  /** A caller for tests. The extension host forwards the call when this is omitted. */
  call?: CaidCall;
  /** `offline` shows the fixture; the default probes caid and falls back to the fixture when it is down. */
  connection?: ConnectionMode;
  /** Select this viewpoint first when it is listed, or pass CREATE_VIEWPOINT_FILTER to open in create mode. */
  initialId?: string;
  /** Start with a fresh draft viewpoint in edit mode. */
  initialCreate?: boolean;
}

type Phase =
  | { kind: "loading" }
  | { kind: "error"; detail: string }
  | { kind: "ready"; bundle: ViewpointBundle };

type PendingWrite = {
  kind: "save" | "delete" | "diagram" | "apply" | "pipeline";
  diff: string;
  confirmLabel: string;
};

const LAYOUTS: Layout[] = ["tree", "list", "graph", "diagram", "matrix", "heatmap"];

export function View({ load: given, call, connection = "probe", initialId, initialCreate }: ViewProps = {}): ReactElement {
  const fallback = useCallback(() => loadViewpointBundle(connection, call), [connection, call]);
  const load = given ?? fallback;
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setPhase({ kind: "loading" });
    load().then(
      (bundle) => {
        if (live) setPhase({ kind: "ready", bundle });
      },
      (error: unknown) => {
        if (!live) return;
        const detail = error instanceof Error ? error.message : "The viewpoint list failed.";
        setPhase({ kind: "error", detail });
      },
    );
    return () => {
      live = false;
    };
  }, [load, attempt]);

  if (phase.kind === "loading") return <LoadingState label="Loading viewpoints" />;
  if (phase.kind === "error") {
    return (
      <ErrorState
        title="Viewpoints did not load"
        detail={phase.detail}
        onRetry={() => setAttempt((value) => value + 1)}
      />
    );
  }
  return <Ready initial={phase.bundle} run={call ?? browserCall} initialId={initialId} initialCreate={initialCreate || initialId === CREATE_VIEWPOINT_FILTER} />;
}

function makeDraftViewpoint(existingIds: string[], seed?: Viewpoint): Viewpoint {
  const id = uniqueId(seed ? `${seed.id}-copy` : "new-viewpoint", existingIds);
  return seed
    ? { ...structuredClone(seed), id, title: `${seed.title} (copy)`, origin: "user", draft: true }
    : {
        id,
        title: "New viewpoint",
        question: "",
        domains: ["portfolio"],
        types: ["Capability"],
        relations: ["SUPPORTED_BY"],
        depth: 1,
        state: "baseline",
        layer: "core",
        where: "",
        layout: "list",
        groupBy: "none",
        measure: "count(SUPPORTED_BY)",
        origin: "user",
        draft: true,
        positions: {},
      };
}

function Ready({ initial, run, initialId, initialCreate }: { initial: ViewpointBundle; run: CaidCall; initialId?: string; initialCreate?: boolean }): ReactElement {
  const live = initial.live === true;
  const [initialSetup] = useState(() => {
    if (initialCreate) {
      const draft = makeDraftViewpoint(initial.viewpoints.map((vp) => vp.id));
      return {
        viewpoints: [...initial.viewpoints, draft],
        selectedId: draft.id,
        editOpen: true,
      };
    }
    const listedFirst = initial.viewpoints.filter((vp) => vp.origin === "user" || vp.origin === "agent");
    return {
      viewpoints: initial.viewpoints,
      selectedId: listedFirst.find((vp) => vp.id === initialId)?.id ?? listedFirst[0]?.id ?? "",
      editOpen: false,
    };
  });
  const [viewpoints, setViewpoints] = useState(initialSetup.viewpoints);
  const [saved, setSaved] = useState<Record<string, Viewpoint>>(() => {
    const map: Record<string, Viewpoint> = {};
    for (const vp of initial.viewpoints) {
      if (!vp.draft) map[vp.id] = structuredClone(vp);
    }
    return map;
  });
  const [selectedId, setSelectedId] = useState(initialSetup.selectedId);
  const [editOpen, setEditOpen] = useState(initialSetup.editOpen);
  const [yamlOpen, setYamlOpen] = useState(false);
  const [ask, setAsk] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<PendingWrite | null>(null);
  const [diagrams, setDiagrams] = useState<Record<string, DiagramEdit>>({});
  const [tool, setTool] = useState<"select" | "connect">("select");
  const [connectFrom, setConnectFrom] = useState("");
  const [pair, setPair] = useState<{ from: string; to: string } | null>(null);
  const [addState, setAddState] = useState<NodeState>("baseline");
  const [selectedEl, setSelectedEl] = useState("");
  const drag = useRef<{ id: string; sx: number; sy: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    const end = (): void => {
      drag.current = null;
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, []);

  const listed = useMemo(
    () => viewpoints.filter((vp) => vp.origin === "user" || vp.origin === "agent"),
    [viewpoints],
  );
  const nodeIds = useMemo(() => new Set(initial.nodes.map((node) => node.id)), [initial.nodes]);

  function createDraft(seed?: Viewpoint): void {
    const draft = makeDraftViewpoint(viewpoints.map((vp) => vp.id), seed);
    setViewpoints((list) => [...list, draft]);
    setSelectedId(draft.id);
    setEditOpen(true);
    setYamlOpen(false);
    setPending(null);
    setMessage("");
  }

  if (listed.length === 0) {
    return (
      <EmptyState
        title="No viewpoints yet"
        detail="Create a viewpoint for a stakeholder question."
        actionLabel="Create new viewpoint"
        onAction={() => createDraft()}
      />
    );
  }

  const found = viewpoints.find((item) => item.id === selectedId) ?? listed[0];
  if (!found) {
    return (
      <EmptyState
        title="No viewpoints yet"
        detail="Create a viewpoint for a stakeholder question."
        actionLabel="Create new viewpoint"
        onAction={() => createDraft()}
      />
    );
  }
  const vp: Viewpoint = found;

  const stored = saved[vp.id];
  const edit = diagrams[vp.id] ?? emptyDiagram();
  const errors = validate(vp, initial.domains);
  const rows = scopeRows(vp, initial);
  const missing = missingPositionIds(vp.positions, nodeIds);
  const savedPoints = validPositions(stored?.positions ?? {}, nodeIds);
  const livePoints = edit.mode === "manual" ? edit.positions : savedPoints;

  function patch(partial: Partial<Viewpoint>): void {
    setViewpoints((list) => list.map((item) => (item.id === vp.id ? { ...item, ...partial } : item)));
  }

  function updateDiagram(fn: (current: DiagramEdit) => DiagramEdit): void {
    setDiagrams((all) => {
      const current = all[vp.id] ?? emptyDiagram();
      return { ...all, [vp.id]: fn(current) };
    });
  }

  function publish(detail: AgentHandoff, text: string): void {
    setMessage(text);
    window.dispatchEvent(new CustomEvent(HANDOFF_EVENT, { detail }));
  }

  function fileText(source: Viewpoint, points: Record<string, { x: number; y: number }>): string {
    return toYaml(source, source.layout === "diagram" ? points : undefined);
  }

  function chooseSave(): void {
    if (errors.length > 0) {
      setPending(null);
      return;
    }
    const before = stored ? fileText(stored, savedPoints) : "";
    const after = fileText(vp, livePoints);
    if (before === after && !vp.draft) {
      setPending(null);
      setMessage("No changes to write.");
      return;
    }
    setPending({ kind: "save", diff: unifiedDiff(before, after), confirmLabel: "Confirm write" });
  }

  function confirmSave(): void {
    let next: Viewpoint = { ...vp, draft: false, positions: vp.layout === "diagram" ? tuplesFrom(livePoints) : vp.positions };
    if (vp.draft) {
      const id = uniqueId(slug(vp.title), viewpoints.map((item) => item.id).filter((id) => id !== vp.id));
      next = { ...next, id };
    }
    const commit = () => {
      setViewpoints((list) => list.map((item) => (item.id === vp.id ? next : item)));
      setSaved((map) => ({ ...map, [next.id]: structuredClone(next) }));
      setSelectedId(next.id);
      setPending(null);
    };
    if (!live) {
      commit();
      setMessage("Saved on the sample list. caid is not connected.");
      return;
    }
    callOperation(run, "viewpoints.save", { id: next.id, viewpoint: toCaid(next) }).then(
      (result) => {
        if ((result as { status?: unknown })?.status === "queued") {
          setPending(null);
          setMessage("The save is queued.");
          return;
        }
        commit();
        setMessage(`Saved model/viewpoints/${next.id}.yaml.`);
      },
      (error: unknown) => setMessage(errorText(error)),
    );
  }

  function confirmDelete(): void {
    const rest = viewpoints.filter((item) => item.id !== vp.id);
    const commit = () => {
      setViewpoints(rest);
      setSelectedId(rest.find((item) => item.origin === "user" || item.origin === "agent")?.id ?? "");
      setPending(null);
    };
    if (!live || vp.draft) {
      commit();
      setMessage(live ? "Deleted the unsaved draft." : "Deleted on the sample list. caid is not connected.");
      return;
    }
    callOperation(run, "viewpoints.delete", { id: vp.id }).then(
      () => {
        commit();
        setMessage(`Deleted model/viewpoints/${vp.id}.yaml.`);
      },
      (error: unknown) => setMessage(errorText(error)),
    );
  }

  function confirmDiagram(): void {
    const next = { ...vp, positions: tuplesFrom(livePoints) };
    const commit = () => {
      setViewpoints((list) => list.map((item) => (item.id === vp.id ? next : item)));
      setSaved((map) => ({ ...map, [vp.id]: structuredClone({ ...(map[vp.id] ?? next), positions: next.positions }) }));
      updateDiagram((current) => ({ ...current, mode: "saved", positions: {} }));
      setPending(null);
    };
    if (!live) {
      commit();
      setMessage("Saved positions on the sample list. caid is not connected.");
      return;
    }
    const base = stored ?? vp;
    callOperation(run, "viewpoints.save", { id: vp.id, viewpoint: toCaid({ ...base, positions: next.positions }) }).then(
      () => {
        commit();
        setMessage(`Saved positions in model/viewpoints/${vp.id}.yaml.`);
      },
      (error: unknown) => setMessage(errorText(error)),
    );
  }

  function confirmApply(): void {
    updateDiagram((current) => ({
      ...current,
      added: current.added.map((node) => ({ ...node, applied: true })),
      addedEdges: current.addedEdges.map((edge) => ({ ...edge, applied: true })),
      retired: current.retired.map((item) => ({ ...item, applied: true })),
      renames: current.renames.map((item) => ({ ...item, applied: true })),
    }));
    setPending(null);
    setMessage("Staged edits stay in this view. caid was not called.");
  }

  function confirmPipeline(): void {
    publish(
      {
        kind: "question-pipeline",
        tools: ["run_automation"],
        viewpointId: vp.id,
        question: vp.question,
        automation: "ingest-for-question",
        "dry-run": true,
      },
      "Dry run sent to the IDE agent. Tool: run_automation. Automation: ingest-for-question.",
    );
    setPending(null);
  }

  function confirmPending(): void {
    if (!pending) return;
    if (pending.kind === "save") confirmSave();
    else if (pending.kind === "delete") confirmDelete();
    else if (pending.kind === "diagram") confirmDiagram();
    else if (pending.kind === "apply") confirmApply();
    else confirmPipeline();
  }

  function askAgent(): void {
    const question = ask.trim();
    if (!question) {
      setMessage("Type a stakeholder question first.");
      return;
    }
    publish(
      { kind: "viewpoint-question", question, tools: [...VIEWPOINT_TOOLS], viewpointId: vp.id },
      `Question sent to the IDE agent. Tools: ${VIEWPOINT_TOOLS.join(", ")}.`,
    );
    setAsk("");
  }

  const items = diagramItems(vp, initial, edit, rows);
  const auto = autoPositions(items, initial.domains);
  const placed = new Map(items.map((item) => [item.id, livePoints[item.id] ?? auto[item.id] ?? { x: 24, y: 24 }]));
  const size = canvasSize([...placed.values()]);
  const names = new Map(items.map((item) => [item.id, item.name]));

  return (
    <Page title="Viewpoints">
      {live ? null : <SampleNotice>caid is not connected, so edits stay on this sample list.</SampleNotice>}
      <Toolbar>
        <button type="button" className="cai-button-primary" onClick={() => createDraft()}>
          Create new viewpoint
        </button>
      </Toolbar>
      <ul className="cai-list" aria-label="Viewpoints">
        {listed.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className="cai-row"
              aria-current={item.id === vp.id ? "true" : undefined}
              onClick={() => {
                setSelectedId(item.id);
                setPending(null);
                setPair(null);
                setConnectFrom("");
                setSelectedEl("");
                setEditOpen(false);
                setYamlOpen(false);
                setMessage("");
              }}
            >
              <span>{item.title}</span>
              {item.origin === "agent" ? <Pill tone="accent">agent</Pill> : null}
              {item.draft ? <Pill tone="neutral">draft</Pill> : null}
            </button>
          </li>
        ))}
      </ul>

      <article aria-label={vp.title} data-origin={vp.origin} data-draft={vp.draft ? "true" : "false"} data-file-id={vp.id}>
        <div className="vp-header">
          <h1>{vp.title}</h1>
          {vp.draft ? <Pill tone="neutral">draft</Pill> : null}
          {vp.origin === "agent" ? <Pill tone="accent">agent</Pill> : null}
          <Pill tone={vp.state === "target" ? "target" : "neutral"}>{vp.state}</Pill>
        </div>
        {vp.question ? <p>{vp.question}</p> : null}
        <p className="cai-muted">model/viewpoints/{vp.id}.yaml</p>
        <p>Stored title: {stored?.title ?? ""}</p>
        <Toolbar>
          <button type="button" className="cai-button-primary" onClick={() => setEditOpen((open) => !open)}>
            {editOpen ? "Close editor" : "Edit"}
          </button>
          <button type="button" className="cai-button" onClick={() => createDraft(vp)}>
            Duplicate
          </button>
          <button
            type="button"
            className="cai-button"
            onClick={() => {
              const text = stored ? fileText(stored, savedPoints) : fileText(vp, livePoints);
              const body = text
                .split("\n")
                .map((line) => `- ${line}`)
                .join("\n");
              setPending({
                kind: "delete",
                diff: `- model/viewpoints/${vp.id}.yaml\n${body}`,
                confirmLabel: "Confirm write",
              });
            }}
          >
            Delete
          </button>
          {vp.question.trim() ? (
            <button
              type="button"
              className="cai-button"
              onClick={() => setPending({ kind: "pipeline", diff: pipelinePreview(vp), confirmLabel: "Send to IDE agent" })}
            >
              Run question pipeline
            </button>
          ) : null}
        </Toolbar>
        {message ? <Notice tone="info">{message}</Notice> : null}
        {editOpen ? (
          <section className="vp-query" aria-label="Query">
            <Field label="Title">
              <input className="cai-input" value={vp.title} onChange={(event) => patch({ title: event.target.value })} />
            </Field>
            <Field label="Question">
              <input className="cai-input" value={vp.question} onChange={(event) => patch({ question: event.target.value })} />
            </Field>
            <div>
              <div className="cai-muted">Domains</div>
              <div className="vp-chips">
                {initial.domains.map((domain) => (
                  <button
                    key={domain.id}
                    type="button"
                    className="cai-button"
                    aria-pressed={vp.domains.includes(domain.id)}
                    onClick={() => patch({ domains: toggle(vp.domains, domain.id) })}
                  >
                    <span style={{ color: domainTint(initial.domains.findIndex((item) => item.id === domain.id)) }}>{domain.title}</span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="cai-muted">Types</div>
              <div className="vp-chips">
                {typesIn(initial, vp.domains).map((type) => (
                  <button
                    key={type}
                    type="button"
                    className="cai-button"
                    aria-pressed={vp.types.includes(type)}
                    onClick={() => patch({ types: toggle(vp.types, type) })}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="cai-muted">Relations to follow</div>
              <div className="vp-chips">
                {relationChoices(initial, vp.domains).map((relation) => (
                  <button
                    key={relation}
                    type="button"
                    className="cai-button"
                    aria-pressed={vp.relations.includes(relation)}
                    onClick={() => patch({ relations: toggle(vp.relations, relation) })}
                  >
                    {relation}
                  </button>
                ))}
              </div>
            </div>
            <div className="vp-toolbar">
              <button type="button" className="cai-button" aria-label="Decrease depth" onClick={() => patch({ depth: Math.max(1, vp.depth - 1) })}>
                -
              </button>
              <span>Depth {vp.depth}</span>
              <button type="button" className="cai-button" aria-label="Increase depth" onClick={() => patch({ depth: Math.min(5, vp.depth + 1) })}>
                +
              </button>
            </div>
            <Segment label="State" value={vp.state} options={["baseline", "target", "both"] as const} onPick={(state) => patch({ state })} />
            <Segment label="Layer" value={vp.layer} options={["core", "core+working"] as const} onPick={(layer) => patch({ layer })} />
            <Segment label="Layout" value={vp.layout} options={LAYOUTS} onPick={(layout) => patch({ layout })} />
            <Segment label="Group by" value={vp.groupBy} options={["none", "parent", "type", "domain"] as const} onPick={(groupBy) => patch({ groupBy })} />
            <Field label="Where">
              <input className="cai-input" value={vp.where} onChange={(event) => patch({ where: event.target.value })} />
            </Field>
            <Field label="Measure">
              <input className="cai-input" value={vp.measure} onChange={(event) => patch({ measure: event.target.value })} />
            </Field>
            <div className="vp-chips">
              {initial.measurePresets.map((preset) => (
                <button key={preset} type="button" className="cai-button" onClick={() => patch({ measure: preset })}>
                  {preset}
                </button>
              ))}
            </div>
            <div role={errors.length > 0 ? "alert" : undefined}>{errors[0] ?? "Valid viewpoint."}</div>
            <Toolbar>
              <button type="button" className="cai-button-primary" onClick={chooseSave}>
                Save
              </button>
              <button
                type="button"
                className="cai-button"
                onClick={() => {
                  if (!stored) return;
                  setViewpoints((list) => list.map((item) => (item.id === vp.id ? structuredClone(stored) : item)));
                  setPending(null);
                  setMessage("Reverted to the saved viewpoint.");
                }}
              >
                Revert
              </button>
              <button type="button" className="cai-button" onClick={() => setYamlOpen((open) => !open)}>
                {yamlOpen ? "Close YAML" : "Open as YAML"}
              </button>
            </Toolbar>
            {yamlOpen ? (
              <section aria-label="YAML">
                <pre className="vp-pre">{fileText(vp, livePoints)}</pre>
              </section>
            ) : null}
            <Toolbar>
              <Field label="Ask an agent">
                <input className="cai-input" value={ask} onChange={(event) => setAsk(event.target.value)} />
              </Field>
              <button type="button" className="cai-button" onClick={askAgent}>
                Draft viewpoint
              </button>
            </Toolbar>
          </section>
        ) : null}

        {pending ? (
          <section aria-label="Diff">
            <DiffBlock lines={pending.diff.split("\n")} />
            <Toolbar>
              <button type="button" className="cai-button-primary" onClick={confirmPending}>
                {pending.confirmLabel}
              </button>
              <button type="button" className="cai-button" onClick={() => setPending(null)}>
                Cancel
              </button>
            </Toolbar>
          </section>
        ) : null}

        <p className="cai-muted">
          {rows.length} in scope, measure {vp.measure}
        </p>
        <div className="vp-legend">
          <Pill tone="fail">0 fail</Pill>
          <Pill tone="warn">1 warn</Pill>
          <Pill tone="ok">2+ ok</Pill>
          <Pill tone="target">target</Pill>
        </div>

        {rows.length === 0 && vp.layout !== "diagram" ? (
          <EmptyState title="Nothing in scope" detail="Adjust domains, types, state, or where." />
        ) : null}
        {rows.length > 0 && vp.layout === "heatmap" ? <Heatmap rows={rows} domains={initial.domains} /> : null}
        {rows.length > 0 && vp.layout === "list" ? <List rows={rows} /> : null}
        {rows.length > 0 && vp.layout === "tree" ? <Tree vp={vp} bundle={initial} /> : null}
        {rows.length > 0 && vp.layout === "matrix" ? <Matrix vp={vp} bundle={initial} /> : null}
        {rows.length > 0 && vp.layout === "graph" ? <Graph vp={vp} bundle={initial} /> : null}
        {vp.layout === "diagram" ? (
          <section aria-label="Diagram">
            {missing.map((id) => (
              <p key={id}>Position for {id} names a missing node.</p>
            ))}
            <div className="vp-toolbar">
              <Segmented
                label="Diagram tool"
                value={tool}
                options={[
                  { id: "select", label: "Select and move" },
                  { id: "connect", label: "Connect" },
                ]}
                onChange={(id) => {
                  setTool(id as "select" | "connect");
                  setConnectFrom("");
                  setPair(null);
                }}
              />
              {paletteTypes(initial, vp.domains).map((type) => (
                <button
                  key={type}
                  type="button"
                  className="cai-button"
                  aria-label={`Add ${type}`}
                  onClick={() => {
                    const domain = initial.domains.find((item) => vp.domains.includes(item.id) && item.types.includes(type));
                    const id = `NEW-${String(edit.added.length + 1).padStart(2, "0")}`;
                    updateDiagram((current) => ({
                      ...current,
                      added: [
                        ...current.added,
                        {
                          id,
                          name: `New ${type}`,
                          type,
                          domain: domain?.id ?? vp.domains[0] ?? "systems",
                          state: addState,
                          applied: false,
                        },
                      ],
                    }));
                    setSelectedEl(id);
                  }}
                >
                  {type}
                </button>
              ))}
              <Segmented
                label="New node state"
                value={addState}
                options={[
                  { id: "baseline", label: "Add as baseline" },
                  { id: "target", label: "Add as target" },
                ]}
                onChange={(id) => setAddState(id as "baseline" | "target")}
              />
              <button
                type="button"
                className="cai-button"
                onClick={() => {
                  updateDiagram((current) => ({ ...current, mode: "manual", positions: {} }));
                  setMessage("Auto layout applied.");
                }}
              >
                Auto layout
              </button>
              <button
                type="button"
                className="cai-button-primary"
                onClick={() => {
                  const before = fileText(stored ?? { ...vp, positions: {} }, savedPoints);
                  const after = fileText({ ...vp, layout: "diagram" }, livePoints);
                  setPending({ kind: "diagram", diff: unifiedDiff(before, after) || "No position changes.", confirmLabel: "Confirm write" });
                }}
              >
                Save diagram
              </button>
            </div>
            <p className="cai-muted">
              {tool === "connect"
                ? connectFrom
                  ? "Click the element the relation points to."
                  : "Click the element the relation starts from."
                : "Drag an element to move it. Save stores that position with the viewpoint."}
            </p>
            {pair ? (
              <PairBar
                bundle={initial}
                items={items}
                pair={pair}
                onCancel={() => setPair(null)}
                onPick={(entry) => {
                  updateDiagram((current) => ({
                    ...current,
                    addedEdges: [...current.addedEdges, { from: pair.from, to: pair.to, relation: entry.relation, term: entry.term, applied: false }],
                  }));
                  setPair(null);
                  setMessage(`Relation ${entry.relation} is staged.`);
                }}
                onPropose={(fromType, toType) => {
                  publish(
                    { kind: "propose-model-change", tools: ["propose_model_change"], fromType, toType, viewpointId: vp.id },
                    `Handed to the IDE agent. Tool: propose_model_change. From ${fromType} to ${toType}.`,
                  );
                  setPair(null);
                }}
              />
            ) : null}
            <div className="vp-split">
              <div className="vp-main">
                <div
                  className="vp-canvas"
                  data-testid="diagram-canvas"
                  style={{ width: size.width, height: size.height }}
                  onPointerMove={(event) => {
                    const current = drag.current;
                    if (!current) return;
                    const x = Math.max(0, Math.round(current.ox + event.clientX - current.sx));
                    const y = Math.max(0, Math.round(current.oy + event.clientY - current.sy));
                    setDiagrams((all) => {
                      const diagram = all[vp.id] ?? emptyDiagram();
                      const base = diagram.mode === "manual" ? diagram.positions : { ...savedPoints };
                      return {
                        ...all,
                        [vp.id]: { ...diagram, mode: "manual", positions: { ...base, [current.id]: { x, y } } },
                      };
                    });
                  }}
                  onPointerUp={() => {
                    drag.current = null;
                  }}
                >
                  <svg width={size.width} height={size.height} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
                    <defs>
                      <marker id="vp-arrow" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto">
                        <path d="M0,0 L8,4 L0,8 Z" fill="var(--vscode-foreground)" />
                      </marker>
                    </defs>
                    {diagramEdges(vp, initial, edit, placed).map((edge) => (
                      <g key={edge.key}>
                        <line
                          x1={edge.x1}
                          y1={edge.y1}
                          x2={edge.x2}
                          y2={edge.y2}
                          stroke="var(--vscode-foreground)"
                          strokeDasharray={edge.dashed ? "4 3" : undefined}
                          markerEnd="url(#vp-arrow)"
                        />
                        <text x={(edge.x1 + edge.x2) / 2} y={(edge.y1 + edge.y2) / 2} fill="var(--vscode-foreground)" fontSize="11">
                          {edge.label}
                        </text>
                      </g>
                    ))}
                  </svg>
                  {items.map((item) => {
                    const point = placed.get(item.id) ?? { x: 24, y: 24 };
                    const dashed = item.state === "target" || item.pending;
                    const label = domainTitle(initial.domains, item.domain);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={dashed ? "vp-element vp-target" : "vp-element"}
                        aria-label={`${item.name}, ${item.type}, ${label}`}
                        data-id={item.id}
                        data-domain={item.domain}
                        data-state={item.state}
                        data-x={Math.round(point.x)}
                        data-y={Math.round(point.y)}
                        style={{
                          left: point.x,
                          top: point.y,
                          ...(dashed ? { outline: "1px dashed var(--vscode-foreground)", outlineOffset: 2 } : {}),
                        }}
                        onClick={() => {
                          if (tool === "connect") {
                            if (!connectFrom) {
                              setConnectFrom(item.id);
                              setSelectedEl(item.id);
                              setPair(null);
                            } else if (connectFrom !== item.id) {
                              setPair({ from: connectFrom, to: item.id });
                              setConnectFrom("");
                              setSelectedEl(item.id);
                            }
                            return;
                          }
                          setSelectedEl(item.id);
                          setPair(null);
                        }}
                        onLostPointerCapture={() => {
                          drag.current = null;
                        }}
                        onPointerDown={(event) => {
                          if (tool !== "select") return;
                          drag.current = { id: item.id, sx: event.clientX, sy: event.clientY, ox: point.x, oy: point.y };
                          try {
                            event.currentTarget.setPointerCapture(event.pointerId);
                          } catch {
                            // jsdom throws NotFoundError unless the id is the mouse pointer. Window pointerup ends the drag.
                          }
                          setSelectedEl(item.id);
                        }}
                      >
                        <span>{item.type}</span>
                        <span>{item.name}</span>
                        <span className="cai-muted">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="vp-side">
                <div className="vp-panel">
                  <div className="cai-muted">Selection</div>
                  {selectedEl && names.has(selectedEl) ? (
                    <>
                      <label className="vp-label">
                        Element name
                        <input
                          className="cai-input"
                          aria-label="Element name"
                          value={names.get(selectedEl) ?? ""}
                          onChange={(event) => renameElement(selectedEl, event.target.value, initial, edit, updateDiagram)}
                        />
                      </label>
                      <p className="cai-muted">{selectedEl}</p>
                      <button
                        type="button"
                        className="cai-button"
                        onClick={() => {
                          const name = names.get(selectedEl) ?? selectedEl;
                          updateDiagram((current) => {
                            if (current.added.some((node) => node.id === selectedEl && !node.applied)) {
                              return {
                                ...current,
                                added: current.added.filter((node) => node.id !== selectedEl),
                                addedEdges: current.addedEdges.filter((edge) => edge.from !== selectedEl && edge.to !== selectedEl),
                              };
                            }
                            return { ...current, retired: [...current.retired, { id: selectedEl, name, applied: false }] };
                          });
                          setSelectedEl("");
                        }}
                      >
                        Retire element
                      </button>
                    </>
                  ) : (
                    <p className="cai-muted">Select an element to rename or retire it.</p>
                  )}
                </div>
                <div className="vp-panel">
                  <div className="cai-muted">Diff to apply ({pendingLines(edit, (id) => names.get(id) ?? id).length})</div>
                  {pendingLines(edit, (id) => names.get(id) ?? id).map((line) => (
                    <div key={line}>{line}</div>
                  ))}
                  <button
                    type="button"
                    className="cai-button-primary"
                    onClick={() => {
                      const lines = pendingLines(edit, (id) => names.get(id) ?? id);
                      if (lines.length === 0) {
                        setMessage("No staged edits.");
                        return;
                      }
                      setPending({ kind: "apply", diff: lines.join("\n"), confirmLabel: "Confirm write" });
                    }}
                  >
                    Apply to model
                  </button>
                </div>
                <div className="vp-panel">
                  <div className="cai-muted">Legend</div>
                  <ul className="cai-list">
                    {legendDomains(initial, items).map((domain) => (
                      <li key={domain.id} style={{ color: domainTint(initial.domains.findIndex((item) => item.id === domain.id)) }}>{domain.title}</li>
                    ))}
                    <li className="vp-target">Target</li>
                  </ul>
                </div>
              </div>
            </div>
          </section>
        ) : null}
      </article>
    </Page>
  );
}

function Heatmap({ rows, domains }: { rows: ReturnType<typeof scopeRows>; domains: ViewpointBundle["domains"] }): ReactElement {
  const groups: { label: string; cells: typeof rows }[] = [];
  for (const row of rows) {
    let group = groups.find((item) => item.label === row.group);
    if (!group) {
      group = { label: row.group, cells: [] };
      groups.push(group);
    }
    group.cells.push(row);
  }
  return (
    <section aria-label="Heatmap">
      {groups.map((group) => (
        <div key={group.label}>
          <div className="cai-muted">{group.label}</div>
          <div className="vp-chips">
            {group.cells.map((cell) => (
              <div
                key={cell.id}
                className={cell.target ? `cai-band-${cell.band} vp-target` : `cai-band-${cell.band}`}
                style={cell.target ? { outline: "1px dashed var(--vscode-foreground)" } : undefined}
              >
                <div>{cell.name}</div>
                <div>{cell.value}</div>
                <div className="cai-muted">{domainTitle(domains, cell.domain)}</div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

function List({ rows }: { rows: ReturnType<typeof scopeRows> }): ReactElement {
  const ordered = [...rows].sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
  return (
    <section aria-label="List">
      {ordered.map((row) => (
        <div key={row.id} className={row.target ? "cai-row vp-target" : "cai-row"}>
          <span>{row.id}</span>
          <span>{row.name}</span>
          <span>{row.type}</span>
          <span>{row.links}</span>
          <span className={`cai-band-${row.band}`}>{row.value}</span>
        </div>
      ))}
    </section>
  );
}

function Tree({ vp, bundle }: { vp: Viewpoint; bundle: ViewpointBundle }): ReactElement {
  return (
    <section aria-label="Tree">
      {treeRows(vp, bundle).map((row) => (
        <div key={row.id} className={row.context ? "cai-row vp-tree-context" : "cai-row"} style={{ paddingLeft: 12 + row.level * 20 }}>
          <span>{row.id}</span>
          <span>{row.name}</span>
          <span>{row.type}</span>
        </div>
      ))}
    </section>
  );
}

function Matrix({ vp, bundle }: { vp: Viewpoint; bundle: ViewpointBundle }): ReactElement {
  const model = matrixModel(vp, bundle);
  return (
    <section aria-label="Matrix">
      <table>
        <thead>
          <tr>
            <th>Node</th>
            {model.columns.map((column) => (
              <th key={column.id}>{column.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {model.rows.map((row) => (
            <tr key={row.id}>
              <td>{row.name}</td>
              {row.cells.map((cell, index) => (
                <td key={`${row.id}-${model.columns[index]?.id ?? index}`} className={cell.target ? "vp-target" : undefined}>
                  {cell.text}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Graph({ vp, bundle }: { vp: Viewpoint; bundle: ViewpointBundle }): ReactElement {
  const model = graphModel(vp, bundle);
  return (
    <section aria-label="Graph">
      <p className="cai-muted">Read-only neighborhood.</p>
      <div className="vp-canvas" style={{ width: 640, height: 320 }}>
        <svg width={640} height={320} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
          {model.lines.map((line) => (
            <line
              key={line.key}
              x1={line.x1 + BOX_W / 2}
              y1={line.y1 + BOX_H / 2}
              x2={line.x2 + BOX_W / 2}
              y2={line.y2 + BOX_H / 2}
              stroke="var(--vscode-foreground)"
              strokeDasharray={line.target ? "4 3" : undefined}
            />
          ))}
        </svg>
        {model.nodes.map((node) => (
          <div
            key={node.id}
            className={node.target ? "vp-element vp-target" : "vp-element"}
            style={{ left: node.x, top: node.y, ...(node.target ? { outline: "1px dashed var(--vscode-foreground)" } : {}) }}
          >
            {node.name}
          </div>
        ))}
      </div>
    </section>
  );
}

function Segment<T extends string>({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onPick: (value: T) => void;
}): ReactElement {
  return (
    <Segmented
      label={label}
      value={value}
      prefixNames
      options={options.map((option) => ({ id: option, label: option }))}
      onChange={(id) => {
        const match = options.find((option) => option === id);
        if (match) onPick(match);
      }}
    />
  );
}

function PairBar({
  bundle,
  items,
  pair,
  onPick,
  onPropose,
  onCancel,
}: {
  bundle: ViewpointBundle;
  items: DiagramItem[];
  pair: { from: string; to: string };
  onPick: (entry: { relation: string; term: string }) => void;
  onPropose: (fromType: string, toType: string) => void;
  onCancel: () => void;
}): ReactElement {
  const from = items.find((item) => item.id === pair.from);
  const to = items.find((item) => item.id === pair.to);
  const offers = from && to ? allowedRelations(bundle.catalog, from.type, to.type) : [];
  return (
    <div className="vp-panel">
      {offers.length > 0 ? <span>Allowed by the catalog.</span> : null}
      {offers.map((entry) => (
        <button key={entry.relation} type="button" className="cai-button" onClick={() => onPick(entry)}>
          {entry.relation} ({entry.term})
        </button>
      ))}
      {offers.length === 0 && from && to ? (
        <>
          <span>
            No relation in the catalog connects {from.name} to {to.name}.
          </span>
          <button type="button" className="cai-button" onClick={() => onPropose(from.type, to.type)}>
            Propose model change
          </button>
        </>
      ) : null}
      <button type="button" className="cai-button" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}

function diagramItems(
  vp: Viewpoint,
  bundle: ViewpointBundle,
  edit: DiagramEdit,
  rows: ReturnType<typeof scopeRows>,
): DiagramItem[] {
  const retired = new Set(edit.retired.map((item) => item.id));
  const rename = new Map(edit.renames.map((item) => [item.id, item.to]));
  const items: DiagramItem[] = [];
  for (const row of rows) {
    if (retired.has(row.id)) continue;
    items.push({
      id: row.id,
      name: rename.get(row.id) ?? row.name,
      type: row.type,
      domain: row.domain,
      state: row.target ? "target" : "baseline",
      pending: false,
    });
  }
  for (const node of edit.added) {
    if (retired.has(node.id)) continue;
    items.push({ id: node.id, name: node.name, type: node.type, domain: node.domain, state: node.state, pending: !node.applied });
  }
  return items;
}

function diagramEdges(
  vp: Viewpoint,
  bundle: ViewpointBundle,
  edit: DiagramEdit,
  placed: Map<string, { x: number; y: number }>,
): { key: string; x1: number; y1: number; x2: number; y2: number; label: string; dashed: boolean }[] {
  const byId = new Map(bundle.nodes.map((node) => [node.id, node]));
  const out: { key: string; x1: number; y1: number; x2: number; y2: number; label: string; dashed: boolean }[] = [];
  const push = (key: string, from: string, to: string, label: string, dashed: boolean) => {
    const a = placed.get(from);
    const b = placed.get(to);
    if (!a || !b) return;
    out.push({
      key,
      x1: a.x + BOX_W / 2,
      y1: a.y + BOX_H / 2,
      x2: b.x + BOX_W / 2,
      y2: b.y + BOX_H / 2,
      label,
      dashed,
    });
  };
  for (const edge of bundle.edges) {
    if (!vp.relations.includes(edge.relation)) continue;
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) continue;
    if (vp.state !== "both" && edge.state !== vp.state) continue;
    push(`${edge.from}:${edge.relation}:${edge.to}`, edge.from, edge.to, edge.relation, edge.state === "target");
  }
  for (const edge of edit.addedEdges) {
    push(`new:${edge.from}:${edge.relation}:${edge.to}`, edge.from, edge.to, edge.relation, !edge.applied);
  }
  return out;
}

function renameElement(
  id: string,
  value: string,
  bundle: ViewpointBundle,
  edit: DiagramEdit,
  update: (fn: (current: DiagramEdit) => DiagramEdit) => void,
): void {
  update((current) => {
    if (current.added.some((node) => node.id === id)) {
      return { ...current, added: current.added.map((node) => (node.id === id ? { ...node, name: value } : node)) };
    }
    const original = bundle.nodes.find((node) => node.id === id)?.name ?? edit.renames.find((item) => item.id === id)?.from ?? value;
    const renames = current.renames.filter((item) => item.id !== id);
    if (value !== original) renames.push({ id, from: original, to: value, applied: false });
    return { ...current, renames };
  });
}

function legendDomains(bundle: ViewpointBundle, items: DiagramItem[]): ViewpointBundle["domains"] {
  return bundle.domains.filter((domain) => items.some((item) => item.domain === domain.id));
}

function paletteTypes(bundle: ViewpointBundle, domainIds: string[]): string[] {
  const seen = new Set<string>();
  const types: string[] = [];
  for (const domain of bundle.domains) {
    if (!domainIds.includes(domain.id)) continue;
    for (const type of domain.types) {
      if (seen.has(type)) continue;
      seen.add(type);
      types.push(type);
    }
  }
  return types;
}

function typesIn(bundle: ViewpointBundle, domainIds: string[]): string[] {
  return paletteTypes(bundle, domainIds);
}

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}
