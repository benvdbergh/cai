import { useCallback, useEffect, useMemo, useState } from "react";
import { Meter, Notice, OfflineFixtureNotice, Page as StudioPage, Pill, Toolbar } from "../../ui/kit/index.tsx";
import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import { useCaidLoad, type ConnectionMode } from "../../ui/useCaidLoad.ts";
import "./view.css";
import {
  browserCall,
  edgesFromNode,
  errorText,
  readPromote,
  readRemember,
  readWorkingList,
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
import { SAMPLES } from "../../samples.ts";

export const AUTONOMY_LEVELS = ["auto", "notify", "propose", "blocked"] as const;
export type AutonomyLevel = (typeof AUTONOMY_LEVELS)[number];


const CORE_ID = /^[A-Za-z][A-Za-z0-9]*-[0-9a-fA-F]{8}-[0-9a-fA-F]{4}$/;

export interface ViewProps {
  /** A caller for tests. The extension host forwards the call when this is omitted. */
  call?: CaidCall;
  /** `offline` skips the probe. Tests use `live` with a caller. */
  connection?: ConnectionMode;
  /** Level for promotion when caid is down. A live view shows the level `GET /working` returns. */
  promoteLevel?: string;
}

interface WorkingData {
  items: WorkingItem[];
  edges: WorkingEdge[];
  level?: string;
}

interface Draft {
  id: string;
  mode: "promote" | "merge";
}

function autonomyLevel(value: string | undefined): AutonomyLevel {
  return AUTONOMY_LEVELS.includes(value as AutonomyLevel) ? (value as AutonomyLevel) : "propose";
}

function priorityText(priority: number | null): string {
  return priority === null ? "none" : priority.toFixed(2);
}

function priorityTone(priority: number | null): "ok" | "warn" {
  return (priority ?? 0) >= 0.7 ? "ok" : "warn";
}

export function View({ call, connection = "probe", promoteLevel }: ViewProps) {
  const fixture = useMemo<WorkingData | undefined>(() => (SAMPLES ? { items: fixtureItems(), edges: fixtureEdges() } : undefined), []);
  const loadWorkspace = useCallback(async (run: CaidCall): Promise<WorkingData> => readWorkingList(await run("GET", "/working")), []);
  const loaded = useCaidLoad<WorkingData>({
    connection,
    call,
    load: loadWorkspace,
    fixture,
  });

  const [items, setItems] = useState<WorkingItem[]>(() => (connection === "offline" ? (fixture?.items ?? []) : []));
  const [edges, setEdges] = useState<WorkingEdge[]>(() => (connection === "offline" ? (fixture?.edges ?? []) : []));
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
    if (loaded.status !== "ready") return;
    setItems(loaded.data.items);
    setEdges(loaded.data.edges);
  }, [loaded.data, loaded.source, loaded.status]);

  const level = autonomyLevel(loaded.source === "live" ? loaded.data?.level : promoteLevel);
  const ranked = rankItems(items);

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
    if (loaded.source === "fixture") {
      const seq = items.length + 1;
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
      const nextEdges = [...edges];
      if (nextRelation !== "" && nextTarget !== "") {
        nextEdges.push({
          id: localId("EDG", seq),
          fromId: id,
          fromTitle: nextTitle,
          relation: nextRelation,
          toId: nextTarget,
          toTitle: nextTarget,
          evidence: "",
        });
      }
      setItems([...items, item]);
      setEdges(nextEdges);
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
      let nextEdges = edges;
      try {
        const detail = await run("GET", `/node/${encodeURIComponent(result.node_id)}?include_working=true`);
        const mapped = edgesFromNode(result.node_id, nextTitle, detail);
        if (mapped.length > 0) nextEdges = [...edges, ...mapped];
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
      setItems([...items, item]);
      setEdges(nextEdges);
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
    if (loaded.source === "fixture") {
      setItems((current) => current.map((row) => (row.id === item.id ? { ...row, proposed: true } : row)));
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
        setItems((current) => current.map((row) => (row.id === item.id ? { ...row, proposed: true } : row)));
        setDraft(null);
        setNotice("Promotion proposed.");
        return;
      }
      setItems((current) => current.filter((row) => row.id !== item.id));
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
    if (loaded.source === "fixture") {
      setItems((current) => current.filter((row) => row.id !== item.id));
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
        setItems((current) => current.map((row) => (row.id === item.id ? { ...row, proposed: true } : row)));
        setDraft(null);
        setNotice("Promotion proposed.");
        return;
      }
      setItems((current) => current.filter((row) => row.id !== item.id));
      setDraft(null);
      setNotice(`Merged into ${result.node_id ?? into}.`);
    } catch (error) {
      setNotice(errorText(error));
    }
  }

  async function onArchive(item: WorkingItem) {
    if (loaded.source === "live") {
      const run = call ?? browserCall;
      try {
        await run("POST", `/working/${encodeURIComponent(item.id)}/archive`, {});
      } catch (error) {
        setNotice(errorText(error));
        return;
      }
      setItems((current) => current.filter((row) => row.id !== item.id));
      setNotice("Archived the item. Its edges stay; nothing in the core changes.");
      return;
    }
    setItems((current) => current.filter((row) => row.id !== item.id));
    setNotice("Archived the item on the fixture list.");
  }

  return (
    <StudioPage
      banner
      title="Working memory"
      actions={<p className="cai-muted">Autonomy, promote to core: <span>{level}</span>. Ranked by priority.</p>}
    >
      {loaded.status === "loading" ? <LoadingState label="Loading working memory" /> : null}
      {loaded.status === "error" ? (
        <ErrorState title="The call failed." detail={loaded.detail} onRetry={loaded.reload} />
      ) : null}
      {loaded.status === "ready" ? (
        <>
          <p className="cai-muted">
            Free-form notes and links sit beside the typed core. Priority falls with age and rises with use. Nothing expires. A low-priority item ranks last.
          </p>
          {loaded.source === "fixture" ? <OfflineFixtureNotice /> : null}
          {notice !== "" ? <Notice tone="info">{notice}</Notice> : null}
          {loaded.source === "live" && items.length === 0 ? (
            <EmptyState title="No working items." detail="Add an item to record free-form knowledge." />
          ) : (
            <div className="work-scroll">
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
                        <Meter
                          value={item.priority ?? 0}
                          tone={priorityTone(item.priority)}
                          label={`Priority ${item.id}`}
                        />
                        {priorityText(item.priority)}
                      </td>
                      <td>{item.useCount}</td>
                      <td>{item.lastSeen}</td>
                      <td title={item.evidence.join(", ")}>{item.evidence.length}</td>
                      <td>
                        {item.proposed ? (
                          <Pill tone="accent">Promotion proposed</Pill>
                        ) : (
                          <Toolbar>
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
                            <button type="button" className="cai-button" onClick={() => void onArchive(item)}>
                              Archive
                            </button>
                          </Toolbar>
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
                const item = items.find((row) => row.id === draft.id);
                if (!item) return;
                if (draft.mode === "promote") void onPromote(item);
                else void onMerge(item);
              }}
              className="cai-toolbar"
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
            className="cai-toolbar"
          >
            <input
              className="cai-input work-title"
              aria-label="New working item"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Add a working item, for example: Vendor X renews in Q2"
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
          <h2>Working edges</h2>
          {edges.length === 0 ? <p className="cai-muted">No working edges.</p> : null}
          {edges.length > 0 ? (
            <div className="work-scroll">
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
                  {edges.map((edge) => (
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
          <p className="cai-muted">
            A promotion candidate needs at least 2 evidence references and confidence 0.4. At level auto, a candidate at or above 0.85 is promoted with no review. A merge into a core node is never automatic. A working edge stays free text until both ends are core.
          </p>
        </>
      ) : null}
    </StudioPage>
  );
}

export default View;
