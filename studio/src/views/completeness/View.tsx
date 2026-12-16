import { createContext, useCallback, useContext, useState, type ReactElement } from "react";
import { openStudioView, openVaultNote, type CaidCall } from "../../caid/browser.ts";
import { NodeDetailPanel } from "../../graph/index.ts";
import { useCaidLoad, type ConnectionMode } from "../../ui/useCaidLoad.ts";
import { Card, DiffBlock, Notice, Page, SampleNotice, Segmented, Toolbar } from "../../ui/kit/index.tsx";
import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import { SAMPLES } from "../../samples.ts";
import { FIXTURE } from "./fixture.ts";
import "./completeness.css";
import {
  bandFromPercent,
  bandFromRatio,
  headlines,
  type Band,
  type CompletenessReport,
  type DomainRow,
  type Expectation,
  type GapItem,
  type JumpTarget,
  type MatrixCell,
  type SliceQuestion,
  type SliceStep,
  type TypeRow,
} from "./types.ts";

export type { JumpTarget };

export type ViewProps = {
  domainId?: string;
  report?: CompletenessReport;
  status?: "ready" | "loading" | "error";
  onRetry?: () => void;
  onJump?: (target: JumpTarget) => void;
  /** A caller for tests. The extension host forwards the call when this is omitted. */
  call?: CaidCall;
  /** How the Gap lens reaches caid: `offline` keeps the fixture; the default probes caid. */
  connection?: ConnectionMode;
};

type GapData = Pick<CompletenessReport, "toBuild" | "retire" | "unchanged" | "unchangedCount">;

/** Map the `gap` named query rows (FEAT-011; 03 · Baseline and target) to the Gap lens. */
export function gapFromRows(value: unknown): GapData {
  const rows = Array.isArray((value as { rows?: unknown })?.rows) ? ((value as { rows: unknown[] }).rows) : [];
  const data: GapData = { toBuild: [], retire: [], unchanged: [], unchangedCount: 0 };
  for (const raw of rows) {
    const row = raw as Record<string, unknown>;
    if (typeof row.id !== "string") continue;
    const item: GapItem = {
      id: row.id,
      title: typeof row.title === "string" ? row.title : row.id,
      type: typeof row.type === "string" ? row.type : "",
      domainId: typeof row.domain === "string" ? row.domain : "",
      state: row.gap === "to-build" ? "target" : "baseline",
      note: row.gap === "to-build" ? "Target element, not yet realized." : "No target-state edge carries it forward.",
    };
    if (row.gap === "to-build") data.toBuild.push(item);
    else if (row.gap === "retirement-candidate") data.retire.push(item);
    else if (row.gap === "unchanged") data.unchanged.push({ id: item.id, title: item.title });
  }
  data.unchangedCount = data.unchanged.length;
  return data;
}

type Lens = "type" | "grouped" | "matrix" | "slice" | "gap";

const LENSES: readonly { id: Lens; label: string }[] = [
  { id: "type", label: "By type" },
  { id: "grouped", label: "Grouped" },
  { id: "matrix", label: "Matrix" },
  { id: "slice", label: "Slice" },
  { id: "gap", label: "Gap" },
];

function nodeHref(id: string): string {
  return `/?view=graph-explorer&node=${encodeURIComponent(id)}`;
}

function domainMap(domains: readonly DomainRow[]): Map<string, DomainRow> {
  return new Map(domains.map((domain) => [domain.id, domain]));
}

/** Opens a failing node in the shared detail panel before any jump to the explorer (FEAT-063). */
const OpenNode = createContext<((id: string) => void) | null>(null);

function JumpLink(props: {
  text: string;
  label: string;
  href: string;
  target: JumpTarget;
  onJump?: (target: JumpTarget) => void;
  /** Jump straight away, as Open in Graph explorer does, instead of opening the node's details. */
  direct?: boolean;
}): ReactElement {
  const openNode = useContext(OpenNode);
  return (
    <a
      className="cai-button"
      href={props.href}
      aria-label={props.label}
      onClick={(event) => {
        if (openNode && props.target.kind === "node" && !props.direct) {
          event.preventDefault();
          openNode(props.target.id);
          return;
        }
        if (props.onJump) {
          event.preventDefault();
          props.onJump(props.target);
          return;
        }
        // The preview follows the href. In VS Code the host opens the target instead.
        const sent = props.target.kind === "file" ? openVaultNote(props.target.id) : openStudioView("graph-explorer", props.target.id);
        if (sent) event.preventDefault();
      }}
    >
      {props.text}
    </a>
  );
}

function YamlLink(props: {
  file: string;
  onJump?: (target: JumpTarget) => void;
}): ReactElement {
  return (
    <JumpLink
      text="Open expectations.yaml"
      label="Open expectations.yaml"
      href={props.file}
      target={{ kind: "file", id: props.file, label: "expectations.yaml" }}
      onJump={props.onJump}
    />
  );
}

function BandLegend(): ReactElement {
  return (
    <ul className="completeness-legend cai-muted">
      <li><span className="completeness-swatch cai-band-ok" />ok: 70% or more</li>
      <li><span className="completeness-swatch cai-band-warn" />warn: 40% and below 70%</li>
      <li><span className="completeness-swatch cai-band-fail" />fail: below 40%</li>
      <li><span className="completeness-swatch completeness-empty" />empty: no nodes</li>
    </ul>
  );
}

function pickExpectation(
  report: CompletenessReport,
  id: string,
): { type: TypeRow; expectation: Expectation } | null {
  const rows = report.types.flatMap((type) =>
    type.expectations.map((expectation) => ({ type, expectation })),
  );
  const chosen =
    rows.find((row) => row.expectation.id === id) ??
    rows.find((row) => bandFromRatio(row.expectation.satisfied, row.expectation.total) === "fail") ??
    rows[0];
  return chosen ?? null;
}

export function View({
  domainId,
  report,
  status = "ready",
  onRetry,
  onJump,
  call,
  connection = "probe",
}: ViewProps = {}): ReactElement {
  if (status === "loading") {
    return <LoadingState label="Loading completeness" />;
  }
  if (status === "error") {
    return (
      <ErrorState
        title="caid is unreachable"
        detail="Completeness did not load."
        onRetry={onRetry}
      />
    );
  }
  const data = report ?? (SAMPLES ? FIXTURE : undefined);
  if (data === undefined) {
    return <EmptyState title="No completeness report yet" detail="caid has no completeness route yet, so this view has nothing live to show." />;
  }
  if (data.domains.length === 0 && data.types.length === 0) {
    return (
      <EmptyState
        title="No model yet"
        detail="This workspace has no domains and no types."
      />
    );
  }
  return <Screen report={data} domainId={domainId} onJump={onJump} isSample={report === undefined} call={call} connection={connection} />;
}

export default View;

function Screen(props: {
  report: CompletenessReport;
  domainId?: string;
  onJump?: (target: JumpTarget) => void;
  isSample: boolean;
  call?: CaidCall;
  connection: ConnectionMode;
}): ReactElement {
  const { report, onJump } = props;
  const counts = headlines(report);
  const domains = domainMap(report.domains);
  const initialDomain =
    props.domainId && domains.has(props.domainId) ? props.domainId : "all";
  const [lens, setLens] = useState<Lens>("type");
  const [domainFilter, setDomainFilter] = useState(initialDomain);
  const [expectationId, setExpectationId] = useState("");
  const [matrixKey, setMatrixKey] = useState("markets>systems");
  const [sliceMode, setSliceMode] = useState<"node" | "question">("node");
  const [nodeIndex, setNodeIndex] = useState(0);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [stubbed, setStubbed] = useState<string[]>([]);
  const [queued, setQueued] = useState<string[]>([]);
  const [proposed, setProposed] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const selected = pickExpectation(report, expectationId);

  function openInExplorer(id: string): void {
    if (onJump) onJump({ kind: "node", id, label: id });
    else if (!openStudioView("graph-explorer", id)) window.location.assign(nodeHref(id));
  }

  return (
    <OpenNode.Provider value={setDetailId}>
    <section className="completeness cai-shell" aria-label="Completeness">
      <Page
        title="Completeness"
        lede="Completeness measures the model against its expectations."
        actions={
          <Segmented
            label="Completeness lens"
            value={lens}
            options={LENSES.map((item) => ({ id: item.id, label: item.label }))}
            onChange={(id) => setLens(id as Lens)}
          />
        }
      >
      {props.isSample ? <SampleNotice>No route computes completeness.</SampleNotice> : null}
      <div className="completeness-kpis">
        <div className="completeness-kpi" role="group" aria-label="Expectations met">
          <Card>
            <div className="cai-muted">Expectations met</div>
            <strong>{counts.met} of {counts.scored}</strong>
            <div className="cai-muted">At 70% or more satisfied</div>
          </Card>
        </div>
        <div className="completeness-kpi" role="group" aria-label="Nodes failing an expectation">
          <Card>
            <div className="cai-muted">Nodes failing an expectation</div>
            <strong>{counts.failingNodes}</strong>
            <div className="cai-muted">Of {counts.nodeTotal} nodes in types that have an expectation</div>
          </Card>
        </div>
        <div className="completeness-kpi" role="group" aria-label="Expectations below target">
          <Card>
            <div className="cai-muted">Expectations below target</div>
            <strong>{counts.belowTarget}</strong>
            <div className="cai-muted">Warn or fail</div>
          </Card>
        </div>
        <div className="completeness-kpi" role="group" aria-label="Types with no expectation">
          <Card>
            <div className="cai-muted">Types with no expectation</div>
            <strong>{counts.typesWithout.length}</strong>
            <div className="cai-muted">{counts.typesWithout.join(", ") || "None"}</div>
          </Card>
        </div>
      </div>
      <div className="completeness-scope" aria-label="Scope">
        <span className="cai-muted">Scope</span>
        <span>Layer: core</span>
        <span>State: baseline</span>
        <span>Proposed edges: not counted</span>
        <YamlLink file={report.expectationsFile} onJump={onJump} />
        {domainFilter !== "all" ? <span>Domain: {domains.get(domainFilter)?.title}</span> : null}
      </div>
      {report.expectationsDeclared ? null : (
        <Notice tone="warn">No expectations are declared. The view shows model-agnostic facts.</Notice>
      )}
      {report.expectationsDeclared ? null : (
        <section aria-label="Model-agnostic facts">
          <ul className="cai-list">
            {report.agnostic.map((fact) => (
              <li key={fact.id} className="cai-row">
                <strong>{fact.label}</strong>
                <span className="cai-muted">{fact.detail}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {lens === "type" ? (
        <ByType
          report={report}
          domainFilter={domainFilter}
          onDomain={setDomainFilter}
          selectedId={selected?.expectation.id ?? ""}
          onSelect={setExpectationId}
          stubbed={stubbed}
          onStub={(id) => setStubbed((current) => current.concat(id))}
          onJump={onJump}
        />
      ) : null}
      {lens === "grouped" ? (
        <Grouped report={report} domainFilter={domainFilter} />
      ) : null}
      {lens === "matrix" ? (
        <MatrixLens
          report={report}
          selectedKey={matrixKey}
          onSelect={setMatrixKey}
          onJump={onJump}
        />
      ) : null}
      {lens === "slice" ? (
        <SliceLens
          report={report}
          mode={sliceMode}
          onMode={setSliceMode}
          nodeIndex={nodeIndex}
          onNode={setNodeIndex}
          questionIndex={questionIndex}
          onQuestion={setQuestionIndex}
          queued={queued}
          onQueue={(id) => setQueued((current) => (current.includes(id) ? current : current.concat(id)))}
        />
      ) : null}
      {lens === "gap" ? (
        <LiveGapLens report={report} call={props.call} connection={props.connection} proposed={proposed} onPropose={() => setProposed(true)} />
      ) : null}
      </Page>
      {detailId ? (
        <div className="completeness-panel">
          <NodeDetailPanel nodeId={detailId} call={props.call} onClose={() => setDetailId(null)} onOpenInExplorer={openInExplorer} />
        </div>
      ) : null}
    </section>
    </OpenNode.Provider>
  );
}

function ByType(props: {
  report: CompletenessReport;
  domainFilter: string;
  onDomain: (id: string) => void;
  selectedId: string;
  onSelect: (id: string) => void;
  stubbed: readonly string[];
  onStub: (id: string) => void;
  onJump?: (target: JumpTarget) => void;
}): ReactElement {
  const domains = props.report.domains.filter(
    (domain) => props.domainFilter === "all" || domain.id === props.domainFilter,
  );
  const selected = pickExpectation(props.report, props.selectedId);
  return (
    <div className="completeness-split">
      <div className="completeness-main">
        <div className="completeness-filters" aria-label="Domain">
          <span className="cai-muted">Domain</span>
          <button
            type="button"
            className="cai-button"
            aria-pressed={props.domainFilter === "all"}
            onClick={() => props.onDomain("all")}
          >
            All
          </button>
          {props.report.domains.map((domain) => (
            <button
              key={domain.id}
              type="button"
              className="cai-button"
              aria-pressed={props.domainFilter === domain.id}
              onClick={() => props.onDomain(domain.id)}
            >
              {domain.short}
            </button>
          ))}
        </div>
        <div className="completeness-panel">
          {domains.map((domain) => {
            const types = props.report.types.filter((type) => type.domainId === domain.id);
            if (types.length === 0) return null;
            const total = types.reduce((sum, type) => sum + type.nodeCount, 0);
            return (
              <section key={domain.id}>
                <div className="completeness-group">
                  <h3>{domain.title}</h3>
                  <span className="cai-muted">{domain.hierarchy}, {total} nodes</span>
                </div>
                {types.map((type) => (
                  <div key={type.type} className="completeness-type">
                    <div className="completeness-type-name">
                      <div>{type.type}</div>
                      <div className="cai-muted">{type.nodeCount} nodes</div>
                    </div>
                    <div className="completeness-cells">
                      {type.expectations.length === 0 ? (
                        <div className="completeness-score completeness-empty">
                          {type.type}: no expectation declared
                        </div>
                      ) : (
                        type.expectations.map((expectation) => (
                          <ExpectationCell
                            key={expectation.id}
                            typeName={type.type}
                            expectation={expectation}
                            selected={expectation.id === props.selectedId}
                            onSelect={props.onSelect}
                            onJump={props.onJump}
                          />
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </section>
            );
          })}
        </div>
        <BandLegend />
        <p className="cai-muted">Each cell shows satisfied over total. The thresholds match the Expectations check.</p>
      </div>
      {selected ? (
        <ExpectationDetail
          type={selected.type}
          expectation={selected.expectation}
          stubbed={props.stubbed.includes(selected.expectation.id)}
          onStub={() => props.onStub(selected.expectation.id)}
          onJump={props.onJump}
          file={props.report.expectationsFile}
        />
      ) : null}
    </div>
  );
}

function ExpectationCell(props: {
  typeName: string;
  expectation: Expectation;
  selected: boolean;
  onSelect: (id: string) => void;
  onJump?: (target: JumpTarget) => void;
}): ReactElement {
  const band = bandFromRatio(props.expectation.satisfied, props.expectation.total);
  const aria = band === "empty"
    ? `${props.typeName}, ${props.expectation.label}: empty`
    : `${props.typeName}, ${props.expectation.label}: ${props.expectation.satisfied} of ${props.expectation.total}, ${band}`;
  const first = props.expectation.failing[0];
  return (
    <div className="completeness-cell">
      <button
        type="button"
        className={band === "empty" ? "completeness-score completeness-empty" : `completeness-score cai-band-${band}`}
        data-band={band}
        aria-pressed={props.selected}
        aria-label={aria}
        onClick={() => props.onSelect(props.expectation.id)}
      >
        <span>{props.expectation.label}</span>
        {band === "empty" ? <span>Empty</span> : <span>{props.expectation.satisfied}/{props.expectation.total}</span>}
        <span>{band === "empty" ? "No nodes" : band}</span>
      </button>
      {band === "fail" && first ? (
        <JumpLink
          text="Open nodes"
          label={`Open failing nodes ${first.id}, ${props.expectation.label}`}
          href={nodeHref(first.id)}
          target={{ kind: "node", id: first.id, label: first.title }}
          onJump={props.onJump}
        />
      ) : null}
    </div>
  );
}

function ExpectationDetail(props: {
  type: TypeRow;
  expectation: Expectation;
  stubbed: boolean;
  onStub: () => void;
  onJump?: (target: JumpTarget) => void;
  file: string;
}): ReactElement {
  const band = bandFromRatio(props.expectation.satisfied, props.expectation.total);
  const missing = Math.max(0, props.expectation.total - props.expectation.satisfied);
  const first = props.expectation.failing[0];
  return (
    <aside className="completeness-detail">
      <div>
        <div className="cai-muted">{props.type.type}</div>
        <h2>{props.expectation.label}</h2>
      </div>
      <div>
        <span className={band === "empty" ? "completeness-empty" : `cai-band-${band}`}>{band === "empty" ? "empty" : band}</span>
        <span>
          {band === "empty"
            ? " No nodes of this type."
            : ` ${props.expectation.satisfied} of ${props.expectation.total} ${props.type.type} nodes satisfy it.`}
        </span>
      </div>
      <p>Expectation <span className="completeness-id">{props.type.type} -{props.expectation.path}-&gt; {props.expectation.to}, min {props.expectation.min}</span></p>
      <div>
        <div className="cai-muted">Missing path</div>
        <p>{props.expectation.path} to {props.expectation.to}</p>
      </div>
      <div>
        <div className="cai-muted">{missing === 0 ? "Nothing missing" : `Failing nodes (${missing})`}</div>
        <ul className="cai-list">
          {props.expectation.failing.map((failing) => (
            <li key={failing.id}>
              <JumpLink
                text={failing.title}
                label={`${failing.title} ${failing.id}`}
                href={nodeHref(failing.id)}
                target={{ kind: "node", id: failing.id, label: failing.title }}
                onJump={props.onJump}
              />
            </li>
          ))}
        </ul>
        {missing > props.expectation.failing.length ? (
          <p className="cai-muted">and {missing - props.expectation.failing.length} more</p>
        ) : null}
      </div>
      {props.stubbed ? (
        <div role="status">
          <p>Proposed stub for {props.expectation.label}.</p>
          <DiffBlock
            lines={[
              `+ note from the ${props.type.type} template`,
              "+ proposed core node",
              `+ proposed ${props.expectation.path} relation`,
            ]}
          />
        </div>
      ) : null}
      <div className="completeness-actions">
        {missing > 0 && !props.stubbed ? (
          <button type="button" className="cai-button-primary" onClick={props.onStub}>Create stubs</button>
        ) : null}
        {first ? (
          <JumpLink
            text="Open in Graph explorer"
            label={`Open in Graph explorer ${first.id}`}
            href={nodeHref(first.id)}
            target={{ kind: "node", id: first.id, label: first.title }}
            onJump={props.onJump}
            direct
          />
        ) : null}
        <YamlLink file={props.file} onJump={props.onJump} />
      </div>
    </aside>
  );
}

function Grouped(props: { report: CompletenessReport; domainFilter: string }): ReactElement {
  const groups = props.report.types
    .filter((type) => props.domainFilter === "all" || type.domainId === props.domainFilter)
    .flatMap((type) =>
      type.expectations
        .filter((expectation) => expectation.groupBy)
        .map((expectation) => ({ type, expectation, group: expectation.groupBy! })),
    );
  const [groupId, setGroupId] = useState(groups[0]?.expectation.id ?? "");
  const selected = groups.find((group) => group.expectation.id === groupId) ?? groups[0];
  if (!selected) {
    return <p>No expectation with group_by is in this scope.</p>;
  }
  const total = selected.group.rows.reduce((sum, row) => sum + row.count, 0) + selected.group.none;
  const rows = selected.group.rows.map((row) => ({ ...row, none: false, note: "" })).concat([{
    name: `No ${selected.group.type} reached`,
    count: selected.group.none,
    none: true,
    note: selected.group.noneNote,
  }]);
  return (
    <div>
      <div className="completeness-filters">
        <span className="cai-muted">Expectation</span>
        {groups.map((group) => (
          <button
            key={group.expectation.id}
            type="button"
            className="cai-button"
            aria-pressed={group.expectation.id === selected.expectation.id}
            onClick={() => setGroupId(group.expectation.id)}
          >
            {group.expectation.label}
          </button>
        ))}
      </div>
      <div className="completeness-scroll">
        <table>
          <thead>
            <tr>
              <th>{selected.group.type}</th>
              <th>{selected.type.type} nodes</th>
              <th>Share of all {selected.type.type} nodes</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const share = total === 0 ? 0 : Math.round((row.count / total) * 100);
              return (
                <tr key={row.name} className={row.none ? "cai-band-fail" : undefined}>
                  <td>{row.name}</td>
                  <td>{row.count}</td>
                  <td>
                    <span className={`completeness-bar ${row.none ? "cai-band-fail" : "cai-band-ok"}`}>
                      <span style={{ width: `${share}%` }} />
                    </span>
                    <span>{share}%</span>
                    {row.note ? <div className="cai-muted">{row.note}</div> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="cai-muted">The last row lists nodes that reach none. {total} {selected.type.type} nodes in total.</p>
    </div>
  );
}

function MatrixLens(props: {
  report: CompletenessReport;
  selectedKey: string;
  onSelect: (key: string) => void;
  onJump?: (target: JumpTarget) => void;
}): ReactElement {
  const domains = domainMap(props.report.domains);
  const cellByKey = new Map(props.report.matrix.map((cell) => [`${cell.fromId}>${cell.toId}`, cell]));
  const selected = cellByKey.get(props.selectedKey) ?? props.report.matrix[0];
  return (
    <div className="completeness-split">
      <div className="completeness-main">
        <div className="completeness-scroll">
          <table className="completeness-matrix">
            <caption>
              Matrix is the domain health measure. Diagonal cells show the share of nodes under a hierarchy parent. A flat domain counts its roots. Other cells show the share of row nodes that link to the column domain.
            </caption>
            <thead>
              <tr>
                <th>From / to</th>
                {props.report.domains.map((domain) => (
                  <th key={domain.id}>{domain.short}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {props.report.domains.map((from) => (
                <tr key={from.id}>
                  <th scope="row">{from.short}</th>
                  {props.report.domains.map((to) => {
                    const cell = cellByKey.get(`${from.id}>${to.id}`);
                    if (!cell) return <td key={to.id} />;
                    return (
                      <td key={to.id}>
                        <MatrixCellView
                          cell={cell}
                          from={from}
                          to={to}
                          selected={props.selectedKey === `${from.id}>${to.id}`}
                          onSelect={props.onSelect}
                          onJump={props.onJump}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <BandLegend />
      </div>
      {selected ? (
        <MatrixDetail
          cell={selected}
          domains={domains}
          file={props.report.expectationsFile}
          onJump={props.onJump}
        />
      ) : null}
    </div>
  );
}

function MatrixCellView(props: {
  cell: MatrixCell;
  from: DomainRow;
  to: DomainRow;
  selected: boolean;
  onSelect: (key: string) => void;
  onJump?: (target: JumpTarget) => void;
}): ReactElement {
  const band = bandFromPercent(props.cell.percent);
  const key = `${props.from.id}>${props.to.id}`;
  const aria = props.cell.kind === "populated"
    ? `${props.from.title} populated: ${props.cell.percent}%, ${band}`
    : `${props.from.title} to ${props.to.title} linked: ${props.cell.percent}%, ${band}`;
  const first = props.cell.failing[0];
  const context = props.cell.kind === "populated"
    ? `${props.from.title} populated`
    : `${props.from.title} to ${props.to.title}`;
  return (
    <div className="completeness-cell">
      <button
        type="button"
        className={`completeness-score cai-band-${band}`}
        data-band={band}
        aria-pressed={props.selected}
        aria-label={aria}
        onClick={() => props.onSelect(key)}
      >
        <span>{props.cell.percent}%</span>
        <span>{props.cell.kind === "populated" ? "populated" : "linked"}</span>
      </button>
      {band === "fail" && first ? (
        <JumpLink
          text="Open nodes"
          label={`Open failing nodes ${first.id}, ${context}`}
          href={nodeHref(first.id)}
          target={{ kind: "node", id: first.id, label: first.title }}
          onJump={props.onJump}
        />
      ) : null}
    </div>
  );
}

function MatrixDetail(props: {
  cell: MatrixCell;
  domains: Map<string, DomainRow>;
  file: string;
  onJump?: (target: JumpTarget) => void;
}): ReactElement {
  const from = props.domains.get(props.cell.fromId);
  const to = props.domains.get(props.cell.toId);
  const band = bandFromPercent(props.cell.percent);
  const missing = Math.max(0, props.cell.total - props.cell.satisfied);
  const first = props.cell.failing[0];
  const title = props.cell.kind === "populated" || !from || !to
    ? (from?.title ?? "Domain")
    : `${from.short} to ${to.short}`;
  const measure = props.cell.kind === "populated"
    ? from?.flat
      ? `${props.cell.satisfied} of ${props.cell.total} nodes are roots.`
      : `${props.cell.satisfied} of ${props.cell.total} nodes have a hierarchy parent.`
    : `${props.cell.satisfied} of ${props.cell.total} nodes have a link into ${to?.short ?? "the column domain"}.`;
  return (
    <aside className="completeness-detail">
      <div>
        <div className="cai-muted">{props.cell.kind === "populated" ? "Domain populated" : "Cross-domain link"}</div>
        <h2>{title}</h2>
      </div>
      <div>
        <span className={`cai-band-${band}`}>{band}</span>
        <span> {measure}</span>
      </div>
      <div>
        <div className="cai-muted">Expectation</div>
        <ul className="cai-list">
          {props.cell.rules.map((rule) => (
            <li key={rule} className="completeness-id">{rule}</li>
          ))}
        </ul>
      </div>
      <div>
        <div className="cai-muted">Missing path</div>
        <p>{props.cell.rules[0]}</p>
      </div>
      <div>
        <div className="cai-muted">{missing === 0 ? "Nothing missing" : `Failing nodes (${missing})`}</div>
        <ul className="cai-list">
          {props.cell.failing.map((failing) => (
            <li key={failing.id}>
              <JumpLink
                text={failing.title}
                label={`${failing.title} ${failing.id}`}
                href={nodeHref(failing.id)}
                target={{ kind: "node", id: failing.id, label: failing.title }}
                onJump={props.onJump}
              />
            </li>
          ))}
        </ul>
        {missing > props.cell.failing.length ? (
          <p className="cai-muted">and {missing - props.cell.failing.length} more</p>
        ) : null}
      </div>
      <div className="completeness-actions">
        {first ? (
          <JumpLink
            text="Open in Graph explorer"
            label={`Open in Graph explorer ${first.id}`}
            href={nodeHref(first.id)}
            target={{ kind: "node", id: first.id, label: first.title }}
            onJump={props.onJump}
            direct
          />
        ) : null}
        <YamlLink file={props.file} onJump={props.onJump} />
      </div>
    </aside>
  );
}

function weakestStep(steps: readonly SliceStep[]): SliceStep | undefined {
  return steps.reduce<SliceStep | undefined>((min, step) => {
    if (!min || step.percent < min.percent) return step;
    return min;
  }, undefined);
}

function answerOf(percent: number): { word: "yes" | "partly" | "no"; band: Band } {
  if (percent >= 70) return { word: "yes", band: "ok" };
  if (percent >= 40) return { word: "partly", band: "warn" };
  return { word: "no", band: "fail" };
}

function SliceLens(props: {
  report: CompletenessReport;
  mode: "node" | "question";
  onMode: (mode: "node" | "question") => void;
  nodeIndex: number;
  onNode: (index: number) => void;
  questionIndex: number;
  onQuestion: (index: number) => void;
  queued: readonly string[];
  onQueue: (id: string) => void;
}): ReactElement {
  const domains = domainMap(props.report.domains);
  const node = props.report.sliceNodes[props.nodeIndex] ?? props.report.sliceNodes[0];
  const question = props.report.sliceQuestions[props.questionIndex] ?? props.report.sliceQuestions[0];
  return (
    <div>
      <Segmented
        label="Slice mode"
        value={props.mode}
        options={[
          { id: "node", label: "From a node" },
          { id: "question", label: "From a question" },
        ]}
        onChange={(id) => props.onMode(id as "node" | "question")}
      />
      {props.mode === "node" ? (
        node ? <NodeTrace node={node} nodes={props.report.sliceNodes} index={props.nodeIndex} onNode={props.onNode} domains={domains} /> : <p>No start node is available.</p>
      ) : (
        question ? (
          <QuestionFunnel
            question={question}
            questions={props.report.sliceQuestions}
            index={props.questionIndex}
            onQuestion={props.onQuestion}
            domains={domains}
            queued={props.queued.includes(question.viewpointId)}
            onQueue={() => props.onQueue(question.viewpointId)}
          />
        ) : <p>No viewpoint names a question.</p>
      )}
    </div>
  );
}

function NodeTrace(props: {
  node: CompletenessReport["sliceNodes"][number];
  nodes: CompletenessReport["sliceNodes"];
  index: number;
  onNode: (index: number) => void;
  domains: Map<string, DomainRow>;
}): ReactElement {
  const last = props.node.hops[props.node.hops.length - 1];
  return (
    <div>
      <div className="completeness-filters">
        <span className="cai-muted">Starting node</span>
        {props.nodes.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className="cai-button"
            aria-pressed={index === props.index}
            onClick={() => props.onNode(index)}
          >
            {item.title}
          </button>
        ))}
      </div>
      <p className="cai-muted">The trace follows one node across domains and shows where the trace breaks.</p>
      <div className="completeness-trace">
        {props.node.hops.map((hop, index) => (
          <div key={`${hop.id}-${index}`} className="completeness-hop">
            <div className="completeness-step">
              <strong>{hop.title}</strong>
              <span className="cai-muted">{props.domains.get(hop.domainId)?.short}</span>
              <div className="cai-muted">{hop.type} · <span className="completeness-id">{hop.id}</span></div>
              <div>{index === 0 ? "start" : `via ${hop.via}`}</div>
            </div>
            {index < props.node.hops.length - 1 || props.node.broken ? <span aria-hidden="true">&gt;</span> : null}
          </div>
        ))}
        {props.node.broken ? (
          <div className="completeness-step completeness-break">
            <strong>No further link</strong>
            <div className="cai-band-fail">trace breaks here</div>
          </div>
        ) : null}
      </div>
      <div className="completeness-verdict">
        <span className={props.node.broken ? "cai-band-fail" : "cai-band-ok"}>
          Trace: {props.node.broken ? "broken" : "complete"}
        </span>
        <span>{props.node.broken || (last ? `The trace reaches ${last.title} in ${props.node.hops.length - 1} hops.` : "")}</span>
      </div>
    </div>
  );
}

function QuestionFunnel(props: {
  question: SliceQuestion;
  questions: readonly SliceQuestion[];
  index: number;
  onQuestion: (index: number) => void;
  domains: Map<string, DomainRow>;
  queued: boolean;
  onQueue: () => void;
}): ReactElement {
  const weak = weakestStep(props.question.steps);
  const answer = weak ? answerOf(weak.percent) : { word: "yes" as const, band: "ok" as const };
  return (
    <div>
      <div className="completeness-filters">
        <span className="cai-muted">Stakeholder question</span>
        {props.questions.map((item, index) => (
          <button
            key={item.viewpointId}
            type="button"
            className="cai-button"
            aria-pressed={index === props.index}
            onClick={() => props.onQuestion(index)}
          >
            {item.short}
          </button>
        ))}
      </div>
      <p>{props.question.question}</p>
      <p className="cai-muted">Viewpoint {props.question.viewpointId}</p>
      <div className="completeness-trace">
        {props.question.steps.map((step, index) => {
          const band = bandFromPercent(step.percent);
          const isWeak = weak !== undefined && step === weak && step.percent < 70;
          return (
            <div key={`${step.type}-${index}`} className="completeness-hop">
              <div className={isWeak ? "completeness-step cai-band-fail" : "completeness-step"}>
                <strong>{step.type}</strong>
                <span className="cai-muted">{props.domains.get(step.domainId)?.short}</span>
                <div className="cai-muted">{step.nodes} nodes</div>
                <span className={`completeness-bar cai-band-${band}`}><span style={{ width: `${step.percent}%` }} /></span>
                <div>
                  <span>{step.percent}%</span>
                  <span className={isWeak ? undefined : `cai-band-${band}`}>{isWeak ? "weakest link" : band}</span>
                </div>
              </div>
              {index < props.question.steps.length - 1 ? <span aria-hidden="true">&gt;</span> : null}
            </div>
          );
        })}
      </div>
      <div className="completeness-verdict">
        <span className={`cai-band-${answer.band}`}>Answerable: {answer.word}</span>
        <span>
          {answer.word === "yes" || !weak
            ? "Every step of the slice is populated well enough to answer."
            : `The weakest link is ${weak.type} at ${weak.percent}%.`}
        </span>
        <button type="button" className="cai-button-primary" onClick={props.onQueue}>Run ingest-for-question</button>
      </div>
      {props.queued ? (
        <Notice tone="info">
          Queued the question-driven pipeline for {props.question.question} The weakest step is {weak?.type ?? "unknown"}.
        </Notice>
      ) : null}
    </div>
  );
}

/** The Gap lens reads the `gap` named query when caid answers; otherwise the report's sample rows. */
function LiveGapLens(props: {
  report: CompletenessReport;
  call?: CaidCall;
  connection: ConnectionMode;
  proposed: boolean;
  onPropose: () => void;
}): ReactElement {
  const fixture: GapData = props.report;
  const load = useCallback(async (run: CaidCall) => gapFromRows(await run("POST", "/graph/query", { name: "gap", params: {} })), []);
  const loaded = useCaidLoad<GapData>({ connection: props.connection, call: props.call, load, fixture });
  if (loaded.status === "loading") return <LoadingState label="Loading the gap" />;
  if (loaded.status === "error") return <ErrorState title="The gap query failed." detail={loaded.detail} onRetry={loaded.reload} />;
  return (
    <GapLens report={{ ...props.report, ...loaded.data }} proposed={props.proposed} onPropose={props.onPropose} />
  );
}

function GapLens(props: {
  report: CompletenessReport;
  proposed: boolean;
  onPropose: () => void;
}): ReactElement {
  return (
    <div>
      <div className="completeness-header">
        <p className="cai-muted">
          Baseline against target. A target element with no baseline counterpart is to be built. A baseline element that no target element carries forward is a retirement candidate.
        </p>
        <Toolbar>
          <button type="button" className="cai-button-primary" onClick={props.onPropose}>
            Propose realization candidates
          </button>
        </Toolbar>
      </div>
      {props.proposed ? <Notice tone="info">Realization candidates are noted for review.</Notice> : null}
      <section className="completeness-unchanged completeness-panel" aria-label="Unchanged">
        <h2>Unchanged</h2>
        <p className="cai-muted">{props.report.unchangedCount} baseline elements stay unchanged.</p>
        <ul className="cai-list">
          {props.report.unchanged.map((item) => (
            <li key={item.id}>{item.title}</li>
          ))}
        </ul>
      </section>
      <div className="completeness-gap">
        <GapColumn title="To be built" items={props.report.toBuild} domains={props.report.domains} />
        <GapColumn title="Retirement candidates" items={props.report.retire} domains={props.report.domains} />
      </div>
    </div>
  );
}

function GapColumn(props: {
  title: string;
  items: readonly GapItem[];
  domains: readonly DomainRow[];
}): ReactElement {
  // Known domains first, in model order; a live row from a domain the report does not list keeps its id.
  const known = new Map(props.domains.map((domain) => [domain.id, domain]));
  const ids = [...props.domains.map((domain) => domain.id), ...new Set(props.items.map((item) => item.domainId).filter((id) => !known.has(id)))];
  const groups = ids
    .map((id) => ({
      domain: known.get(id) ?? ({ id, title: id || "No domain" } as DomainRow),
      items: props.items.filter((item) => item.domainId === id),
    }))
    .filter((group) => group.items.length > 0);
  return (
    <section className="completeness-panel">
      <h2>{props.title} ({props.items.length})</h2>
      {groups.map((group) => (
        <div key={group.domain.id} className="completeness-group">
          <h3>{group.domain.title}</h3>
          {group.items.map((item) => (
            <div key={item.id} className="completeness-item">
              <span className="completeness-id">{item.id}</span>
              <div>
                <div>{item.title} <span className="cai-muted">{item.type}</span></div>
                <div className="cai-muted">{item.note}</div>
              </div>
              <span className={item.state === "target" ? "completeness-target" : "completeness-baseline"}>{item.state}</span>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}
