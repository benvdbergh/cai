// Domain dashboards (FEAT-036). Layout comes from studio/src/ui/kit.
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactElement } from "react";
import { browserCall, errorText, openStudioView, openVaultNote, type CaidCall } from "./caid.ts";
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
  isRetiredStatus,
  linkGroups,
  mergeDetail,
  nextCoreId,
  nodeLinks,
  nodesFromTree,
  nodesIn,
  parseBundle,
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
import {
  Card,
  ChoiceChips,
  DataRow,
  Field,
  Id,
  Notice,
  OFFLINE_FIXTURE_LABEL,
  OfflineFixtureNotice,
  Pill,
  SectionLabel,
  Split,
  Toolbar,
} from "../../ui/kit/index.tsx";
import { ViewFrame } from "../../ui/kit/ViewFrame.tsx";
import { EmptyState } from "../../ui/states.tsx";
import { useCaidLoad, type ConnectionMode } from "../../ui/useCaidLoad.ts";

export const FIXTURE_BANNER = OFFLINE_FIXTURE_LABEL;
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
  connection?: ConnectionMode;
  initialDomainId?: string;
}

type Panel = "none" | "add" | "move" | "edge" | "hard" | "skill";

function targetStyle(state: NodeState): CSSProperties | undefined {
  if (state !== "target") return undefined;
  return { outline: "1px dashed var(--vscode-descriptionForeground)" };
}

function firstId(bundle: DomainBundle, domainId: string): string {
  return roots(nodesIn(bundle, domainId))[0]?.id ?? "";
}

function shownDomain(domains: readonly DomainInfo[], requested?: string): string {
  if (requested && domains.some((domain) => domain.id === requested)) return requested;
  return domains[0]?.id ?? "";
}

function StateMarks(props: { node: EntityNode }): ReactElement {
  return (
    <>
      {props.node.retired || isRetiredStatus(props.node.status) ? (
        <Pill tone="neutral">{props.node.status && isRetiredStatus(props.node.status) ? props.node.status : "retired"}</Pill>
      ) : null}
      {props.node.state === "target" ? <Pill tone="target">target</Pill> : null}
    </>
  );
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
        className="cai-button cai-box"
        data-state={node.state}
        style={targetStyle(node.state)}
        aria-pressed={selected === node.id}
        onClick={() => onSelect(node.id)}
      >
        <span>{node.label}</span>
        <span>{node.title}</span>
        <Id>{node.id}</Id>
        <StateMarks node={node} />
      </button>
      {kids.length > 0 ? (
        <button type="button" className="cai-button" onClick={() => onToggle(node.id)}>
          {open ? `Collapse ${node.title}` : `Expand ${node.title}`}
        </button>
      ) : null}
      {open && kids.length > 0 ? (
        <ul className="cai-list cai-branch">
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
  const fixture = useMemo(() => fixtureBundle(), []);
  const loadModel = useCallback(async (run: CaidCall) => parseBundle(await run("GET", "/model")), []);
  const loaded = useCaidLoad({
    connection,
    call,
    load: loadModel,
    fixture,
    deps: [initialDomainId],
  });
  const startId = shownDomain(fixture.domains, initialDomainId);
  const [bundle, setBundle] = useState(fixture);
  const [domainId, setDomainId] = useState(startId);
  const [selected, setSelected] = useState(connection === "offline" ? firstId(fixture, startId) : "");
  const [treeReady, setTreeReady] = useState(connection === "offline");
  const [treeError, setTreeError] = useState("");
  const [treeAttempt, setTreeAttempt] = useState(0);
  const [detailError, setDetailError] = useState("");
  const [detailAttempt, setDetailAttempt] = useState(0);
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
  const source = loaded.source;

  useEffect(() => {
    if (loaded.status !== "ready" || loaded.source !== "fixture") return;
    const id = shownDomain(loaded.data.domains, initialDomainId);
    setBundle(loaded.data);
    setDomainId(id);
    setSelected(firstId(loaded.data, id));
    setTreeError("");
    setDetailError("");
    setTreeReady(true);
  }, [initialDomainId, loaded.data, loaded.source, loaded.status]);

  useEffect(() => {
    if (loaded.status !== "ready" || loaded.source !== "live") return;
    if (loaded.data.domains.length === 0) return;
    const id = shownDomain(loaded.data.domains, initialDomainId);
    if (id !== domainId) {
      setDomainId(id);
      return;
    }
    const domain = loaded.data.domains.find((item) => item.id === id);
    if (!domain) return;
    let cancel = false;
    const run = call ?? browserCall;
    if (domain.hierarchy === "") {
      const next = withDomainNodes(loaded.data, id, []);
      setBundle(next);
      setSelected("");
      setTreeError("");
      setTreeReady(true);
      return () => {
        cancel = true;
      };
    }
    setTreeReady(false);
    setTreeError("");
    run("POST", "/graph/query", { name: "domain-tree", params: { domain: id } })
      .then((tree) => {
        if (cancel) return;
        const nodes = nodesFromTree(id, rowsOf(tree), loaded.data.types);
        const next = withDomainNodes(loaded.data, id, nodes);
        setBundle(next);
        setSelected(firstId(next, id));
        setTreeReady(true);
      })
      .catch((error: unknown) => {
        if (cancel) return;
        // Never overwrite an already-live page with fixture data on secondary query failure.
        setTreeError(errorText(error));
        setTreeReady(true);
      });
    return () => {
      cancel = true;
    };
  }, [call, domainId, initialDomainId, loaded.data, loaded.source, loaded.status, treeAttempt]);

  useEffect(() => {
    if (connection === "offline" || source !== "live" || !treeReady || selected === "") return;
    let cancel = false;
    const run = call ?? browserCall;
    setDetailError("");
    run("GET", `/node/${encodeURIComponent(selected)}?include_target=true`)
      .then((detail) => {
        if (cancel) return;
        setBundle((current) => mergeDetail(current, selected, detail));
      })
      .catch((error: unknown) => {
        if (cancel) return;
        // Keep the live page intact; surface the node detail error inline with retry.
        setDetailError(errorText(error));
      });
    return () => {
      cancel = true;
    };
  }, [call, connection, detailAttempt, selected, source, treeReady]);

  const waiting =
    loaded.status === "ready" &&
    loaded.source === "live" &&
    source === "live" &&
    loaded.data.domains.length > 0 &&
    !treeReady;

  if (loaded.status === "loading" || waiting) {
    return <ViewFrame status="loading" loading={LOADING_LABEL} />;
  }
  if (loaded.status === "error") {
    return (
      <ViewFrame
        status="error"
        loading={LOADING_LABEL}
        errorTitle={ERROR_TITLE}
        errorDetail={loaded.detail || ERROR_DETAIL}
        onRetry={loaded.reload}
      />
    );
  }
  if (treeError !== "" && source === "live") {
    return (
      <ViewFrame
        status="error"
        loading={LOADING_LABEL}
        errorTitle={ERROR_TITLE}
        errorDetail={treeError}
        onRetry={() => setTreeAttempt((value) => value + 1)}
      />
    );
  }
  if (loaded.status !== "ready" || loaded.data.domains.length === 0) {
    return (
      <ViewFrame
        status="ready"
        loading={LOADING_LABEL}
        empty
        emptyTitle={EMPTY_TITLE}
        emptyDetail={EMPTY_DETAIL}
      />
    );
  }

  const found = bundle.domains.find((item) => item.id === domainId) ?? bundle.domains[0];
  if (!found) {
    return (
      <ViewFrame
        status="ready"
        loading={LOADING_LABEL}
        empty
        emptyTitle={EMPTY_TITLE}
        emptyDetail={EMPTY_DETAIL}
      />
    );
  }
  const domain: DomainInfo = found;
  const kind = dashboardKind(domain.id);
  const nodes = nodesIn(bundle, domain.id);
  const current = nodes.find((node) => node.id === selected);
  const titles = domainTitles(bundle.domains);
  const domainTypes = bundle.types.filter((type) => type.domain === domain.id);
  const offers = current ? crossRelations(bundle.relations, bundle.types, current.type) : [];
  const chosenRelation = offers.find((relation) => relation.type === edgeRelation) ?? offers[0];
  const edgeDomains = chosenRelation ? targetDomainIds(chosenRelation, bundle.types, domain.id) : [];
  const activeEdgeDomain = edgeDomains.includes(edgeDomain) ? edgeDomain : (edgeDomains[0] ?? "");
  const edgeNodes = nodesIn(bundle, activeEdgeDomain);

  function showNotice(message: string): void {
    setNotice(message);
  }

  function onCreate(): void {
    const title = addTitle.trim();
    const type = domainTypes.find((item) => item.name === addType);
    if (!type || title === "") {
      showNotice("Choose a type and enter a title.");
      return;
    }
    if (source === "live") {
      const run = call ?? browserCall;
      const parent = nodes.find((node) => node.id === addParent);
      run("POST", "/nodes", { type: type.name, title })
        .then(async (result) => {
          const id = typeof (result as { node_id?: unknown })?.node_id === "string" ? (result as { node_id: string }).node_id : "";
          if (id === "") {
            showNotice((result as { status?: unknown })?.status === "queued" ? "The create is queued." : "caid did not return a node ID.");
            return;
          }
          if (parent && domain.hierarchy !== "") {
            await run("PUT", `/nodes/${encodeURIComponent(id)}/edges`, { edges: [{ type: domain.hierarchy, to: parent.id, confidence: 1 }] });
          }
          const folder = parent ? folderUnder(parent, title) : `${domain.root.replace(/\/$/, "")}/${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
          setBundle((currentBundle) => ({
            ...currentBundle,
            nodes: currentBundle.nodes.concat({
              id,
              domain: domain.id,
              title,
              type: type.name,
              label: type.label,
              parentId: parent?.id ?? "",
              state: "baseline",
              folder: "",
              expectedFolder: folder,
              body: [],
              retired: false,
            }),
          }));
          setSelected(id);
          setAddTitle("");
          setPanel("none");
          showNotice(`Created ${id}.`);
        })
        .catch((error: unknown) => showNotice(errorText(error)));
      return;
    }
    const id = nextCoreId(type.prefix || "ENT", new Set(bundle.nodes.map((node) => node.id)));
    const parent = nodes.find((node) => node.id === addParent);
    const folder = parent
      ? folderUnder(parent, title)
      : `${domain.root.replace(/\/$/, "")}/${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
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
    setBundle({ ...bundle, nodes: bundle.nodes.concat(created) });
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
    const parent = nodes.find((node) => node.id === moveParent);
    if (!parent) return;
    if (source === "live") {
      if (domain.hierarchy === "") {
        showNotice("This domain has no hierarchy relation.");
        return;
      }
      const run = call ?? browserCall;
      const state = current.state === "target" ? "target" : "baseline";
      const moved = current;
      run("PUT", `/nodes/${encodeURIComponent(moved.id)}/edges`, { edges: [{ type: domain.hierarchy, to: parent.id, confidence: 1, state }] })
        .then(() => {
          const expectedFolder = folderUnder(parent, moved.title);
          setBundle((currentBundle) => ({
            ...currentBundle,
            nodes: currentBundle.nodes.map((node) => (node.id === moved.id ? { ...node, parentId: parent.id, expectedFolder } : node)),
          }));
          setPanel("none");
          showNotice("The hierarchy edge now points at the new parent.");
        })
        .catch((error: unknown) => showNotice(errorText(error)));
      return;
    }
    const expectedFolder = folderUnder(parent, current.title);
    setBundle({
      ...bundle,
      nodes: bundle.nodes.map((node) => (node.id === current.id ? { ...node, parentId: parent.id, expectedFolder } : node)),
    });
    setPanel("none");
    showNotice("The hierarchy edge now points at the new parent.");
  }

  function onMoveFolder(): void {
    if (!current || !hasDrift(current)) return;
    if (source === "live") {
      showNotice(`${NO_ROUTE} No note move route exists.`);
      return;
    }
    setBundle({
      ...bundle,
      nodes: bundle.nodes.map((node) => (node.id === current.id ? { ...node, folder: node.expectedFolder } : node)),
    });
    showNotice("The folder now matches the hierarchy.");
  }

  function onRetire(): void {
    if (!current) {
      showNotice("Select an entity to retire.");
      return;
    }
    if (source === "live") {
      const run = call ?? browserCall;
      const retiring = current;
      run("POST", `/nodes/${encodeURIComponent(retiring.id)}/retire`, {})
        .then((result) => {
          if ((result as { status?: unknown })?.status === "queued") {
            showNotice("The retire is queued.");
            return;
          }
          setBundle((currentBundle) => ({
            ...currentBundle,
            nodes: currentBundle.nodes.map((node) => (node.id === retiring.id ? { ...node, retired: true } : node)),
          }));
          showNotice(`Retired ${retiring.id}: status deprecated, edges closed.`);
        })
        .catch((error: unknown) => showNotice(errorText(error)));
      return;
    }
    setBundle({
      ...bundle,
      nodes: bundle.nodes.map((node) => (node.id === current.id ? { ...node, retired: true } : node)),
    });
    showNotice(`Retired ${current.id}: status deprecated, edges superseded.`);
  }

  function onHardDelete(): void {
    if (!current) return;
    if (source === "live") {
      showNotice(`${NO_ROUTE} Hard delete has no route yet; retire the entity instead.`);
      setPanel("none");
      return;
    }
    const id = current.id;
    const nodesLeft = bundle.nodes.filter((node) => node.id !== id);
    setBundle({
      ...bundle,
      nodes: nodesLeft,
      links: bundle.links.filter((link) => link.fromId !== id && link.toId !== id),
    });
    setSelected(firstId({ ...bundle, nodes: nodesLeft }, domain.id));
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
    if (source === "live") {
      const run = call ?? browserCall;
      const state = current.state === "target" ? "target" : "baseline";
      run("PUT", `/nodes/${encodeURIComponent(current.id)}/edges`, {
        edges: [{ type: chosenRelation.type, to: target, confidence: 0.9, state }],
      })
        .then(() => showNotice("The edge is proposed."))
        .catch((error: unknown) => showNotice(errorText(error)));
      return;
    }
    const other = bundle.nodes.find((node) => node.id === target);
    setBundle({
      ...bundle,
      links: bundle.links.concat({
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
    });
    showNotice("The edge is on the fixture list.");
  }

  const blocked = descendantIds(nodes, current?.id ?? "");
  const moveChoices = nodes.filter((node) => node.id !== current?.id && !blocked.has(node.id));

  return (
    <div className="cai-shell">
      <div className="cai-page">
        {source === "fixture" ? <OfflineFixtureNotice status={false} /> : null}
        <Toolbar>
          <button type="button" className="cai-button" onClick={() => setPanel(panel === "add" ? "none" : "add")}>
            Add entity
          </button>
          <button type="button" className="cai-button" onClick={() => setPanel(panel === "move" ? "none" : "move")}>
            Move under another parent
          </button>
          <button type="button" className="cai-button" onClick={onRetire}>
            Retire entity
          </button>
          <button type="button" className="cai-button" onClick={() => setPanel(panel === "hard" ? "none" : "hard")}>
            Hard delete
          </button>
          <button type="button" className="cai-button" onClick={() => setPanel(panel === "edge" ? "none" : "edge")}>
            Add cross-domain edge
          </button>
          <button
            type="button"
            className="cai-button"
            onClick={() => {
              showNotice(`Domain overlay file: ${domain.overlay}.`);
              openVaultNote(domain.overlay);
            }}
          >
            Open overlay
          </button>
          <button
            type="button"
            className="cai-button"
            onClick={() => {
              showNotice(`Hub note: ${domain.hub}.`);
              if (domain.hub !== "") openVaultNote(domain.hub);
            }}
          >
            Open hub note
          </button>
          <button
            type="button"
            className="cai-button"
            aria-pressed={panel === "skill"}
            onClick={() => setPanel(panel === "skill" ? "none" : "skill")}
          >
            Show assembled domain skill
          </button>
          <button
            type="button"
            className="cai-button"
            onClick={() => {
              showNotice(`Completeness filtered to ${domain.id}.`);
              openStudioView("completeness", domain.id);
            }}
          >
            Open in Completeness
          </button>
        </Toolbar>
        {detailError !== "" ? (
          <Notice tone="warn">
            {`Could not load node details: ${detailError} `}
            <button
              type="button"
              className="cai-button"
              onClick={() => setDetailAttempt((value) => value + 1)}
            >
              Retry
            </button>
          </Notice>
        ) : null}
        {notice !== "" ? <Notice tone="info">{notice}</Notice> : null}
        {panel === "hard" ? (
          <Card>
            <SectionLabel>Hard delete</SectionLabel>
            <p>Hard delete is an explicit action at autonomy propose.</p>
            <button type="button" className="cai-button" onClick={onHardDelete}>
              Confirm hard delete
            </button>
          </Card>
        ) : null}
        {panel === "add" ? (
          <Card>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                onCreate();
              }}
            >
              <ChoiceChips
                label="Type"
                value={addType}
                onChange={setAddType}
                options={domainTypes.map((type) => ({ id: type.name, label: type.label }))}
              />
              <Field label="New entity title">
                <input
                  className="cai-input"
                  aria-label="New entity title"
                  value={addTitle}
                  onChange={(event) => setAddTitle(event.target.value)}
                />
              </Field>
              <ChoiceChips
                label="Parent"
                value={addParent}
                onChange={setAddParent}
                options={[{ id: "", label: "No parent" }].concat(nodes.map((node) => ({ id: node.id, label: node.title })))}
              />
              <button type="submit" className="cai-button-primary">
                Create entity
              </button>
            </form>
          </Card>
        ) : null}
        {panel === "move" && current ? (
          <Card>
            <SectionLabel>Move</SectionLabel>
            <p>
              Moving <Id>{current.id}</Id>. Choose a new parent.
            </p>
            <ChoiceChips
              label="New parent"
              value={moveParent}
              onChange={setMoveParent}
              options={moveChoices.map((node) => ({ id: node.id, label: node.title }))}
            />
            <button type="button" className="cai-button-primary" onClick={onMove}>
              Apply move
            </button>
          </Card>
        ) : null}
        {panel === "edge" ? (
          <Card>
            <SectionLabel>Cross-domain edge</SectionLabel>
            {offers.length === 0 ? (
              <button type="button" className="cai-button" onClick={() => showNotice("Handed to the IDE agent: propose_model_change.")}>
                Propose model change
              </button>
            ) : (
              <>
                <ChoiceChips
                  label="Relation"
                  value={chosenRelation?.type ?? ""}
                  onChange={setEdgeRelation}
                  options={offers.map((relation) => ({ id: relation.type, label: `${relation.type} ${relation.term}` }))}
                />
                <ChoiceChips
                  label="Domain"
                  value={activeEdgeDomain}
                  onChange={setEdgeDomain}
                  options={edgeDomains.map((id) => ({ id, label: titles.get(id) ?? id }))}
                />
                <ChoiceChips
                  label="Node"
                  value={edgeTarget}
                  onChange={setEdgeTarget}
                  options={edgeNodes.map((node) => ({ id: node.id, label: node.title }))}
                />
                <Field label="Target node">
                  <input
                    className="cai-input"
                    aria-label="Target node"
                    value={edgeTarget}
                    onChange={(event) => setEdgeTarget(event.target.value)}
                  />
                </Field>
                <button type="button" className="cai-button-primary" onClick={onAddEdge}>
                  Add edge
                </button>
              </>
            )}
          </Card>
        ) : null}
        {panel === "skill" ? (
          <Card>
            <Skill domain={domain} />
          </Card>
        ) : null}
        {nodes.length === 0 ? (
          <EmptyState title={DOMAIN_EMPTY_TITLE} detail={DOMAIN_EMPTY_DETAIL} />
        ) : kind === "org-chart" ? (
          <OrgChart
            nodes={nodes}
            links={bundle.links}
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
          <Wiki
            nodes={nodes}
            links={bundle.links}
            domainId={domain.id}
            selected={selected}
            query={query}
            onQuery={setQuery}
            onSelect={setSelected}
          />
        ) : (
          <Generic
            nodes={nodes}
            links={bundle.links}
            domains={bundle.domains}
            domainId={domain.id}
            selected={selected}
            onSelect={setSelected}
            onMoveFolder={onMoveFolder}
          />
        )}
      </div>
    </div>
  );
}

function Skill({ domain }: { domain: DomainInfo }): ReactElement {
  return (
    <section aria-label="Assembled domain skill">
      <SectionLabel as="h3">Header</SectionLabel>
      <pre>{`${domain.title}\n${domain.description}`}</pre>
      <SectionLabel as="h3">Method</SectionLabel>
      <pre>{domain.hierarchy || "This domain has no hierarchy relation."}</pre>
      <SectionLabel as="h3">Overlay</SectionLabel>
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
    <Split
      main={
        <Card>
          <section aria-label="Org chart" data-kind="org-chart">
            <ul className="cai-list">
              {roots(nodes).map((node) => (
                <OrgBranch
                  key={node.id}
                  node={node}
                  nodes={nodes}
                  folded={folded}
                  selected={selected}
                  onSelect={onSelect}
                  onToggle={onToggle}
                />
              ))}
            </ul>
          </section>
        </Card>
      }
      side={
        <Card>
          <aside aria-label="Unit details">
            {current ? (
              <>
                <h3 data-state={current.state} style={targetStyle(current.state)}>
                  {current.title}
                </h3>
                <p>
                  <Id>{current.id}</Id>
                </p>
                <p className="cai-muted">{current.label}</p>
                <SectionLabel as="h3">Owns (from other domains)</SectionLabel>
                {owns.length === 0 ? <p className="cai-muted">Nothing is assigned to this element.</p> : null}
                <ul className="cai-list">
                  {owns.map((link) => (
                    <li key={`${link.fromId}-${link.relation}`} className="cai-row">
                      <Id>{link.fromId}</Id>
                      <span>{link.fromTitle}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="cai-muted">Select a box.</p>
            )}
          </aside>
        </Card>
      }
    />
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
    <Split
      sideFirst
      side={
        <Card>
          <nav aria-label="Strategy pages">
            <input
              className="cai-input"
              aria-label="Search pages"
              placeholder="Search pages"
              value={query}
              onChange={(event) => onQuery(event.target.value)}
            />
            {groups.map((group) => (
              <div key={group.type}>
                <SectionLabel as="h3">{group.label}</SectionLabel>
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
        </Card>
      }
      main={
        current ? (
          <Card>
            <article aria-label="Page reader">
              <p>
                {trail.map((node) => (
                  <span key={node.id}>
                    <button type="button" className="cai-button" onClick={() => onSelect(node.id)}>
                      {node.title}
                    </button>
                    <span aria-hidden="true"> / </span>
                  </span>
                ))}
                <span>{current.title}</span>
              </p>
              <h2 data-state={current.state} style={targetStyle(current.state)}>
                {current.title}
              </h2>
              <p>
                <Id>{current.id}</Id>
              </p>
              <p className="cai-muted">{current.label}</p>
              <StateMarks node={current} />
              {current.body.map((line) => (
                <p key={line}>{line}</p>
              ))}
              {kids.length > 0 ? (
                <>
                  <SectionLabel as="h3">Pages below this one</SectionLabel>
                  <div className="cai-toolbar">
                    {kids.map((node) => (
                      <button key={node.id} type="button" className="cai-button" onClick={() => onSelect(node.id)}>
                        {node.title}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
              {related.length > 0 ? (
                <>
                  <SectionLabel as="h3">Links to other domains</SectionLabel>
                  <ul className="cai-list">
                    {related.map((link) => {
                      const outbound = link.fromId === current.id;
                      const otherId = outbound ? link.toId : link.fromId;
                      const otherTitle = outbound ? link.toTitle : link.fromTitle;
                      return (
                        <li
                          key={`${link.relation}-${otherId}`}
                          className="cai-row"
                          data-state={link.state}
                          style={targetStyle(link.state)}
                        >
                          <Id>{link.relation}</Id>
                          <Id>{otherId}</Id>
                          <span>{otherTitle}</span>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : null}
            </article>
          </Card>
        ) : null
      }
    />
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
      <Split
        main={
          <Card>
            <DataRow>
              <SectionLabel as="h3">Hierarchy (graph)</SectionLabel>
              <SectionLabel as="h3">Folder tree</SectionLabel>
            </DataRow>
            {roots(nodes).map((node) => (
              <TreeRows
                key={node.id}
                node={node}
                nodes={nodes}
                depth={0}
                selected={selected}
                onSelect={onSelect}
                onMoveFolder={onMoveFolder}
              />
            ))}
            <SectionLabel as="h3">Entities by type</SectionLabel>
            {typeGroups.map((group) => (
              <div key={group.type}>
                <p>
                  <span>{group.label}</span> <span className="cai-muted">({group.nodes.length})</span>
                </p>
                <div className="cai-toolbar">
                  {group.nodes.map((node) => (
                    <button
                      key={node.id}
                      type="button"
                      className="cai-button"
                      data-state={node.state}
                      style={targetStyle(node.state)}
                      onClick={() => onSelect(node.id)}
                    >
                      <Id>{node.id}</Id> {node.title}
                      <StateMarks node={node} />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </Card>
        }
        side={
          <Card>
            <aside aria-label="Cross-domain links">
              <SectionLabel as="h3">Cross-domain links</SectionLabel>
              <SectionLabel as="h3">Outgoing</SectionLabel>
              {groups.outgoing.length === 0 ? <p className="cai-muted">No outgoing link.</p> : null}
              {groups.outgoing.map((group) => (
                <div key={group.title}>
                  <SectionLabel as="h3">to {group.title}</SectionLabel>
                  {group.links.map((link) => (
                    <p key={`${link.fromId}-${link.toId}-${link.relation}`} data-state={link.state} style={targetStyle(link.state)}>
                      <Id>{link.fromId}</Id> {link.fromTitle} {link.relation} <Id>{link.toId}</Id> {link.toTitle}
                    </p>
                  ))}
                </div>
              ))}
              <SectionLabel as="h3">Incoming</SectionLabel>
              {groups.incoming.length === 0 ? <p className="cai-muted">No incoming link.</p> : null}
              {groups.incoming.map((group) => (
                <div key={group.title}>
                  <SectionLabel as="h3">from {group.title}</SectionLabel>
                  {group.links.map((link) => (
                    <p key={`${link.fromId}-${link.toId}-${link.relation}`}>
                      <Id>{link.fromId}</Id> {link.fromTitle} {link.relation} <Id>{link.toId}</Id> {link.toTitle}
                    </p>
                  ))}
                </div>
              ))}
            </aside>
          </Card>
        }
      />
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
    <div className={depth > 0 ? "cai-branch" : undefined}>
      <DataRow selected={selected === node.id}>
        <button
          type="button"
          className="cai-button"
          data-state={node.state}
          style={targetStyle(node.state)}
          aria-pressed={selected === node.id}
          onClick={() => onSelect(node.id)}
        >
          <Id>{node.id}</Id> {node.title} <span className="cai-muted">{node.label}</span>
          <StateMarks node={node} />
        </button>
        <div>
          <Id>{node.folder}</Id>
          {drift ? (
            <>
              <Pill tone="warn">drift</Pill>
              <Id>{node.expectedFolder}</Id>
              {selected === node.id ? (
                <button type="button" className="cai-button" onClick={onMoveFolder}>
                  Move the folder
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      </DataRow>
      {childrenOf(nodes, node.id).map((child) => (
        <TreeRows
          key={child.id}
          node={child}
          nodes={nodes}
          depth={depth + 1}
          selected={selected}
          onSelect={onSelect}
          onMoveFolder={onMoveFolder}
        />
      ))}
    </div>
  );
}

export default View;
