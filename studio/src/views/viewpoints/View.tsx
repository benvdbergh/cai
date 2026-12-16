import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import { browserCall, errorText, type CaidCall } from "../../caid/browser.ts";
import type { LayoutService } from "../../graph/index.ts";
import type { ConnectionMode } from "../../ui/useCaidLoad.ts";
import { DiffBlock, domainTint, Field, Notice, Page, Pill, SampleNotice, Segmented, Toolbar } from "../../ui/kit/index.tsx";
import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import { callOperation } from "../../caid/operations.ts";
import { loadViewpointBundle, toCaid } from "./api.ts";
import { diagramCards, graphCards, treeCards } from "./layouts/cards.ts";
import { DiagramCanvas, ElementPanel, GraphLayout, TreeLayout } from "./layouts/FlowLayouts.tsx";
import {
  allowedRelations,
  domainTitle,
  emptyDiagram,
  matrixModel,
  missingPositionIds,
  pendingLines,
  pipelinePreview,
  relationChoices,
  scopeRows,
  slug,
  toYaml,
  tuplesFrom,
  unifiedDiff,
  uniqueId,
  validPositions,
  validate,
  type DiagramItem,
} from "./model.ts";
import {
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
  /** How the tree, graph and diagram are laid out. Defaults to the shared ELK.js service; tests pass their own. */
  layoutService?: LayoutService;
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

export function View({ load: given, call, connection = "probe", initialId, initialCreate, layoutService }: ViewProps = {}): ReactElement {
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
  return (
    <Ready
      initial={phase.bundle}
      run={call ?? browserCall}
      initialId={initialId}
      initialCreate={initialCreate || initialId === CREATE_VIEWPOINT_FILTER}
      layoutService={layoutService}
    />
  );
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

function Ready({
  initial,
  run,
  initialId,
  initialCreate,
  layoutService,
}: {
  initial: ViewpointBundle;
  run: CaidCall;
  initialId?: string;
  initialCreate?: boolean;
  layoutService?: LayoutService;
}): ReactElement {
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
  // Auto layout draws the diagram afresh, so ELK.js lays it out again and the view fits it.
  const [layoutRun, setLayoutRun] = useState(0);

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

  const diagram = diagramCards(vp, initial, edit, rows);
  const items = diagram.items;
  const names = new Map(items.map((item) => [item.id, item.name]));

  function pickElement(id: string | null): void {
    if (id === null) {
      setSelectedEl("");
      setConnectFrom("");
      return;
    }
    if (tool === "connect") {
      if (!connectFrom) {
        setConnectFrom(id);
        setSelectedEl(id);
        setPair(null);
      } else if (connectFrom !== id) {
        setPair({ from: connectFrom, to: id });
        setConnectFrom("");
        setSelectedEl(id);
      }
      return;
    }
    setSelectedEl(id);
    setPair(null);
  }

  /** A drag or an arrow key moved an element: only moved positions go to the file (AC-037.19). */
  function moveElement(id: string, point: { x: number; y: number }): void {
    const moved = { x: Math.max(0, Math.round(point.x)), y: Math.max(0, Math.round(point.y)) };
    updateDiagram((current) => {
      const base = current.mode === "manual" ? current.positions : { ...savedPoints };
      return { ...current, mode: "manual", positions: { ...base, [id]: moved } };
    });
  }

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
        {rows.length > 0 && vp.layout === "tree" ? <TreeLayout cards={treeCards(vp, initial)} live={live} call={run} layoutService={layoutService} /> : null}
        {rows.length > 0 && vp.layout === "matrix" ? <Matrix vp={vp} bundle={initial} /> : null}
        {rows.length > 0 && vp.layout === "graph" ? <GraphLayout cards={graphCards(vp, initial)} live={live} call={run} layoutService={layoutService} /> : null}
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
                  setLayoutRun((run) => run + 1);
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
                : "Drag an element, or select it and press an arrow key, to move it. Drag from the handle on a card's right edge to another card to connect them. Save diagram stores the moved positions."}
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
                <DiagramCanvas
                  key={layoutRun}
                  cards={diagram}
                  positions={livePoints}
                  movable={tool === "select"}
                  selectedId={selectedEl && names.has(selectedEl) ? selectedEl : null}
                  onSelect={pickElement}
                  onMove={moveElement}
                  onConnect={(from, to) => {
                    setPair({ from, to });
                    setConnectFrom("");
                    setSelectedEl(to);
                  }}
                  layoutService={layoutService}
                />
              </div>
              <div className="vp-side">
                {selectedEl && names.has(selectedEl) ? (
                  <ElementPanel
                    key={selectedEl}
                    nodeId={selectedEl}
                    cards={diagram}
                    live={live}
                    call={run}
                    staged={edit.added.some((node) => node.id === selectedEl)}
                    onSelect={(id) => setSelectedEl(id ?? "")}
                  />
                ) : null}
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
                      {edit.retired.some((item) => item.id === selectedEl) ? (
                        <p className="cai-muted">Retire is staged. Apply to model retires this element.</p>
                      ) : (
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
                      )}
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
