import { useEffect, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import {
  browserCall,
  edgesFromNode,
  errorText,
  isCaidDown,
  readPromote,
  readRemember,
  type CaidCall,
} from "./caid.ts";
import {
  fixtureEdges,
  fixtureItems,
  localId,
  rankItems,
  type WorkingEdge,
  type WorkingItem,
} from "./fixture.ts";

export const AUTONOMY_LEVELS = ["auto", "notify", "propose", "blocked"] as const;
export type AutonomyLevel = (typeof AUTONOMY_LEVELS)[number];

const CORE_ID = /^[A-Za-z][A-Za-z0-9]*-[0-9a-fA-F]{8}-[0-9a-fA-F]{4}$/;

export interface ViewProps {
  /** A caller for tests. The extension host forwards the call when this is omitted. */
  call?: CaidCall;
  /** `offline` skips the probe. Tests use `live` with a caller. */
  connection?: "probe" | "offline" | "live";
  /** Configured level for promotion. The default is propose. */
  promoteLevel?: string;
}

type Source = "fixture" | "live";

interface Page {
  status: "loading" | "ready" | "error";
  source: Source;
  items: WorkingItem[];
  edges: WorkingEdge[];
  detail: string;
}

interface Draft {
  id: string;
  mode: "promote" | "merge";
}

function autonomyLevel(value: string | undefined): AutonomyLevel {
  return AUTONOMY_LEVELS.includes(value as AutonomyLevel) ? (value as AutonomyLevel) : "propose";
}

function initialPage(connection: ViewProps["connection"]): Page {
  if (connection === "offline") {
    return { status: "ready", source: "fixture", items: fixtureItems(), edges: fixtureEdges(), detail: "" };
  }
  return { status: "loading", source: "live", items: [], edges: [], detail: "" };
}

function priorityText(priority: number | null): string {
  return priority === null ? "none" : priority.toFixed(2);
}

export function View({ call, connection = "probe", promoteLevel }: ViewProps) {
  const level = autonomyLevel(promoteLevel);
  const [retry, setRetry] = useState(0);
  const [page, setPage] = useState<Page>(() => initialPage(connection));
  const [title, setTitle] = useState("");
  const [label, setLabel] = useState("");
  const [relation, setRelation] = useState("");
  const [target, setTarget] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [typeName, setTypeName] = useState("");
  const [confidence, setConfidence] = useState("0.85");
  const [mergeId, setMergeId] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (connection === "offline") return;
    let cancel = false;
    const run = call ?? browserCall;
    setPage((current) => ({ ...current, status: "loading", detail: "" }));
    run("GET", "/workspace")
      .then(() => {
        if (cancel) return;
        setPage({ status: "ready", source: "live", items: [], edges: [], detail: "" });
      })
      .catch((error: unknown) => {
        if (cancel) return;
        if (isCaidDown(error)) {
          setPage({ status: "ready", source: "fixture", items: fixtureItems(), edges: fixtureEdges(), detail: "" });
          return;
        }
        setPage({ status: "error", source: "live", items: [], edges: [], detail: errorText(error) });
      });
    return () => {
      cancel = true;
    };
  }, [call, connection, retry]);

  const ranked = rankItems(page.items);

  async function onAdd() {
    const nextTitle = title.trim();
    const nextLabel = label.trim();
    const nextRelation = relation.trim();
    const nextTarget = target.trim();
    if (nextTitle === "") {
      setNotice("Enter a title.");
      return;
    }
    if ((nextRelation === "") !== (nextTarget === "")) {
      setNotice("Enter a relation and a target node.");
      return;
    }
    if (page.source === "fixture") {
      const seq = page.items.length + 1;
      const id = localId("MEM", seq);
      const item: WorkingItem = {
        id,
        title: nextTitle,
        label: nextLabel,
        priority: 0.5,
        useCount: 0,
        lastSeen: "just now",
        evidence: [],
        proposed: false,
      };
      const edges = [...page.edges];
      if (nextRelation !== "" && nextTarget !== "") {
        edges.push({
          id: localId("EDG", seq),
          fromId: id,
          fromTitle: nextTitle,
          relation: nextRelation,
          toId: nextTarget,
          toTitle: nextTarget,
          evidence: "",
        });
      }
      setPage({ ...page, items: [...page.items, item], edges });
      setTitle("");
      setLabel("");
      setRelation("");
      setTarget("");
      setNotice("The item is on the fixture list.");
      return;
    }
    const run = call ?? browserCall;
    try {
      const body: Record<string, unknown> = { title: nextTitle };
      if (nextLabel !== "") body.label = nextLabel;
      if (nextRelation !== "") body.relations = [{ relation: nextRelation, to: nextTarget, confidence: 1 }];
      const result = readRemember(await run("POST", "/working", body));
      if (result.status === "queued") {
        setNotice("The write is queued.");
        return;
      }
      if (!result.node_id) {
        setNotice("caid did not return a node ID.");
        return;
      }
      if (result.outcome === "core") {
        setNotice(`The view reused core node ${result.node_id}.`);
        setTitle("");
        setRelation("");
        setTarget("");
        setLabel("");
        return;
      }
      let edges = page.edges;
      try {
        const detail = await run("GET", `/node/${encodeURIComponent(result.node_id)}?include_working=true`);
        const mapped = edgesFromNode(result.node_id, nextTitle, detail);
        if (mapped.length > 0) edges = [...page.edges, ...mapped];
      } catch {
        // The item still shows. GET /node did not return edges.
      }
      const item: WorkingItem = {
        id: result.node_id,
        title: nextTitle,
        label: nextLabel,
        priority: null,
        useCount: 0,
        lastSeen: "just now",
        evidence: [],
        proposed: false,
      };
      setPage({ ...page, items: [...page.items, item], edges });
      setTitle("");
      setLabel("");
      setRelation("");
      setTarget("");
      setNotice("The item is in working memory.");
    } catch (error) {
      setNotice(errorText(error));
    }
  }

  async function onPromote(item: WorkingItem) {
    const type = typeName.trim();
    const value = Number(confidence);
    if (type === "") {
      setNotice("Enter an entity type.");
      return;
    }
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      setNotice("Enter a confidence from 0 to 1.");
      return;
    }
    if (page.source === "fixture") {
      setPage({
        ...page,
        items: page.items.map((row) => (row.id === item.id ? { ...row, proposed: true } : row)),
      });
      setDraft(null);
      setNotice("Promotion proposed.");
      return;
    }
    const run = call ?? browserCall;
    try {
      const result = readPromote(
        await run("POST", `/working/${encodeURIComponent(item.id)}/promote`, { type, confidence: value }),
      );
      if (result.status === "queued") {
        setPage({
          ...page,
          items: page.items.map((row) => (row.id === item.id ? { ...row, proposed: true } : row)),
        });
        setDraft(null);
        setNotice("Promotion proposed.");
        return;
      }
      setPage({ ...page, items: page.items.filter((row) => row.id !== item.id) });
      setDraft(null);
      setNotice(result.node_id ? `Promoted to ${result.node_id}.` : "Promoted the item.");
    } catch (error) {
      setNotice(errorText(error));
    }
  }

  async function onMerge(item: WorkingItem) {
    const into = mergeId.trim();
    if (!CORE_ID.test(into)) {
      setNotice("Enter a core ID, for example APP-a1b2c3d4-e5f6.");
      return;
    }
    if (page.source === "fixture") {
      setPage({ ...page, items: page.items.filter((row) => row.id !== item.id) });
      setDraft(null);
      setNotice(`Merged into ${into}.`);
      return;
    }
    const run = call ?? browserCall;
    try {
      const result = readPromote(
        await run("POST", `/working/${encodeURIComponent(item.id)}/promote`, { merge_into: into }),
      );
      if (result.status === "queued") {
        setPage({
          ...page,
          items: page.items.map((row) => (row.id === item.id ? { ...row, proposed: true } : row)),
        });
        setDraft(null);
        setNotice("Promotion proposed.");
        return;
      }
      setPage({ ...page, items: page.items.filter((row) => row.id !== item.id) });
      setDraft(null);
      setNotice(`Merged into ${result.node_id ?? into}.`);
    } catch (error) {
      setNotice(errorText(error));
    }
  }

  function onArchive(item: WorkingItem) {
    if (page.source === "live") {
      setNotice("Archive has no route in the operation registry. This item stays in the list.");
      return;
    }
    setPage({ ...page, items: page.items.filter((row) => row.id !== item.id) });
    setNotice("Archived the item on the fixture list.");
  }

  return (
    <div className="cai-shell" style={{ display: "flex", flexDirection: "column", gap: 12, padding: 16 }}>
      <header role="banner" style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "baseline" }}>
        <h1 style={{ margin: 0 }}>Working memory</h1>
        <p className="cai-muted" style={{ margin: 0 }}>
          Autonomy, promote to core: <span>{level}</span>. Ranked by priority.
        </p>
      </header>
      {page.status === "loading" ? <LoadingState label="Loading working memory" /> : null}
      {page.status === "error" ? (
        <ErrorState title="The call failed." detail={page.detail} onRetry={() => setRetry((n) => n + 1)} />
      ) : null}
      {page.status === "ready" ? (
        <>
          <p className="cai-muted" style={{ margin: 0, maxWidth: 720 }}>
            Free-form notes and links sit beside the typed core. Priority falls with age and rises with use. Nothing expires. A low-priority item ranks last.
          </p>
          {page.source === "fixture" ? (
            <p className="cai-muted" style={{ margin: 0 }}>
              caid is down. The rows are fixture data.
            </p>
          ) : null}
          {notice !== "" ? (
            <p role="status" style={{ margin: 0 }}>
              {notice}
            </p>
          ) : null}
          {page.source === "live" && page.items.length === 0 ? (
            <EmptyState title="No working items." detail="Add an item to record free-form knowledge." />
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className="cai-list">
                <caption className="cai-muted">Working nodes by priority</caption>
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>ID</th>
                    <th>Item</th>
                    <th>Priority</th>
                    <th>Uses</th>
                    <th>Last seen</th>
                    <th>Evidence</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {ranked.map((item) => (
                    <tr key={item.id}>
                      <td>{item.rank}</td>
                      <td>{item.id}</td>
                      <td>
                        <div>{item.title}</div>
                        {item.label !== "" ? <div className="cai-muted">{item.label}</div> : null}
                      </td>
                      <td>
                        <span
                          style={{
                            display: "inline-block",
                            width: 64,
                            height: 5,
                            verticalAlign: "middle",
                            overflow: "hidden",
                            background: "var(--vscode-widget-border, transparent)",
                          }}
                        >
                          <span
                            style={{
                              display: "block",
                              height: "100%",
                              width: `${Math.round((item.priority ?? 0) * 100)}%`,
                              background: "var(--cai-highlight, var(--vscode-focusBorder))",
                            }}
                          />
                        </span>{" "}
                        {priorityText(item.priority)}
                      </td>
                      <td>{item.useCount}</td>
                      <td>{item.lastSeen}</td>
                      <td title={item.evidence.join(", ")}>{item.evidence.length}</td>
                      <td>
                        {item.proposed ? (
                          <span>Promotion proposed</span>
                        ) : (
                          <span style={{ display: "inline-flex", gap: 8, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className="cai-button"
                              onClick={() => {
                                setDraft({ id: item.id, mode: "promote" });
                                setNotice("");
                              }}
                            >
                              Promote
                            </button>
                            <button
                              type="button"
                              className="cai-button"
                              onClick={() => {
                                setDraft({ id: item.id, mode: "merge" });
                                setNotice("");
                              }}
                            >
                              Merge
                            </button>
                            <button type="button" className="cai-button" onClick={() => onArchive(item)}>
                              Archive
                            </button>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {draft ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const item = page.items.find((row) => row.id === draft.id);
                if (!item) return;
                if (draft.mode === "promote") void onPromote(item);
                else void onMerge(item);
              }}
              style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}
            >
              {draft.mode === "promote" ? (
                <>
                  <input
                    className="cai-input"
                    aria-label="Entity type"
                    value={typeName}
                    onChange={(event) => setTypeName(event.target.value)}
                    placeholder="Entity type"
                  />
                  <input
                    className="cai-input"
                    aria-label="Confidence"
                    value={confidence}
                    onChange={(event) => setConfidence(event.target.value)}
                    inputMode="decimal"
                  />
                  <button type="submit" className="cai-button-primary">
                    Promote item
                  </button>
                </>
              ) : (
                <>
                  <input
                    className="cai-input"
                    aria-label="Core node ID"
                    value={mergeId}
                    onChange={(event) => setMergeId(event.target.value)}
                    placeholder="APP-a1b2c3d4-e5f6"
                  />
                  <button type="submit" className="cai-button-primary">
                    Merge into core
                  </button>
                </>
              )}
            </form>
          ) : null}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void onAdd();
            }}
            style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}
          >
            <input
              className="cai-input"
              aria-label="New working item"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Add a working item, for example: Vendor X renews in Q2"
              style={{ flex: "1 1 320px" }}
            />
            <input
              className="cai-input"
              aria-label="Label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder="Label, for example preference"
            />
            <input
              className="cai-input"
              aria-label="Relation"
              value={relation}
              onChange={(event) => setRelation(event.target.value)}
              placeholder="Relation, for example prefers"
            />
            <input
              className="cai-input"
              aria-label="Relation target"
              value={target}
              onChange={(event) => setTarget(event.target.value)}
              placeholder="APP-a1b2c3d4-e5f6"
            />
            <button type="submit" className="cai-button-primary">
              Add item
            </button>
          </form>
          <h2 style={{ margin: 0 }}>Working edges</h2>
          {page.edges.length === 0 ? <p className="cai-muted">No working edges.</p> : null}
          {page.edges.length > 0 ? (
            <div style={{ overflowX: "auto" }}>
              <table className="cai-list">
                <caption className="cai-muted">Working edges</caption>
                <thead>
                  <tr>
                    <th>From</th>
                    <th>Relation (free text)</th>
                    <th>To</th>
                    <th>Evidence</th>
                  </tr>
                </thead>
                <tbody>
                  {page.edges.map((edge) => (
                    <tr key={edge.id}>
                      <td>
                        {edge.fromTitle} {edge.fromId}
                      </td>
                      <td>{edge.relation}</td>
                      <td>
                        {edge.toTitle} {edge.toId}
                      </td>
                      <td>{edge.evidence === "" ? "none" : edge.evidence}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <p className="cai-muted" style={{ margin: 0 }}>
            A promotion candidate needs at least 2 evidence references and confidence 0.4. At level auto, a candidate at or above 0.85 is promoted with no review. A merge into a core node is never automatic. A working edge stays free text until both ends are core.
          </p>
        </>
      ) : null}
    </div>
  );
}

export default View;
