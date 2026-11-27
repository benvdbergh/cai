// Relation vocabulary (FEAT-036). The impact call is POST /graph/query.
import { useEffect, useState, type CSSProperties, type ReactElement } from "react";
import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import { browserCall, errorText, isCaidDown, type CaidCall } from "./caid.ts";
import { DEFAULT_NODE, DEFAULT_TITLE, FIXTURE_NODES, fixtureImpact, fixtureModel } from "./fixture.ts";
import {
  catalogEmpty,
  CORE_ID,
  groupImpact,
  readCatalog,
  readImpactRows,
  type Catalog,
  type Direction,
  type ImpactRow,
  type NodeState,
} from "./model.ts";
import "./vocabulary.css";

export const FIXTURE_BANNER = "caid is down. The rows are fixture data.";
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
  connection?: "probe" | "offline" | "live";
}

type Source = "fixture" | "live";

interface Page {
  status: "loading" | "ready" | "error";
  source: Source;
  catalog: Catalog;
  detail: string;
}

function targetStyle(state: NodeState): CSSProperties | undefined {
  if (state !== "target") return undefined;
  return { outline: "1px dashed var(--vscode-descriptionForeground)" };
}

/** Read-only relation catalog and the impact query. */
export function View({ call, connection = "probe" }: ViewProps): ReactElement {
  const [retry, setRetry] = useState(0);
  const [page, setPage] = useState<Page>(() =>
    connection === "offline"
      ? { status: "ready", source: "fixture", catalog: readCatalog(fixtureModel()), detail: "" }
      : { status: "loading", source: "live", catalog: readCatalog({}), detail: "" },
  );
  const [nodeId, setNodeId] = useState(connection === "offline" ? DEFAULT_NODE : "");
  const [direction, setDirection] = useState<Direction>("dependents");
  const [rows, setRows] = useState<ImpactRow[]>(() => (connection === "offline" ? fixtureImpact(DEFAULT_NODE, "dependents") : []));
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (connection === "offline") return;
    let cancel = false;
    const run = call ?? browserCall;
    setPage((current) => ({ ...current, status: "loading", detail: "" }));
    run("GET", "/model")
      .then((body) => {
        if (cancel) return;
        setPage({ status: "ready", source: "live", catalog: readCatalog(body), detail: "" });
      })
      .catch((error: unknown) => {
        if (cancel) return;
        if (isCaidDown(error)) {
          setPage({ status: "ready", source: "fixture", catalog: readCatalog(fixtureModel()), detail: "" });
          setNodeId(DEFAULT_NODE);
          setRows(fixtureImpact(DEFAULT_NODE, "dependents"));
          return;
        }
        setPage({ status: "error", source: "live", catalog: readCatalog({}), detail: errorText(error) });
      });
    return () => {
      cancel = true;
    };
  }, [call, connection, retry]);

  async function onRun(): Promise<void> {
    const id = nodeId.trim();
    if (!CORE_ID.test(id)) {
      setNotice(BAD_ID);
      return;
    }
    setNotice("");
    if (page.source !== "live") {
      setRows(fixtureImpact(id, direction));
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
      if (isCaidDown(error)) {
        setPage({ status: "ready", source: "fixture", catalog: readCatalog(fixtureModel()), detail: "" });
        setRows(fixtureImpact(id, direction));
        return;
      }
      setNotice(errorText(error));
    }
  }

  if (page.status === "loading") return <LoadingState label={LOADING_LABEL} />;
  if (page.status === "error") {
    return (
      <ErrorState title={ERROR_TITLE} detail={page.detail || ERROR_DETAIL} onRetry={() => setRetry((value) => value + 1)} />
    );
  }
  if (catalogEmpty(page.catalog)) return <EmptyState title={EMPTY_TITLE} detail={EMPTY_DETAIL} />;

  const titles = new Map(page.catalog.domains.map((domain) => [domain.id, domain.title]));
  const groups = groupImpact(rows, titles);
  const nodeTitle = nodeId === DEFAULT_NODE ? DEFAULT_TITLE : nodeId;

  return (
    <div className="cai-shell rv-page">
      <h1>Relation vocabulary</h1>
      <p className="cai-muted">The catalog is read-only. Company relation names stay in the catalog. The vocabulary term is what the engine reasons with.</p>
      {page.source === "fixture" ? <p className="cai-muted">{FIXTURE_BANNER}</p> : null}
      <table>
        <thead>
          <tr>
            <th>Term</th>
            <th>Reads as</th>
            <th>Example</th>
          </tr>
        </thead>
        <tbody>
          {page.catalog.terms.map((term) => (
            <tr key={term.term}>
              <td>{term.term}</td>
              <td>{term.readsAs}</td>
              <td className="rv-id">{term.example}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Company relations by domain pair</h2>
      <div className="rv-grid">
        {page.catalog.pairs.map((group) => (
          <section key={group.pair} className="rv-card" aria-label={group.pair}>
            <h3>{group.pair}</h3>
            {group.rows.map((row) => (
              <p key={row.type}>
                <span className="rv-id">{row.type}</span> <span>{row.term}</span>
              </p>
            ))}
          </section>
        ))}
      </div>
      <h2>Unmapped</h2>
      {page.catalog.unmapped.length === 0 ? <p>{NO_UNMAPPED}</p> : null}
      {page.catalog.unmapped.map((row) => (
        <div key={row.type}>
          <p>
            <span className="rv-id">{row.type}</span> <span>unmapped</span> <span>{row.between}</span>
          </p>
          <p className="cai-muted">{row.domains}</p>
        </div>
      ))}
      <h2>Impact query</h2>
      <p className="cai-muted">The query follows the dependency-bearing terms from the chosen node.</p>
      {page.source === "fixture" ? (
        <div className="rv-chips">
          {FIXTURE_NODES.map((node) => (
            <button key={node.id} type="button" className="cai-button" aria-pressed={nodeId === node.id} onClick={() => setNodeId(node.id)}>
              {node.title}
            </button>
          ))}
        </div>
      ) : null}
      <label>
        Impact node
        <input className="cai-input" aria-label="Impact node" value={nodeId} onChange={(event) => setNodeId(event.target.value)} />
      </label>
      <div className="rv-chips">
        <button type="button" className="cai-button" aria-pressed={direction === "dependents"} onClick={() => setDirection("dependents")}>
          Dependents
        </button>
        <button type="button" className="cai-button" aria-pressed={direction === "dependencies"} onClick={() => setDirection("dependencies")}>
          Dependencies
        </button>
      </div>
      <button type="button" className="cai-button-primary" onClick={() => void onRun()}>
        Run impact
      </button>
      {notice !== "" ? <p role="status">{notice}</p> : null}
      {rows.length === 0 ? <p className="cai-muted">{nodeId.trim() === "" ? IMPACT_HINT : IMPACT_EMPTY}</p> : null}
      {rows.length > 0 ? (
        <section aria-label="Impact result">
          <p>
            If <span className="rv-id">{nodeTitle}</span> changes or is retired, {rows.length} entities are affected.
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
                    <span className="rv-id">{row.id}</span>
                    <span>{row.title}</span>
                    <span>{row.term}</span>
                    <span className="cai-muted">via {row.via}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}

export default View;
