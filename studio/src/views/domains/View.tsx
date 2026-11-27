// Domain dashboards (FEAT-036). Classes come from studio/src/ui/theme.css.
import { useEffect, useState, type CSSProperties, type ReactElement } from "react";
import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import { browserCall, errorText, isCaidDown, type CaidCall } from "./caid.ts";
import { fixtureBundle } from "./fixture.ts";
import {
  assignments,
  childrenOf,
  CORE_ID,
  crossRelations,
  crumbs,
  dashboardKind,
  descendantIds,
  domainTitles,
  folderUnder,
  groupsByType,
  hasDrift,
  kindLabel,
  linkGroups,
  mergeDetail,
  nextCoreId,
  nodeLinks,
  nodesFromTree,
  nodesIn,
  parseBundle,
  pickDomain,
  roots,
  rowsOf,
  targetDomainIds,
  wikiMatch,
  withDomainNodes,
  type DomainBundle,
  type DomainInfo,
  type EntityNode,
  type NodeState,
} from "./model.ts";
import "./domains.css";

export const FIXTURE_BANNER = "caid is down. The rows are fixture data.";
export const LOADING_LABEL = "Loading domains";
export const ERROR_TITLE = "Domains did not load";
export const ERROR_DETAIL = "The domain list could not be read. Try again.";
export const EMPTY_TITLE = "No domains";
export const EMPTY_DETAIL = "This workspace has no domain yet.";
export const DOMAIN_EMPTY_TITLE = "This domain is empty";
export const DOMAIN_EMPTY_DETAIL = "This domain has no entity yet.";
export const NO_ROUTE = "The view did not call caid.";

export interface ViewProps {
  call?: CaidCall;
  connection?: "probe" | "offline" | "live";
  initialDomainId?: string;
}

type Source = "fixture" | "live";
type Panel = "none" | "add" | "move" | "edge" | "hard" | "skill";

interface Page {
  status: "loading" | "ready" | "error";
  source: Source;
  bundle: DomainBundle;
  detail: string;
}

function targetStyle(state: NodeState): CSSProperties | undefined {
  if (state !== "target") return undefined;
  return { outline: "1px dashed var(--vscode-descriptionForeground)" };
}

function targetClass(state: NodeState, extra = ""): string {
  return [extra, state === "target" ? "dm-target" : ""].filter(Boolean).join(" ");
}

function firstId(bundle: DomainBundle, domainId: string): string {
  return roots(nodesIn(bundle, domainId))[0]?.id ?? "";
}

function fixturePage(requested?: string): { page: Page; domainId: string; selected: string } {
  const bundle = fixtureBundle();
  const domainId = pickDomain(bundle.domains, requested);
  return {
    page: { status: "ready", source: "fixture", bundle, detail: "" },
    domainId,
    selected: firstId(bundle, domainId),
  };
}

function openDetail(detail: { view?: string; domain?: string; path?: string }): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("cai-open", { detail }));
}

function OrgBranch({
  node,
  nodes,
  folded,
  selected,
  onSelect,
  onToggle,
}: {
  node: EntityNode;
  nodes: readonly EntityNode[];
  folded: ReadonlySet<string>;
  selected: string;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
}): ReactElement {
  const kids = childrenOf(nodes, node.id);
  const open = !folded.has(node.id);
  return (
    <li>
      <button
        type="button"
        className={targetClass(node.state, "cai-button dm-box")}
        data-state={node.state}
        style={targetStyle(node.state)}
        aria-pressed={selected === node.id}
        onClick={() => onSelect(node.id)}
      >
        <span>{node.label}</span>
        <span>{node.title}</span>
        <span className="dm-id">{node.id}</span>
        {node.retired ? <span>retired</span> : null}
      </button>
      {kids.length > 0 ? (
        <button type="button" className="cai-button" onClick={() => onToggle(node.id)}>
          {open ? `Collapse ${node.title}` : `Expand ${node.title}`}
        </button>
      ) : null}
      {open && kids.length > 0 ? (
        <ul className="cai-list dm-branch">
          {kids.map((child) => (
            <OrgBranch
              key={child.id}
              node={child}
              nodes={nodes}
              folded={folded}
              selected={selected}
              onSelect={onSelect}
              onToggle={onToggle}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/** Domain dashboards for the Domains group. */
export function View({ call, connection = "probe", initialDomainId }: ViewProps): ReactElement {
  const offline = fixturePage(initialDomainId);
  const [retry, setRetry] = useState(0);
  const [page, setPage] = useState<Page>(() =>
    connection === "offline" ? offline.page : { status: "loading", source: "live", bundle: fixtureBundle(), detail: "" },
  );
  const [domainId, setDomainId] = useState(connection === "offline" ? offline.domainId : pickDomain(offline.page.bundle.domains, initialDomainId));
  const [selected, setSelected] = useState(connection === "offline" ? offline.selected : "");
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const [query, setQuery] = useState("");
  const [panel, setPanel] = useState<Panel>("none");
  const [notice, setNotice] = useState("");
  const [addType, setAddType] = useState("");
  const [addTitle, setAddTitle] = useState("");
  const [addParent, setAddParent] = useState("");
  const [moveParent, setMoveParent] = useState("");
  const [edgeRelation, setEdgeRelation] = useState("");
  const [edgeDomain, setEdgeDomain] = useState("");
  const [edgeTarget, setEdgeTarget] = useState("");

  useEffect(() => {
    if (connection === "offline") return;
    let cancel = false;
    const run = call ?? browserCall;
    setPage((current) => ({ ...current, status: "loading", detail: "" }));
    run("GET", "/model")
      .then(async (body) => {
        const parsed = parseBundle(body);
        const id = pickDomain(parsed.domains, initialDomainId);
        const domain = parsed.domains.find((item) => item.id === id);
        let rows: unknown[] = [];
        if (domain && domain.hierarchy !== "") {
          const tree = await run("POST", "/graph/query", { name: "domain-tree", params: { domain: id } });
          rows = rowsOf(tree);
        }
        if (cancel) return;
        const bundle = withDomainNodes(parsed, id, nodesFromTree(id, rows, parsed.types, domain?.root ?? ""));
        setDomainId(id);
        setSelected(firstId(bundle, id));
        setPage({ status: "ready", source: "live", bundle, detail: "" });
      })
      .catch((error: unknown) => {
        if (cancel) return;
        if (isCaidDown(error)) {
          const next = fixturePage(initialDomainId);
          setDomainId(next.domainId);
          setSelected(next.selected);
          setPage(next.page);
          return;
        }
        setPage({ status: "error", source: "live", bundle: parseBundle({}), detail: errorText(error) });
      });
    return () => {
      cancel = true;
    };
  }, [call, connection, initialDomainId, retry]);

  useEffect(() => {
    if (connection === "offline" || page.status !== "ready" || page.source !== "live" || selected === "") return;
    let cancel = false;
    const run = call ?? browserCall;
    run("GET", `/node/${encodeURIComponent(selected)}?include_target=true`)
      .then((detail) => {
        if (cancel) return;
        setPage((current) => ({ ...current, bundle: mergeDetail(current.bundle, selected, detail) }));
      })
      .catch((error: unknown) => {
        if (cancel) return;
        if (isCaidDown(error)) {
          const next = fixturePage(initialDomainId);
          setDomainId(next.domainId);
          setSelected(next.selected);
          setPage(next.page);
          return;
        }
        setNotice(errorText(error));
      });
    return () => {
      cancel = true;
    };
  }, [call, connection, initialDomainId, page.source, page.status, selected]);

  if (page.status === "loading") return <LoadingState label={LOADING_LABEL} />;
  if (page.status === "error") {
    return (
      <ErrorState title={ERROR_TITLE} detail={page.detail || ERROR_DETAIL} onRetry={() => setRetry((value) => value + 1)} />
    );
  }
  if (page.bundle.domains.length === 0) return <EmptyState title={EMPTY_TITLE} detail={EMPTY_DETAIL} />;

  const found = page.bundle.domains.find((item) => item.id === domainId) ?? page.bundle.domains[0];
  if (!found) return <EmptyState title={EMPTY_TITLE} detail={EMPTY_DETAIL} />;
  const domain: DomainInfo = found;

  const kind = dashboardKind(domain.id);
  const nodes = nodesIn(page.bundle, domain.id);
  const current = nodes.find((node) => node.id === selected);
  const titles = domainTitles(page.bundle.domains);
  const domainTypes = page.bundle.types.filter((type) => type.domain === domain.id);
  const offers = current ? crossRelations(page.bundle.relations, page.bundle.types, current.type) : [];
  const chosenRelation = offers.find((relation) => relation.type === edgeRelation) ?? offers[0];
  const edgeDomains = chosenRelation ? targetDomainIds(chosenRelation, page.bundle.types, domain.id) : [];
  const activeEdgeDomain = edgeDomains.includes(edgeDomain) ? edgeDomain : (edgeDomains[0] ?? "");
  const edgeNodes = nodesIn(page.bundle, activeEdgeDomain);

  function showNotice(message: string): void {
    setNotice(message);
  }

  function onPickDomain(id: string): void {
    setPanel("none");
    setNotice("");
    setDomainId(id);
    if (page.source !== "live") {
      setSelected(firstId(page.bundle, id));
      return;
    }
    const next = page.bundle.domains.find((item) => item.id === id);
    if (!next) return;
    const run = call ?? browserCall;
    setPage((currentPage) => ({ ...currentPage, status: "loading", detail: "" }));
    const load = next.hierarchy === ""
      ? Promise.resolve([] as unknown[])
      : run("POST", "/graph/query", { name: "domain-tree", params: { domain: id } }).then(rowsOf);
    load
      .then((rows) => {
        setPage((currentPage) => {
          const bundle = withDomainNodes(currentPage.bundle, id, nodesFromTree(id, rows, currentPage.bundle.types, next.root));
          setSelected(firstId(bundle, id));
          return { ...currentPage, status: "ready", bundle };
        });
      })
      .catch((error: unknown) => {
        if (isCaidDown(error)) {
          const fixture = fixturePage(id);
          setDomainId(fixture.domainId);
          setSelected(fixture.selected);
          setPage(fixture.page);
          return;
        }
        setPage((currentPage) => ({ ...currentPage, status: "error", detail: errorText(error) }));
      });
  }

  function onCreate(): void {
    const title = addTitle.trim();
    const type = domainTypes.find((item) => item.name === addType);
    if (!type || title === "") {
      showNotice("Choose a type and enter a title.");
      return;
    }
    if (page.source === "live") {
      showNotice(`${NO_ROUTE} No create route exists.`);
      return;
    }
    const id = nextCoreId(type.prefix || "ENT", new Set(page.bundle.nodes.map((node) => node.id)));
    const parent = nodes.find((node) => node.id === addParent);
    const folder = parent ? folderUnder(parent, title) : `${domain.root.replace(/\/$/, "")}/${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
    const created: EntityNode = {
      id,
      domain: domain.id,
      title,
      type: type.name,
      label: type.label,
      parentId: parent?.id ?? "",
      state: "baseline",
      folder,
      expectedFolder: folder,
      body: [],
      retired: false,
    };
    setPage({ ...page, bundle: { ...page.bundle, nodes: page.bundle.nodes.concat(created) } });
    setSelected(id);
    setAddTitle("");
    setPanel("none");
    showNotice("The entity is on the fixture list.");
  }

  function onMove(): void {
    if (!current) {
      showNotice("Select an entity to move.");
      return;
    }
    if (moveParent === "" || moveParent === current.id) {
      showNotice("Choose a new parent.");
      return;
    }
    if (page.source === "live") {
      showNotice(`${NO_ROUTE} No move route exists.`);
      return;
    }
    const parent = nodes.find((node) => node.id === moveParent);
    if (!parent) return;
    const expectedFolder = folderUnder(parent, current.title);
    setPage({
      ...page,
      bundle: {
        ...page.bundle,
        nodes: page.bundle.nodes.map((node) => (node.id === current.id ? { ...node, parentId: parent.id, expectedFolder } : node)),
      },
    });
    setPanel("none");
    showNotice("The hierarchy edge now points at the new parent.");
  }

  function onMoveFolder(): void {
    if (!current || !hasDrift(current)) return;
    if (page.source === "live") {
      showNotice(`${NO_ROUTE} No note move route exists.`);
      return;
    }
    setPage({
      ...page,
      bundle: {
        ...page.bundle,
        nodes: page.bundle.nodes.map((node) => (node.id === current.id ? { ...node, folder: node.expectedFolder } : node)),
      },
    });
    showNotice("The folder now matches the hierarchy.");
  }

  function onRetire(): void {
    if (!current) {
      showNotice("Select an entity to retire.");
      return;
    }
    if (page.source === "live") {
      showNotice(`${NO_ROUTE} No delete route exists.`);
      return;
    }
    setPage({
      ...page,
      bundle: {
        ...page.bundle,
        nodes: page.bundle.nodes.map((node) => (node.id === current.id ? { ...node, retired: true } : node)),
      },
    });
    showNotice(`Retired ${current.id}: status deprecated, edges superseded.`);
  }

  function onHardDelete(): void {
    if (!current) return;
    if (page.source === "live") {
      showNotice(`${NO_ROUTE} No delete route exists.`);
      setPanel("none");
      return;
    }
    const id = current.id;
    setPage({
      ...page,
      bundle: {
        ...page.bundle,
        nodes: page.bundle.nodes.filter((node) => node.id !== id),
        links: page.bundle.links.filter((link) => link.fromId !== id && link.toId !== id),
      },
    });
    setSelected(firstId({ ...page.bundle, nodes: page.bundle.nodes.filter((node) => node.id !== id) }, domain.id));
    setPanel("none");
    showNotice(`Hard-deleted ${id} at autonomy propose.`);
  }

  function onAddEdge(): void {
    if (!current || !chosenRelation) {
      showNotice("Select a relation.");
      return;
    }
    const target = edgeTarget.trim();
    if (!CORE_ID.test(target)) {
      showNotice("Enter a core ID, for example OU-a1b2c3d4-e5f6.");
      return;
    }
    if (page.source === "live") {
      const run = call ?? browserCall;
      const state = current.state === "target" ? "target" : "baseline";
      run("PUT", `/nodes/${encodeURIComponent(current.id)}/edges`, {
        edges: [{ type: chosenRelation.type, to: target, confidence: 0.9, state }],
      })
        .then(() => showNotice("The edge is proposed."))
        .catch((error: unknown) => showNotice(errorText(error)));
      return;
    }
    const other = page.bundle.nodes.find((node) => node.id === target);
    setPage({
      ...page,
      bundle: {
        ...page.bundle,
        links: page.bundle.links.concat({
          fromId: current.id,
          fromTitle: current.title,
          fromDomain: current.domain,
          relation: chosenRelation.type,
          term: chosenRelation.term,
          toId: target,
          toTitle: other?.title ?? target,
          toDomain: other?.domain ?? activeEdgeDomain,
          state: "baseline",
        }),
      },
    });
    showNotice("The edge is on the fixture list.");
  }

  const blocked = descendantIds(nodes, current?.id ?? "");
  const moveChoices = nodes.filter((node) => node.id !== current?.id && !blocked.has(node.id));

  return (
    <div className="cai-shell dm-page">
      <h1>Domains</h1>
      {page.source === "fixture" ? <p className="cai-muted">{FIXTURE_BANNER}</p> : null}
      <nav className="dm-switch" aria-label="Domains">
        {page.bundle.domains.map((item) => (
          <button
            key={item.id}
            type="button"
            className={item.id === domain.id ? "cai-button-primary" : "cai-button"}
            aria-pressed={item.id === domain.id}
            onClick={() => onPickDomain(item.id)}
          >
            {item.title}
          </button>
        ))}
      </nav>
      <header>
        <h2>{domain.title}</h2>
        <p className="cai-muted">{domain.description}</p>
        <p className="cai-muted">
          Root folder <span className="dm-id">{domain.root}</span>
          {" · "}
          Hierarchy relation <span className="dm-id">{domain.hierarchy || "none"}</span>
        </p>
      </header>
      <div className="dm-actions">
        <button type="button" className="cai-button" onClick={() => setPanel(panel === "add" ? "none" : "add")}>Add entity</button>
        <button type="button" className="cai-button" onClick={() => setPanel(panel === "move" ? "none" : "move")}>Move under another parent</button>
        <button type="button" className="cai-button" onClick={onRetire}>Retire entity</button>
        <button type="button" className="cai-button" onClick={() => setPanel(panel === "hard" ? "none" : "hard")}>Hard delete</button>
        <button type="button" className="cai-button" onClick={() => setPanel(panel === "edge" ? "none" : "edge")}>Add cross-domain edge</button>
        <button
          type="button"
          className="cai-button"
          onClick={() => {
            showNotice(`Domain overlay file: ${domain.overlay}.`);
            openDetail({ path: domain.overlay });
          }}
        >
          Open overlay
        </button>
        <button
          type="button"
          className="cai-button"
          onClick={() => {
            showNotice(`Hub note: ${domain.hub}.`);
            openDetail({ path: domain.hub });
          }}
        >
          Open hub note
        </button>
        <button type="button" className="cai-button" aria-pressed={panel === "skill"} onClick={() => setPanel(panel === "skill" ? "none" : "skill")}>
          Show assembled domain skill
        </button>
        <button
          type="button"
          className="cai-button"
          onClick={() => {
            showNotice(`Completeness filtered to ${domain.id}.`);
            openDetail({ view: "completeness", domain: domain.id });
          }}
        >
          Open in Completeness
        </button>
      </div>
      {notice !== "" ? <p role="status">{notice}</p> : null}
      {panel === "hard" ? (
        <div>
          <p>Hard delete is an explicit action at autonomy propose.</p>
          <button type="button" className="cai-button" onClick={onHardDelete}>Confirm hard delete</button>
        </div>
      ) : null}
      {panel === "add" ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onCreate();
          }}
        >
          <div className="dm-chips">
            {domainTypes.map((type) => (
              <button key={type.name} type="button" className="cai-button" aria-pressed={addType === type.name} onClick={() => setAddType(type.name)}>
                {type.label}
              </button>
            ))}
          </div>
          <label>
            New entity title
            <input className="cai-input" aria-label="New entity title" value={addTitle} onChange={(event) => setAddTitle(event.target.value)} />
          </label>
          <div className="dm-chips">
            <button type="button" className="cai-button" aria-pressed={addParent === ""} onClick={() => setAddParent("")}>No parent</button>
            {nodes.map((node) => (
              <button key={node.id} type="button" className="cai-button" aria-pressed={addParent === node.id} onClick={() => setAddParent(node.id)}>
                {node.title}
              </button>
            ))}
          </div>
          <button type="submit" className="cai-button-primary">Create entity</button>
        </form>
      ) : null}
      {panel === "move" && current ? (
        <div>
          <p>Moving <span className="dm-id">{current.id}</span>. Choose a new parent.</p>
          <div className="dm-chips">
            {moveChoices.map((node) => (
              <button key={node.id} type="button" className="cai-button" aria-pressed={moveParent === node.id} onClick={() => setMoveParent(node.id)}>
                {node.title}
              </button>
            ))}
          </div>
          <button type="button" className="cai-button-primary" onClick={onMove}>Apply move</button>
        </div>
      ) : null}
      {panel === "edge" ? (
        <div>
          {offers.length === 0 ? (
            <button type="button" className="cai-button" onClick={() => showNotice("Handed to the IDE agent: propose_model_change.")}>
              Propose model change
            </button>
          ) : (
            <>
              <div className="dm-chips">
                {offers.map((relation) => (
                  <button
                    key={relation.type}
                    type="button"
                    className="cai-button"
                    aria-pressed={(chosenRelation?.type ?? "") === relation.type}
                    onClick={() => setEdgeRelation(relation.type)}
                  >
                    {relation.type} {relation.term}
                  </button>
                ))}
              </div>
              <div className="dm-chips">
                {edgeDomains.map((id) => (
                  <button key={id} type="button" className="cai-button" aria-pressed={activeEdgeDomain === id} onClick={() => setEdgeDomain(id)}>
                    {titles.get(id) ?? id}
                  </button>
                ))}
              </div>
              <div className="dm-chips">
                {edgeNodes.map((node) => (
                  <button key={node.id} type="button" className="cai-button" aria-pressed={edgeTarget === node.id} onClick={() => setEdgeTarget(node.id)}>
                    {node.title}
                  </button>
                ))}
              </div>
              <label>
                Target node
                <input className="cai-input" aria-label="Target node" value={edgeTarget} onChange={(event) => setEdgeTarget(event.target.value)} />
              </label>
              <button type="button" className="cai-button-primary" onClick={onAddEdge}>Add edge</button>
            </>
          )}
        </div>
      ) : null}
      {panel === "skill" ? <Skill domain={domain} /> : null}
      {nodes.length === 0 ? (
        <EmptyState title={DOMAIN_EMPTY_TITLE} detail={DOMAIN_EMPTY_DETAIL} />
      ) : kind === "org-chart" ? (
        <OrgChart
          nodes={nodes}
          links={page.bundle.links}
          domainId={domain.id}
          selected={selected}
          folded={folded}
          onSelect={setSelected}
          onToggle={(id) => {
            setFolded((currentSet) => {
              const next = new Set(currentSet);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              return next;
            });
          }}
        />
      ) : kind === "wiki" ? (
        <Wiki nodes={nodes} links={page.bundle.links} domainId={domain.id} selected={selected} query={query} onQuery={setQuery} onSelect={setSelected} />
      ) : (
        <Generic
          nodes={nodes}
          links={page.bundle.links}
          domains={page.bundle.domains}
          domainId={domain.id}
          selected={selected}
          onSelect={setSelected}
          onMoveFolder={onMoveFolder}
        />
      )}
    </div>
  );
}

function Skill({ domain }: { domain: DomainInfo }): ReactElement {
  return (
    <section aria-label="Assembled domain skill">
      <h3>Header</h3>
      <pre>{`${domain.title}\n${domain.description}`}</pre>
      <h3>Method</h3>
      <pre>{domain.hierarchy || "This domain has no hierarchy relation."}</pre>
      <h3>Overlay</h3>
      <pre>{domain.overlay}</pre>
    </section>
  );
}

function OrgChart({
  nodes,
  links,
  domainId,
  selected,
  folded,
  onSelect,
  onToggle,
}: {
  nodes: readonly EntityNode[];
  links: DomainBundle["links"];
  domainId: string;
  selected: string;
  folded: ReadonlySet<string>;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
}): ReactElement {
  const current = nodes.find((node) => node.id === selected);
  const owns = current ? assignments(links, current.id, domainId) : [];
  return (
    <div className="dm-split">
      <section className="dm-main" aria-label="Org chart" data-kind="org-chart">
        <ul className="cai-list">
          {roots(nodes).map((node) => (
            <OrgBranch key={node.id} node={node} nodes={nodes} folded={folded} selected={selected} onSelect={onSelect} onToggle={onToggle} />
          ))}
        </ul>
      </section>
      <aside className="dm-side" aria-label="Unit details">
        {current ? (
          <>
            <h3 className={targetClass(current.state)} data-state={current.state} style={targetStyle(current.state)}>{current.title}</h3>
            <p className="dm-id">{current.id}</p>
            <p className="cai-muted">{current.label}</p>
            <h3>Owns (from other domains)</h3>
            {owns.length === 0 ? <p className="cai-muted">Nothing is assigned to this element.</p> : null}
            <ul className="cai-list">
              {owns.map((link) => (
                <li key={`${link.fromId}-${link.relation}`} className="cai-row">
                  <span className="dm-id">{link.fromId}</span>
                  <span>{link.fromTitle}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="cai-muted">Select a box.</p>
        )}
      </aside>
    </div>
  );
}

function Wiki({
  nodes,
  links,
  domainId,
  selected,
  query,
  onQuery,
  onSelect,
}: {
  nodes: readonly EntityNode[];
  links: DomainBundle["links"];
  domainId: string;
  selected: string;
  query: string;
  onQuery: (value: string) => void;
  onSelect: (id: string) => void;
}): ReactElement {
  const visible = nodes.filter((node) => wikiMatch(node, query));
  const groups = groupsByType(visible);
  const current = nodes.find((node) => node.id === selected) ?? visible[0];
  const trail = current ? crumbs(nodes, current.id) : [];
  const kids = current ? childrenOf(nodes, current.id) : [];
  const related = current ? nodeLinks(links, current.id, domainId) : [];
  return (
    <div className="dm-split">
      <nav className="dm-side" aria-label="Strategy pages">
        <input className="cai-input" aria-label="Search pages" placeholder="Search pages" value={query} onChange={(event) => onQuery(event.target.value)} />
        {groups.map((group) => (
          <div key={group.type}>
            <h3>{group.label}</h3>
            <ul className="cai-list">
              {group.nodes.map((node) => (
                <li key={node.id}>
                  <button type="button" className="cai-row" aria-pressed={current?.id === node.id} onClick={() => onSelect(node.id)}>
                    {node.title}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {visible.length === 0 ? <p className="cai-muted">No page matches.</p> : null}
      </nav>
      {current ? (
        <article className="dm-main" aria-label="Page reader">
          <p>
            {trail.map((node) => (
              <span key={node.id}>
                <button type="button" className="cai-button" onClick={() => onSelect(node.id)}>{node.title}</button>
                <span aria-hidden="true"> / </span>
              </span>
            ))}
            <span>{current.title}</span>
          </p>
          <h2 className={targetClass(current.state)} data-state={current.state} style={targetStyle(current.state)}>{current.title}</h2>
          <p className="dm-id">{current.id}</p>
          <p className="cai-muted">{current.label}</p>
          {current.body.map((line) => (
            <p key={line}>{line}</p>
          ))}
          {kids.length > 0 ? (
            <>
              <h3>Pages below this one</h3>
              <div className="dm-chips">
                {kids.map((node) => (
                  <button key={node.id} type="button" className="cai-button" onClick={() => onSelect(node.id)}>{node.title}</button>
                ))}
              </div>
            </>
          ) : null}
          {related.length > 0 ? (
            <>
              <h3>Links to other domains</h3>
              <ul className="cai-list">
                {related.map((link) => {
                  const outbound = link.fromId === current.id;
                  const otherId = outbound ? link.toId : link.fromId;
                  const otherTitle = outbound ? link.toTitle : link.fromTitle;
                  return (
                    <li key={`${link.relation}-${otherId}`} className={targetClass(link.state, "cai-row")} data-state={link.state} style={targetStyle(link.state)}>
                      <span className="dm-id">{link.relation}</span>
                      <span className="dm-id">{otherId}</span>
                      <span>{otherTitle}</span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
        </article>
      ) : null}
    </div>
  );
}

function Generic({
  nodes,
  links,
  domains,
  domainId,
  selected,
  onSelect,
  onMoveFolder,
}: {
  nodes: readonly EntityNode[];
  links: DomainBundle["links"];
  domains: readonly DomainInfo[];
  domainId: string;
  selected: string;
  onSelect: (id: string) => void;
  onMoveFolder: () => void;
}): ReactElement {
  const titles = domainTitles(domains);
  const groups = linkGroups(domainId, links, titles);
  const typeGroups = groupsByType(nodes);
  return (
    <section aria-label="Domain dashboard" data-kind="generic">
      <div className="dm-split">
        <div className="dm-main">
          <div className="dm-tree-row">
            <h3>Hierarchy (graph)</h3>
            <h3>Folder tree</h3>
          </div>
          {roots(nodes).map((node) => (
            <TreeRows key={node.id} node={node} nodes={nodes} depth={0} selected={selected} onSelect={onSelect} onMoveFolder={onMoveFolder} />
          ))}
          <h3>Entities by type</h3>
          {typeGroups.map((group) => (
            <div key={group.type}>
              <p>
                <span>{group.label}</span> <span className="cai-muted">({group.nodes.length})</span>
              </p>
              <div className="dm-chips">
                {group.nodes.map((node) => (
                  <button
                    key={node.id}
                    type="button"
                    className={targetClass(node.state, "cai-button")}
                    data-state={node.state}
                    style={targetStyle(node.state)}
                    onClick={() => onSelect(node.id)}
                  >
                    <span className="dm-id">{node.id}</span> {node.title}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <aside className="dm-side" aria-label="Cross-domain links">
          <h3>Cross-domain links</h3>
          <h3>Outgoing</h3>
          {groups.outgoing.length === 0 ? <p className="cai-muted">No outgoing link.</p> : null}
          {groups.outgoing.map((group) => (
            <div key={group.title}>
              <h3>to {group.title}</h3>
              {group.links.map((link) => (
                <p key={`${link.fromId}-${link.toId}-${link.relation}`} className={targetClass(link.state)} data-state={link.state} style={targetStyle(link.state)}>
                  <span className="dm-id">{link.fromId}</span> {link.fromTitle} {link.relation} <span className="dm-id">{link.toId}</span> {link.toTitle}
                </p>
              ))}
            </div>
          ))}
          <h3>Incoming</h3>
          {groups.incoming.length === 0 ? <p className="cai-muted">No incoming link.</p> : null}
          {groups.incoming.map((group) => (
            <div key={group.title}>
              <h3>from {group.title}</h3>
              {group.links.map((link) => (
                <p key={`${link.fromId}-${link.toId}-${link.relation}`}>
                  <span className="dm-id">{link.fromId}</span> {link.fromTitle} {link.relation} <span className="dm-id">{link.toId}</span> {link.toTitle}
                </p>
              ))}
            </div>
          ))}
        </aside>
      </div>
    </section>
  );
}

function TreeRows({
  node,
  nodes,
  depth,
  selected,
  onSelect,
  onMoveFolder,
}: {
  node: EntityNode;
  nodes: readonly EntityNode[];
  depth: number;
  selected: string;
  onSelect: (id: string) => void;
  onMoveFolder: () => void;
}): ReactElement {
  const drift = hasDrift(node);
  return (
    <>
      <div className="dm-tree-row">
        <button
          type="button"
          className={targetClass(node.state, "cai-button")}
          data-state={node.state}
          style={{ ...targetStyle(node.state), marginLeft: depth * 12 }}
          aria-pressed={selected === node.id}
          onClick={() => onSelect(node.id)}
        >
          <span className="dm-id">{node.id}</span> {node.title} <span className="cai-muted">{node.label}</span>
          {node.retired ? " retired" : ""}
        </button>
        <div>
          <span className="dm-id">{node.folder}</span>
          {drift ? (
            <>
              <span className="cai-band-warn"> drift</span>
              <span className="dm-id"> {node.expectedFolder}</span>
              {selected === node.id ? (
                <button type="button" className="cai-button" onClick={onMoveFolder}>Move the folder</button>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
      {childrenOf(nodes, node.id).map((child) => (
        <TreeRows key={child.id} node={child} nodes={nodes} depth={depth + 1} selected={selected} onSelect={onSelect} onMoveFolder={onMoveFolder} />
      ))}
    </>
  );
}

export default View;
