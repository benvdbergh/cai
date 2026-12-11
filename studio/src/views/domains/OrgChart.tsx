// Browsable Organization org-chart canvas and unit detail pane (FEAT-036).
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
  type WheelEvent,
} from "react";
import { Id, Pill, SectionLabel } from "../../ui/kit/index.tsx";
import { openVaultNote } from "./caid.ts";
import {
  assignments,
  childrenOf,
  isRetiredStatus,
  type DomainBundle,
  type EntityNode,
  type NodeState,
} from "./model.ts";
import {
  clampScale,
  fitTransform,
  layoutOrgChart,
  type CanvasTransform,
} from "./org-layout.ts";
import "./org-chart.css";

const ZOOM_STEP = 1.2;
const PAN_STEP = 64;

const TYPE_ACCENT_VARS = [
  "var(--vscode-charts-purple, var(--cai-highlight, var(--vscode-focusBorder)))",
  "var(--vscode-charts-blue, var(--cai-highlight, var(--vscode-focusBorder)))",
  "var(--vscode-charts-green, var(--cai-highlight, var(--vscode-focusBorder)))",
  "var(--vscode-charts-orange, var(--cai-highlight, var(--vscode-focusBorder)))",
] as const;

function targetStyle(state: NodeState): CSSProperties | undefined {
  if (state !== "target") return undefined;
  return { outline: "1px dashed var(--vscode-descriptionForeground)" };
}

function StateMarks({ node }: { node: EntityNode }): ReactElement {
  return (
    <>
      {node.retired || isRetiredStatus(node.status) ? (
        <Pill tone="neutral">{node.status && isRetiredStatus(node.status) ? node.status : "retired"}</Pill>
      ) : null}
      {node.state === "target" ? <Pill tone="target">target</Pill> : null}
    </>
  );
}

export interface OrgChartProps {
  nodes: readonly EntityNode[];
  links: DomainBundle["links"];
  domainId: string;
  hierarchyRelation: string;
  selected: string;
  folded: ReadonlySet<string>;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
}

export function OrgChart({
  nodes,
  links,
  domainId,
  hierarchyRelation,
  selected,
  folded,
  onSelect,
  onToggle,
}: OrgChartProps): ReactElement {
  const layout = useMemo(() => layoutOrgChart(nodes, folded), [nodes, folded]);
  const stageRef = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState<CanvasTransform>({ x: 0, y: 0, scale: 1 });
  const [dragging, setDragging] = useState(false);
  const [panelReport, setPanelReport] = useState("");
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null);
  const hasAutoFitted = useRef(false);

  const typeOrder = useMemo(() => {
    const order = new Map<string, number>();
    for (const node of nodes) {
      if (!order.has(node.type)) order.set(node.type, order.size);
    }
    return order;
  }, [nodes]);

  const fit = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) {
      setTransform({ x: 0, y: 0, scale: 1 });
      return;
    }
    const rect = stage.getBoundingClientRect();
    setTransform(fitTransform(layout.width, layout.height, rect.width, rect.height));
  }, [layout.height, layout.width]);

  useEffect(() => {
    if (hasAutoFitted.current) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      hasAutoFitted.current = true;
      setTransform(fitTransform(layout.width, layout.height, rect.width, rect.height));
    }
  }, [layout.height, layout.width]);

  useEffect(() => {
    setPanelReport("");
  }, [selected]);

  function zoomBy(factor: number, anchor?: { x: number; y: number }): void {
    setTransform((current) => {
      const nextScale = clampScale(current.scale * factor);
      if (nextScale === current.scale) return current;
      const stage = stageRef.current;
      const rect = stage?.getBoundingClientRect();
      const ax = anchor ? anchor.x : (rect?.width ?? 0) / 2;
      const ay = anchor ? anchor.y : (rect?.height ?? 0) / 2;
      const ratio = nextScale / current.scale;
      return {
        scale: nextScale,
        x: Math.round(ax - (ax - current.x) * ratio),
        y: Math.round(ay - (ay - current.y) * ratio),
      };
    });
  }

  function resetZoom(): void {
    const stage = stageRef.current;
    const rect = stage?.getBoundingClientRect();
    if (!rect || rect.width <= 0) {
      setTransform({ x: 0, y: 0, scale: 1 });
      return;
    }
    setTransform({
      x: Math.round((rect.width - layout.width) / 2),
      y: 24,
      scale: 1,
    });
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>): void {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement | null)?.closest("button")) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: transform.x,
      originY: transform.y,
    };
    setDragging(true);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setTransform((current) => ({
      ...current,
      x: drag.originX + (event.clientX - drag.startX),
      y: drag.originY + (event.clientY - drag.startY),
    }));
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function onWheel(event: WheelEvent<HTMLDivElement>): void {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const anchor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
    zoomBy(factor, anchor);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if ((event.target as HTMLElement | null)?.closest("button")) return;
    const actions: Record<string, () => void> = {
      ArrowLeft: () => setTransform((c) => ({ ...c, x: c.x + PAN_STEP })),
      ArrowRight: () => setTransform((c) => ({ ...c, x: c.x - PAN_STEP })),
      ArrowUp: () => setTransform((c) => ({ ...c, y: c.y + PAN_STEP })),
      ArrowDown: () => setTransform((c) => ({ ...c, y: c.y - PAN_STEP })),
      "+": () => zoomBy(ZOOM_STEP),
      "=": () => zoomBy(ZOOM_STEP),
      "-": () => zoomBy(1 / ZOOM_STEP),
      f: () => fit(),
      F: () => fit(),
      "0": () => resetZoom(),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  }

  async function copyId(id: string): Promise<void> {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(id);
        setPanelReport(`Copied ${id}.`);
        return;
      }
    } catch {
      // Fall through to inline report.
    }
    setPanelReport(`The clipboard is not available here. The ID is ${id}.`);
  }

  const current = nodes.find((node) => node.id === selected);
  const parent = current && current.parentId !== "" ? nodes.find((node) => node.id === current.parentId) : undefined;
  const directReports = current ? childrenOf(nodes, current.id) : [];
  const currentOpen = current ? !folded.has(current.id) : true;
  const owns = current ? assignments(links, current.id, domainId) : [];

  return (
    <div className="org-body">
      <section
        ref={stageRef}
        className="org-stage"
        aria-label="Org chart"
        data-kind="org-chart"
        data-dragging={dragging ? "true" : "false"}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        onKeyDown={onKeyDown}
      >
        <div
          className="org-canvas"
          style={{
            width: `${layout.width}px`,
            height: `${layout.height}px`,
            transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
          }}
        >
          <svg
            className="org-svg"
            width={layout.width}
            height={layout.height}
            aria-hidden="true"
          >
            {layout.connectors.map((connector) => (
              <path
                key={connector.id}
                d={connector.d}
                className={connector.target ? "org-connector org-connector--target" : "org-connector"}
              />
            ))}
          </svg>

          {layout.boxes.map((box) => {
            const { node } = box;
            const accentIndex = (typeOrder.get(node.type) ?? 0) % TYPE_ACCENT_VARS.length;
            const accent = TYPE_ACCENT_VARS[accentIndex];
            const isSelected = selected === node.id;
            const subCount =
              box.childCount > 0 ? ` · ${box.childCount} ${box.folded ? "hidden" : "below"}` : "";
            const cardStyle: CSSProperties = {
              ...(targetStyle(node.state) ?? {}),
              ["--org-accent" as string]: accent,
            };

            return (
              <div
                key={node.id}
                className="org-node-wrap"
                style={{
                  left: `${box.x}px`,
                  top: `${box.y}px`,
                  width: `${box.width}px`,
                  height: `${box.height}px`,
                }}
              >
                <button
                  type="button"
                  className="org-card"
                  data-state={node.state}
                  style={cardStyle}
                  aria-pressed={isSelected}
                  title={`${node.title} (${node.id})`}
                  onClick={() => onSelect(node.id)}
                >
                  <span className="org-card-type">{node.label}</span>
                  <span className="org-card-title">{node.title}</span>
                  <span className="org-card-sub">
                    <Id>{node.id}</Id>
                    {subCount !== "" ? <span>{subCount}</span> : null}
                    <StateMarks node={node} />
                  </span>
                </button>
                {box.childCount > 0 ? (
                  <button
                    type="button"
                    className="org-card-toggle"
                    aria-label={box.folded ? `Expand ${node.title}` : `Collapse ${node.title}`}
                    title={box.folded ? `Expand ${node.title}` : `Collapse ${node.title}`}
                    onClick={() => onToggle(node.id)}
                  >
                    <span aria-hidden="true">{box.folded ? `+${box.childCount}` : "−"}</span>
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="org-camera" role="toolbar" aria-label="Chart navigation">
          <button
            type="button"
            className="org-camera-button"
            aria-label="Zoom out"
            title="Zoom out (−)"
            onClick={() => zoomBy(1 / ZOOM_STEP)}
          >
            <span aria-hidden="true">−</span>
          </button>
          <span className="org-camera-zoom" aria-label="Zoom level">
            {Math.round(transform.scale * 100)}%
          </span>
          <button
            type="button"
            className="org-camera-button"
            aria-label="Zoom in"
            title="Zoom in (+)"
            onClick={() => zoomBy(ZOOM_STEP)}
          >
            <span aria-hidden="true">+</span>
          </button>
          <button type="button" className="org-camera-button" title="Fit chart (F)" onClick={fit}>
            Fit
          </button>
          <button type="button" className="org-camera-button" title="Reset zoom (0)" onClick={resetZoom}>
            100%
          </button>
        </div>

        <div className="org-footer">
          <p className="org-counts">
            {layout.boxes.length} of {nodes.length} units
            {hierarchyRelation !== "" ? ` · ${hierarchyRelation}` : ""}
            {current ? (
              <>
                {" · Selected "}
                <Id>{current.id}</Id> {current.title}
              </>
            ) : null}
          </p>
        </div>
      </section>

      <aside className="org-panel" aria-label="Unit details">
        {current ? (
          <>
            <div className="org-panel-head">
              <Id>{current.id}</Id>
              <h3 className="org-panel-title" data-state={current.state} style={targetStyle(current.state)}>
                {current.title}
              </h3>
              <div className="org-panel-meta">
                <span>{current.label}</span>
                <span aria-hidden="true">·</span>
                <span>{parent ? `reports to ${parent.title}` : "top of chart"}</span>
                {directReports.length > 0 ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{directReports.length} below</span>
                  </>
                ) : null}
              </div>
            </div>

            <div className="org-panel-actions" role="toolbar" aria-label="Unit actions">
              {directReports.length > 0 ? (
                <button type="button" className="cai-button" onClick={() => onToggle(current.id)}>
                  {currentOpen ? "Collapse" : "Expand"}
                </button>
              ) : null}
              <button
                type="button"
                className="cai-button"
                disabled={!current.notePath}
                title={current.notePath || "No note linked to this unit."}
                onClick={() => {
                  if (current.notePath && !openVaultNote(current.notePath)) {
                    setPanelReport("The note opens only in VS Code.");
                  }
                }}
              >
                Open note
              </button>
              <button type="button" className="cai-button" onClick={() => void copyId(current.id)}>
                Copy ID
              </button>
            </div>

            <p className="org-panel-report" aria-live="polite">
              {panelReport}
            </p>

            <div className="org-panel-section">
              <SectionLabel as="h3">Owns (from other domains)</SectionLabel>
              {owns.length === 0 ? (
                <p className="cai-muted">Nothing is assigned to this element.</p>
              ) : (
                <ul className="cai-list">
                  {owns.map((link) => (
                    <li key={`${link.fromId}-${link.relation}`} className="org-panel-owns-row">
                      <span className="org-panel-owns-id">
                        <Id>{link.fromId}</Id>
                      </span>
                      <span>{link.fromTitle}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        ) : (
          <p className="cai-muted">Select a unit on the chart to inspect its details.</p>
        )}
      </aside>
    </div>
  );
}
