// The hierarchy view of a domain (FEAT-066) on the shared 2D canvas (FEAT-062) with the shared
// detail panel (FEAT-063). An org chart is the hierarchy view of a domain of units.
import { useMemo, useState, type ReactElement } from "react";
import {
  GraphCanvas,
  layoutService as sharedLayoutService,
  NodeDetailPanel,
  toNodeView,
  type EdgeView,
  type Emphasis,
  type LayoutService,
  type ModelLabels,
  type NodeView,
} from "../../graph/index.ts";
import { SectionLabel } from "../../ui/kit/index.tsx";
import type { CaidCall } from "./caid.ts";
import { hierarchyLayout, hierarchyLayoutKind } from "./hierarchy-layout.ts";
import { assignments, hierarchyEdges, visibleNodes, type DomainInfo, type DomainLink, type EntityNode } from "./model.ts";
import "./hierarchy.css";

export const ASSIGNED_HEADING = "Assigned from other domains";
export const NOTHING_ASSIGNED = "Nothing is assigned to this element.";
export const EXPAND_ALL = "Expand all";

export interface HierarchyViewProps {
  domain: DomainInfo;
  nodes: readonly EntityNode[];
  links: readonly DomainLink[];
  labels: ModelLabels;
  selected: string;
  folded: ReadonlySet<string>;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  onExpandAll: () => void;
  /** How the detail panel calls caid. */
  call?: CaidCall;
  layoutService?: LayoutService;
}

function toView(node: EntityNode, labels: ModelLabels): NodeView {
  return toNodeView(
    { id: node.id, title: node.title, type: node.type, domain: node.domain, state: node.state, status: node.retired ? "deprecated" : node.status },
    labels,
  );
}

export function HierarchyView(props: HierarchyViewProps): ReactElement {
  const { domain, nodes, labels, selected, folded, onSelect, onToggle } = props;
  const [highlight, setHighlight] = useState<Emphasis | null>(null);
  const base = props.layoutService ?? sharedLayoutService;
  const service = useMemo(() => hierarchyLayout(base), [base]);

  const shown = useMemo(() => visibleNodes(nodes, folded), [nodes, folded]);
  const links = useMemo(() => hierarchyEdges(shown), [shown]);
  // The canvas lays out again when its input changes, so only a change that it draws counts.
  const drawnKey = JSON.stringify([shown.map((node) => [node.id, node.title, node.type, node.state, node.status, node.retired]), links, domain.hierarchy]);
  const drawing = useMemo(() => {
    const views = shown.map((node) => toView(node, labels));
    const stateOf = new Map(shown.map((node) => [node.id, node.state]));
    const term = labels.terms.get(domain.hierarchy) ?? null;
    // Edges run parent to child, so the tree grows down from the top.
    const edges: EdgeView[] = links.map((link) => ({
      id: `${link.parent}>${link.child}`,
      relation: domain.hierarchy,
      term,
      from: link.parent,
      to: link.child,
      layer: "core",
      state: stateOf.get(link.child) === "target" ? "target" : "baseline",
      status: null,
      confidence: null,
    }));
    return { views, edges, kind: hierarchyLayoutKind(links) };
  }, [drawnKey, labels]);

  const current = nodes.find((node) => node.id === selected);
  const childCount = current ? hierarchyEdges(nodes).filter((edge) => edge.parent === current.id).length : 0;
  const assigned = current ? assignments(props.links, current.id, domain.id) : [];
  const drawn = new Set(shown.map((node) => node.id));

  return (
    <div className="hierarchy-body">
      <section className="hierarchy-stage" aria-label="Hierarchy view" data-kind="hierarchy">
        <div className="hierarchy-tools" role="toolbar" aria-label="Hierarchy actions">
          {current && childCount > 0 ? (
            <button type="button" className="cai-button" onClick={() => onToggle(current.id)}>
              {folded.has(current.id) ? `Expand ${current.title}` : `Collapse ${current.title}`}
            </button>
          ) : null}
          {folded.size > 0 ? (
            <button type="button" className="cai-button" onClick={props.onExpandAll}>
              {EXPAND_ALL}
            </button>
          ) : null}
          <span className="cai-muted hierarchy-counts">
            {shown.length} of {nodes.length} elements · {domain.hierarchy}
          </span>
        </div>
        <div className="hierarchy-canvas">
          <GraphCanvas
            nodes={drawing.views}
            edges={drawing.edges}
            label={`${domain.title} hierarchy`}
            layout={drawing.kind}
            direction="DOWN"
            size="full"
            edgeLabels={false}
            selectedId={selected === "" ? null : selected}
            onSelect={(id) => onSelect(id ?? "")}
            highlight={highlight}
            layoutService={service}
          />
        </div>
      </section>
      {current ? (
        <div className="hierarchy-side">
          <NodeDetailPanel
            nodeId={current.id}
            call={props.call}
            include={{ include_target: true }}
            onClose={() => onSelect("")}
            onNavigate={(id) => {
              if (drawn.has(id)) onSelect(id);
            }}
            onEdgeHover={(edge) =>
              setHighlight(edge && drawn.has(edge.other.id) ? { nodes: new Set([current.id, edge.other.id]), edges: new Set() } : null)
            }
          />
          <section className="hierarchy-assigned" aria-label={ASSIGNED_HEADING}>
            <SectionLabel as="h3">{ASSIGNED_HEADING}</SectionLabel>
            {assigned.length === 0 ? (
              <p className="cai-muted">{NOTHING_ASSIGNED}</p>
            ) : (
              <ul className="cai-list">
                {assigned.map((item) => (
                  <li key={item.id} className="hierarchy-assigned-row">
                    <span>{item.title}</span>
                    <span className="cai-muted">{labels.domainTitles.get(item.domain) ?? item.domain}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
