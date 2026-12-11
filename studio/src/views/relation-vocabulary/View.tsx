// Relation vocabulary (FEAT-036). The impact call is POST /graph/query.
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactElement } from "react";
import {
  Card,
  Field,
  Id,
  Notice,
  OFFLINE_FIXTURE_LABEL,
  OfflineFixtureNotice,
  Page as StudioPage,
  Pill,
  Segmented,
  Toolbar,
} from "../../ui/kit/index.tsx";
import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import { useCaidLoad, type ConnectionMode } from "../../ui/useCaidLoad.ts";
import { browserCall, errorText, type CaidCall } from "./caid.ts";
import { SAMPLES } from "../../samples.ts";
import { DEFAULT_NODE, DEFAULT_TITLE, FIXTURE_NODES, fixtureImpact, fixtureModel } from "./fixture.ts";

/** Sample catalog and impact rows for the preview; the extension build has none (samples.ts). */
const SAMPLE = SAMPLES ? { model: fixtureModel, impact: fixtureImpact, nodes: FIXTURE_NODES, node: DEFAULT_NODE, title: DEFAULT_TITLE } : undefined;
import {
  catalogEmpty,
  CORE_ID,
  groupImpact,
  readCatalog,
  readImpactRows,
  type Direction,
  type ImpactRow,
  type NodeState,
} from "./model.ts";
import "./vocabulary.css";

export const FIXTURE_BANNER = OFFLINE_FIXTURE_LABEL;
export const LOADING_LABEL = "Loading relation vocabulary";
export const ERROR_TITLE = "Relation vocabulary did not load";
export const ERROR_DETAIL = "The catalog could not be read. Try again.";
export const EMPTY_TITLE = "No relation catalog";
export const EMPTY_DETAIL = "The model has no relation and no vocabulary term.";
export const NO_UNMAPPED = "No unmapped relations.";
export const IMPACT_EMPTY = "No entity is affected.";
export const IMPACT_HINT = "Choose a node. Then run the impact query.";
export const BAD_ID = "Enter a core ID, for example APP-a1b2c3d4-e5f6.";

export interface ViewProps {
  call?: CaidCall;
  connection?: ConnectionMode;
}

function targetStyle(state: NodeState): CSSProperties | undefined {
  if (state !== "target") return undefined;
  return { outline: "1px dashed var(--vscode-descriptionForeground)" };
}

/** Read-only relation catalog and the impact query. */
export function View({ call, connection = "probe" }: ViewProps): ReactElement {
  const fixture = useMemo(() => (SAMPLE ? readCatalog(SAMPLE.model()) : undefined), []);
  const loadCatalog = useCallback(async (run: CaidCall) => readCatalog(await run("GET", "/model")), []);
  const loaded = useCaidLoad({
    connection,
    call,
    load: loadCatalog,
    fixture,
  });

  const [nodeId, setNodeId] = useState(connection === "offline" ? (SAMPLE?.node ?? "") : "");
  const [direction, setDirection] = useState<Direction>("dependents");
  const [rows, setRows] = useState<ImpactRow[]>(() =>
    connection === "offline" && SAMPLE ? SAMPLE.impact(SAMPLE.node, "dependents") : [],
  );
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (SAMPLE && loaded.status === "ready" && loaded.source === "fixture") {
      setNodeId((current) => (current === "" ? SAMPLE.node : current));
      setRows((current) => (current.length === 0 ? SAMPLE.impact(SAMPLE.node, "dependents") : current));
    }
  }, [loaded.source, loaded.status]);

  async function onRun(): Promise<void> {
    const id = nodeId.trim();
    if (!CORE_ID.test(id)) {
      setNotice(BAD_ID);
      return;
    }
    setNotice("");
    if (loaded.source !== "live") {
      setRows(SAMPLE ? SAMPLE.impact(id, direction) : []);
      return;
    }
    const run = call ?? browserCall;
    try {
      const body = await run("POST", "/graph/query", {
        name: "impact",
        params: { node_id: id, direction, include_target: true },
      });
      setRows(readImpactRows(body));
    } catch (error) {
      // Never overwrite a live catalog with fixture data when the impact query fails.
      setNotice(errorText(error));
    }
  }

  if (loaded.status === "loading") return <LoadingState label={LOADING_LABEL} />;
  if (loaded.status !== "ready") {
    return (
      <ErrorState title={ERROR_TITLE} detail={loaded.detail || ERROR_DETAIL} onRetry={loaded.reload} />
    );
  }
  const catalog = loaded.data;
  if (catalogEmpty(catalog)) return <EmptyState title={EMPTY_TITLE} detail={EMPTY_DETAIL} />;

  const titles = new Map(catalog.domains.map((domain) => [domain.id, domain.title]));
  const groups = groupImpact(rows, titles);
  const nodeTitle = SAMPLE && nodeId === SAMPLE.node ? SAMPLE.title : nodeId;

  return (
    <StudioPage
      title="Relation vocabulary"
      lede="The catalog is read-only. Company relation names stay in the catalog. The vocabulary term is what the engine reasons with."
    >
      {loaded.source === "fixture" ? <OfflineFixtureNotice /> : null}
      <table>
        <thead>
          <tr>
            <th>Term</th>
            <th>Reads as</th>
            <th>Example</th>
          </tr>
        </thead>
        <tbody>
          {catalog.terms.map((term) => (
            <tr key={term.term}>
              <td><Pill tone="neutral">{term.term}</Pill></td>
              <td>{term.readsAs}</td>
              <td><Id>{term.example}</Id></td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Company relations by domain pair</h2>
      <div className="rv-grid">
        {catalog.pairs.map((group) => (
          <section key={group.pair} aria-label={group.pair}>
            <Card>
              <h3>{group.pair}</h3>
              {group.rows.map((row) => (
                <p key={row.type}>
                  <Id>{row.type}</Id> <Pill tone="accent">{row.term}</Pill>
                </p>
              ))}
            </Card>
          </section>
        ))}
      </div>
      <h2>Unmapped</h2>
      {catalog.unmapped.length === 0 ? <p>{NO_UNMAPPED}</p> : null}
      {catalog.unmapped.map((row) => (
        <div key={row.type}>
          <p>
            <Id>{row.type}</Id> <Pill tone="warn">unmapped</Pill> <span>{row.between}</span>
          </p>
          <p className="cai-muted">{row.domains}</p>
        </div>
      ))}
      <h2>Impact query</h2>
      <p className="cai-muted">The query follows the dependency-bearing terms from the chosen node.</p>
      {SAMPLE && loaded.source === "fixture" ? (
        <Segmented
          label="Impact examples"
          value={nodeId}
          options={SAMPLE.nodes.map((node) => ({ id: node.id, label: node.title }))}
          onChange={setNodeId}
        />
      ) : null}
      <Field label="Impact node">
        <input className="cai-input" aria-label="Impact node" value={nodeId} onChange={(event) => setNodeId(event.target.value)} />
      </Field>
      <Segmented
        label="Impact direction"
        value={direction}
        options={[
          { id: "dependents", label: "Dependents" },
          { id: "dependencies", label: "Dependencies" },
        ]}
        onChange={(id) => setDirection(id === "dependencies" ? "dependencies" : "dependents")}
      />
      <Toolbar>
        <button type="button" className="cai-button-primary" onClick={() => void onRun()}>
          Run impact
        </button>
      </Toolbar>
      {notice !== "" ? <Notice tone="info">{notice}</Notice> : null}
      {rows.length === 0 ? <p className="cai-muted">{nodeId.trim() === "" ? IMPACT_HINT : IMPACT_EMPTY}</p> : null}
      {rows.length > 0 ? (
        <section aria-label="Impact result">
          <p>
            If <Id>{nodeTitle}</Id> changes or is retired, {rows.length} entities are affected.
          </p>
          {groups.map((group) => (
            <div key={group.domain}>
              <h3>
                {group.domain} ({group.rows.length})
              </h3>
              <ul className="cai-list">
                {group.rows.map((row) => (
                  <li
                    key={row.id}
                    className={row.state === "target" ? "cai-row rv-target" : "cai-row"}
                    data-state={row.state}
                    style={targetStyle(row.state)}
                  >
                    <Id>{row.id}</Id>
                    <span>{row.title}</span>
                    <Pill tone="accent">{row.term}</Pill>
                    <span className="cai-muted">via {row.via}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ) : null}
    </StudioPage>
  );
}

export default View;
