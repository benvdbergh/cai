# Deep Research Report: Configurable views and dashboards on the CAI graph

**Research Query:** Is there an existing tool that gives Grafana-like dashboards and modular graph views (org chart, process canvas, entity-centric dashboards for a product, a team or a facility) on top of a graph database? Can CAI use it, or must CAI build its own library of standard view components?
**Date:** 2026-12-15
**Duration:** about 25 minutes
**Sources Consulted:** about 110 external sources (52 cited), 7 local files, 1 graph read
**Research Branches:** 4 parallel branches, 1 analysis branch, 1 gap-fill cycle
**Status:** input for a decision. This report changes no blueprint statement. Section 9 lists the proposed changes.

---

## Executive Summary

Build the view library. Do not adopt a dashboard platform. No existing platform runs inside a VS Code webview without a server, reads named Cypher templates, and draws hierarchies, nested boxes and process flows. Each candidate fails on at least one of these points:

- **Grafana** needs a running Grafana server. Its React library, Scenes, depends on that server and is "not for external apps" [3][4][5]. Its Node Graph panel draws service graphs with layered, force or grid layouts. It has no nested boxes and shows 200 nodes by default [1][2].
- **Perses** (Apache-2.0) is the only platform with panels that embed in a React app without a server [6]. Its docs say "React 19 is not supported yet" [6]. Its Canvas panel is a metric diagram with threshold colors. Dagre layouts for that panel are still in an open pull request [8][9].
- **NeoDash** had the best feature fit: Cypher reports, graph, treemap, sunburst and parameter selectors. Neo4j archived it in August 2025 [10][11]. Its successor is a closed Neo4j product [12].

The ideas are available, even though the platforms do not fit. CAI can copy five proven patterns:

1. **Dashboard spec:** Grafana schema v2 and Perses. Each object has a `kind` and a `spec`. A map holds the panels. A separate grid layout points to the panels. Variables are typed [43][45][46].
2. **Traversal template:** Ardoq. A viewpoint starts at one element type and follows relation types hop by hop. "One viewpoint can generate many different views based on the selected context component" [13].
3. **Entity page:** LeanIX, Ardoq and Backstage. Cards are chosen by entity type. One global filter scopes all widgets [16][19][50].
4. **Style rules:** Neo4j Bloom, Memgraph GSS and Linkurious. Ordered rules map a type or property selector to a style [23][25][26].
5. **Nesting as containment:** Ardoq, LeanIX, yFiles and process landscapes. Composition draws as a box in a box. Flow orders siblings from left to right [15][18][27][28].

**Key Findings:**

1. No dashboard platform fits the CAI constraints. Perses is the nearest match, but React 19 and its time-series focus block it (section 1).
2. React Flow (MIT) with ELK.js gives the layouts that CAI needs:
   - nested boxes in one pass (`INCLUDE_CHILDREN`);
   - fixed, ordered columns (partitioning);
   - layered left-to-right flows.

   ECharts 6 covers the matrix, heatmap and KPI tiles [29][33][34][39].
3. The neutral relation vocabulary of CAI can drive the views. Composition and aggregation draw as nesting. Triggering and flow draw as order. Assignment draws as attached items. The engine can then propose a default view without a company fact (section 5).
4. The `cai-vault` model supports a product dashboard today. The `stackfleet` product (`PRD-cd8daa22-321f`) has 30 edges to 9 types. The model does not support a process canvas, a full team dashboard or a facility dashboard yet. It has no process-to-process relation, no relation for `Role` and no facility type (section 6).
5. The Studio selects the org chart and the wiki view by hard-coded domain IDs. This conflicts with Principle 1 (section 8).

**Strategic Recommendation:** Build a small library of generic **view kinds** (the term 01 already uses) on React Flow, ELK.js and ECharts. Bind each view kind to workspace types through the relation vocabulary, not through domain IDs. Add one declarative **dashboard** file next to the viewpoint file. Shape it like Perses or Grafana v2: panels, grid layout and typed variables, with a `subject` variable for entity dashboards. Each panel references a viewpoint or a named query template. Start with the hierarchy, flow canvas, matrix, table, KPI tile and entity card view kinds.

---

## Table of Contents

1. [Dashboard platforms on graph data](#1-dashboard-platforms-on-graph-data)
2. [How EA and graph tools define reusable views](#2-how-ea-and-graph-tools-define-reusable-views)
3. [Rendering libraries for targeted graph views](#3-rendering-libraries-for-targeted-graph-views)
4. [Declarative dashboard specifications](#4-declarative-dashboard-specifications)
5. [Proposed architecture for CAI](#5-proposed-architecture-for-cai)
6. [Worked examples on cai-vault data](#6-worked-examples-on-cai-vault-data)
7. [Options matrix](#7-options-matrix)
8. [Drift found during the research](#8-drift-found-during-the-research)
9. [Proposed blueprint changes and next steps](#9-proposed-blueprint-changes-and-next-steps)

---

## 1. Dashboard platforms on graph data

**Confidence:** HIGH for Grafana, Scenes, Perses and NeoDash (primary docs, verified in a gap-fill cycle). MEDIUM for Superset, Metabase, Evidence and Observable (licenses and hosting model verified, graph features from background knowledge).

### Grafana

The Node Graph panel needs an edges frame with `id`, `source` and `target`. An optional nodes frame adds `title`, `subtitle`, `mainstat`, `color` and `icon` [1]. The layout options are `layered`, `force` and `grid` [2]. The layered layout is slow above 500 nodes. The panel shows 200 nodes by default and hides the rest behind markers [1]. The panel has no compound nodes, so it cannot draw a parent process around its children.

Grafana Scenes is the React library for dashboards. It "relies on the Grafana runtime" and is meant for Grafana app plugins [3]. Its peer dependencies include `@grafana/runtime` and `@grafana/ui` [5]. The maintainers state that Scenes is not for external apps [4]. A CAI integration would need a local Grafana server, an iframe in the webview and a data source that calls caid. The Grafana core is AGPL.

### Perses

Perses publishes `@perses-dev/dashboards`, `@perses-dev/plugin-system` and `@perses-dev/components` for use in another React app [6]. The host supplies a datasource API and wraps a `<Panel>` in about six providers, one of which is a `TimeRangeProvider` [6]. The install guide says "React 19 is not supported yet" and pins `react@18` [6]. Version 0.55 (October 2026) changed the plugin runtime to ESM Module Federation. Hosts must now register shared modules before they render [7].

The new Canvas panel draws nodes and edges. It has a manual mode and a mode that builds the graph from query results [8]. It colors and sizes items from the last value of a metric series. An open pull request adds dagre top-down and left-right layouts, status badges and node menus [9]. Perses has no tree, treemap or org-chart panel.

### NeoDash and Neo4j Dashboards

NeoDash is Apache-2.0. Each report holds one Cypher query and a visual type. Parameter-select reports set `$neodash_` variables for other reports [48]. The README says "This project is no longer maintained, use at your own risk" [10]. Neo4j archived the repository in August 2025 and stopped security patches [11]. Neo4j Dashboards is the successor. It runs in Neo4j Desktop, the Aura Console and Enterprise Studio [12]. Users report missing features against NeoDash 2.4, for example treemaps [11].

### Other platforms

Superset and Metabase are server applications for tabular data. Evidence and Observable Framework build static sites from SQL and Markdown. They are not components for embedding. None of them has a native graph or nesting layout. Ladybug Explorer is a separate server application for ad hoc queries.

### Data discrepancies

- **Perses and React 19:** branch 1 said React 19 support was "in beta". The current embedding guide says it is not supported. Resolution: use the guide [6].

---

## 2. How EA and graph tools define reusable views

**Confidence:** HIGH (vendor documentation for nine tools). MEDIUM for the Bizzdesign dashboard editor and Essential EA internals.

Most tools split a view into four parts: a query template, style rules, a layout from a fixed list, and overlays at run time.

| Tool | What the user configures | Layout catalog | Entity page |
|---|---|---|---|
| Ardoq | Viewpoint: start types, then relation types hop by hop, filters for each step, required paths, all descendants [13]. Perspective: filter, group-by, conditional colors. Dashboard: charts that read saved reports [14]. | Block diagram, dependency map, matrix, capability map, heat map | Component Overview Page [16] |
| SAP LeanIX | Report: base type, filters, color "View", clustering by relation (1–3 levels), axes, timeline [17][18]. Dashboard: panels with one global filter [19]. | Landscape, matrix, roadmap, diagram | Fact sheet with sections set in the metamodel |
| Bizzdesign Horizzon | Templated view: up to 4 blocks of related types for one selected object [20]. Overlays: color, label, chart from a property or a relation path [21]. | Modelled views, templated views, generated spring layout, charts | Inspect page with templated views |
| Archi / ArchiMate | Viewpoint: stakeholders, concerns, allowed element and relation types [22]. Archi greys out the elements that do not conform. | Manual diagram | None |
| Neo4j Bloom | Perspective: categories (label to color, icon, caption), rule-based styles, parameterized search phrases, scene actions [23][24] | Force, hierarchical | Inspector panel only |
| Memgraph Lab | Graph Style Script: `@NodeStyle`, `@EdgeStyle`, `@ViewStyle` with predicates. The later rule wins [25]. | Force, tree, map | None |
| Linkurious | JSON style rules with index, item type, selector and style. Typed saved queries [26]. | Force, hierarchical | None |
| yFiles | Template designer per label. The SDK turns a relation into nesting or swimlanes [27]. | Hierarchic, organic, tree, nested groups, swimlanes | SDK pattern only |
| Essential EA | Portals with fixed views. One "Summary" view per type. | Summaries, trees, landscapes, dashboards | Summary view per type |

### Patterns to copy

1. **Split the template from the instance.** Store a traversal recipe and bind it to a start node at run time. One template then serves every product, team or facility [13][20][24].
2. **Define the traversal by type.** Each hop names a relation type, a direction, a target type and an optional filter [13].
3. **Keep data, style, layout and overlay apart.** A user can change colors without a change to the query [13][17][21].
4. **Write styles as ordered rules.** Use a selector on type or property and a style. Document one priority rule [23][25][26].
5. **Draw composition as nesting.** Parent boxes contain children. Flow edges or an order field place siblings from left to right [15][18][27][28].
6. **Configure the entity page per type.** Show the key fields, a relation summary and the viewpoints that contain the node [16].
7. **Use one global filter on a dashboard.** One dashboard then serves many teams without copies [19].
8. **Use typed parameters with suggestions.** A parameter is "a node of type X", with suggestions from a query [24][48].

### Data discrepancies

- **"Viewpoint" has three meanings.** In ArchiMate it is a whitelist of types [22]. In Ardoq it is a traversal template [13]. In Bizzdesign it is an overlay [21]. CAI already defines viewpoint in 03 § Terminology. Keep that term and do not import a fourth meaning.
- **Data source for dashboard widgets.** Ardoq charts read tabular reports, not viewpoints [14]. LeanIX dashboards embed reports and diagrams directly [19]. Resolution for CAI: let a panel reference a viewpoint or a named query.

---

## 3. Rendering libraries for targeted graph views

**Confidence:** HIGH for nesting, layouts, licenses and versions (primary docs and npm). MEDIUM for performance ranges (one vendor benchmark).

| Library | Nested nodes | Layouts | Editing | React 19 | License | Activity |
|---|---|---|---|---|---|---|
| React Flow 13 [29][31] | Yes, `parentId` groups | None built in. Use ELK. Dagre cannot lay out sub flows [30]. | Strong. Helper lines are Pro [32]. | Native | MIT | Very active |
| ELK.js 0.12 [33][34][35] | Yes, `INCLUDE_CHILDREN` | Layered with partitions and ports, mrtree, radial, stress, box | Layout only | Headless, Web Worker | EPL-2.0 or GPL-3.0 | Active |
| Cytoscape.js [36] | Yes, `data.parent` | Built in, plus ELK and fCoSE | Drag; edges through extensions | Needs a wrapper | MIT | Active |
| AntV G6 5 [37] | Yes, combos | Dagre, dendrogram, compact box, force | Behaviors | Extension for React nodes | MIT | Active |
| Apache ECharts 6 [39] | Treemap and sunburst only | Tree, treemap, sunburst, graph, matrix | No | Wrapper | Apache-2.0 | Active |
| maxGraph [40] | Yes, groups and swimlanes | Hierarchical, tree, swimlane | Full, with undo | Imperative | Apache-2.0 | Active, before 1.0 |
| JointJS / JointJS+ [41] | Yes | Directed graph | Undo and snaplines in JointJS+ | New React API | MPL-2.0 / $3,490 per developer | Active |
| d3-org-chart [42] | No | Org tree | Expand only | Imperative | MIT | Inactive since 2023 |

### Key data points

| Metric | Value | Source |
|---|---|---|
| First draw, 5,000 nodes and 15,000 edges, ECharts 6.1 | 236 ms, 368 kB gzip | [38] |
| First draw, same graph, G6 5.1 | 1,502 ms, 391 kB gzip | [38] |
| elkjs bundle size | about 1.57 MB raw | [35] |
| Grafana Node Graph visible node limit | 200 by default | [1] |

### Pairing for each view kind

| View kind | Library | Configuration |
|---|---|---|
| Hierarchy (org chart, tree) | React Flow + ELK `mrtree` or layered DOWN | Custom React node cards show attached items, for example roles |
| Flow canvas (process canvas) | React Flow + ELK layered RIGHT | `INCLUDE_CHILDREN` draws the parent box. Partitions make one column per stage [33][34]. |
| Nested landscape (capability map) | React Flow groups + ELK `box` or `rectpacking` | ECharts treemap for a read-only tile |
| Layered columns | React Flow + ELK layered with partitions | One partition per domain or element group |
| Matrix, heatmap | ECharts 6 matrix or heatmap | No graph library needed |
| KPI tile, chart | ECharts | Bar, pie, sunburst, gauge |
| Editable diagram | React Flow | Save the moved positions only, as FEAT-037 requires |

### Data discrepancies

- **ELK license:** elkjs is EPL-2.0 or GPL-3.0, not MIT [35]. EPL-2.0 usually allows bundling in an extension. Let the legal owner confirm this before release.
- **Benchmark source:** AntV published the benchmark [38]. It used software WebGL on one machine. Use it as an indication only.

---

## 4. Declarative dashboard specifications

**Confidence:** HIGH for Grafana, Perses, NeoDash, Evidence and Backstage (fetched sources). MEDIUM for Vega-Lite and react-grid-layout (background knowledge).

| Format | Structure | Lesson for CAI |
|---|---|---|
| Grafana schema v2 [43] | `elements` (panels by name), `layout` (grid, rows, tabs) that refers to elements, `variables`. Each object has `kind` and `spec`. | Keep panel definitions apart from the layout |
| Grafana classic [44] | Panel: `targets`, ordered `transformations`, `fieldConfig` defaults and overrides, `gridPos`. Chained variables come from text in the query. | Use a 24-column grid. Do not infer chains from query text. |
| Perses [45][46][47] | YAML: `variables`, `panels` map, `layouts` with `$ref`. Typed `ListVariable` and `TextVariable`. CUE schemas. | Copy the shape. Reject unknown fields, which Perses misses outside plugins [47]. |
| NeoDash [48] | Reports with raw Cypher, a type and a label-to-property `selection`. Select reports set global `$neodash_` parameters. | Copy "node of type X" variables. Do not store raw Cypher. Do not use one global namespace. |
| Evidence [49] | Named SQL blocks. Components refer to a query by name and map columns. | Refer to queries by name |
| Vega-Lite [52] | `data`, `transform`, `mark`, `encoding` with field and type | Map query columns to visual channels |
| Backstage [50][51] | Entity page per kind. Cards with a declarative entity `filter`. | Show a card only for the subject types it supports |

### Patterns to adopt

1. Give every object a `kind` and a `spec`, with a short form for hand-written YAML.
2. Put panels in a map keyed by ID. Put positions (`x`, `y`, `w`, `h`) in a separate layout.
3. Let a panel reference a viewpoint or a named query template with typed parameters. Never store query text.
4. Declare variables at the top of the file with a type, a source and a default. Declare dependencies with `depends_on`.
5. Store only defaults in the file. Load options at run time.
6. Version the file format, for example `cai/dashboard/v1`. Leave edit history to Git.
7. Validate the full document. Check that panels, templates, parameters and variables resolve.

---

## 5. Proposed architecture for CAI

**Confidence:** MEDIUM. This section is synthesis. It applies sections 1 to 4 to the blueprint constraints.

### Three layers

```mermaid
flowchart LR
  subgraph engine [Engine: mechanism]
    VK[View kinds<br/>hierarchy, flow canvas, landscape,<br/>matrix, table, KPI, entity card]
    QT[Named query templates<br/>neighborhood, hierarchy, sequence,<br/>matrix, count by]
    DB[Default bindings<br/>from relation vocabulary]
  end
  subgraph workspace [Workspace: model]
    VP[Viewpoints<br/>model/viewpoints]
    DS[Dashboards<br/>model/dashboards]
    TY[Types and relations]
  end
  DB --> DS
  TY --> DB
  VP --> DS
  DS --> VK
  DS --> QT
```

1. **View kinds (engine).** Each view kind is a React component with a neutral data contract. A view kind never names a domain or a type. For example, the hierarchy view kind takes nodes, one composition relation for the tree, and optional attached items.
2. **Bindings (workspace).** A binding maps the slots of a view kind to workspace types and relations. The engine proposes a default binding from the relation vocabulary:
   - composition or aggregation: nesting or tree;
   - triggering or flow: left-to-right order;
   - assignment: attached items on a card;
   - realization, serving, association: edges between columns.
3. **Dashboards (workspace).** A dashboard is a YAML file with panels, a grid layout and typed variables. A domain dashboard is a generated default dashboard for one domain. An entity dashboard has a `subject` variable of one type.

This design keeps Principle 1. The engine ships the view kinds and the binding rules. The workspace supplies the types, relations and dashboards. A new workspace gets useful default views from its relation vocabulary, without code.

### Relation to the current blueprint

- **Viewpoints stay.** A viewpoint answers one stakeholder question with one layout (03 § Viewpoint definition). A panel can embed a viewpoint by ID. The six viewpoint layouts become the first view kinds.
- **D33 stays.** Domain dashboards are not viewpoints. They become generated dashboard specs, and the Studio renders them with the same view kinds.
- **Named queries stay.** Panels reference viewpoints or catalog templates. The traversal of a viewpoint scope (types, relations, depth) is already an Ardoq-style traversal [13].

### Dashboard file (illustration only)

```yaml
apiVersion: cai/dashboard/v1
id: product-overview
title: Product overview
subject: product                 # entity dashboard: opens from a Product node
variables:
  product: { kind: node, type: Product, label: Product }
panels:
  card:      { view: entity-card, query: { template: node, params: { id: $product } } }
  projects:  { view: kpi, query: { template: count-neighbors, params: { start: $product, relation: PROJECT_USES_PRODUCT } } }
  customers: { view: table, query: { template: neighborhood, params: { start: $product, relations: [PROJECT_USES_PRODUCT, PROJECT_FOR_CUSTOMER], depth: 2 } } }
  delivery:  { view: flow-canvas, query: { viewpoint: value-stream-of-product }, params: { product: $product } }
  feedback:  { view: matrix, query: { template: matrix, params: { start: $product, rows: Assessment, columns: variant } } }
layout:
  - { panel: card,      x: 0,  y: 0, w: 8,  h: 6 }
  - { panel: projects,  x: 8,  y: 0, w: 4,  h: 3 }
  - { panel: customers, x: 12, y: 0, w: 12, h: 6 }
  - { panel: delivery,  x: 0,  y: 6, w: 24, h: 10 }
  - { panel: feedback,  x: 0,  y: 16, w: 12, h: 8 }
```

---

## 6. Worked examples on cai-vault data

**Confidence:** HIGH. The data comes from `cai-vault/model/*.yaml` and a `get_node` read on 2026-12-15.

### Product dashboard: works today

`stackfleet` (`PRD-cd8daa22-321f`) has these neighbors in the graph:

| Panel | Relation | Count | Example node |
|---|---|---|---|
| Owner | `PRODUCT_OWNED_BY` | 1 | `ORG-6c849862-1f01` ABU - Automation Business Unit |
| Strategy | `SUPPORTS` | 1 | `STO-e0ab0005-4e05` ABU business segment |
| Value stream | `PROCESS_DELIVERS` | 1 | `VST-29c83948-c3e4` Offer and operate software products |
| Applications | `IMPLEMENTED_ON` | 1 | `APP-3499caf7-f306` stackportal (C4 System) |
| Customer projects | `PROJECT_USES_PRODUCT` | 8 | `PRJ-53e17582-9e66` Inditex Zaragoza (16708) |
| Segment | `SEGMENT_AGGREGATES` | 1 | `SEG-6b0d83e1-dde5` stackFleet warehouse fleet ICP |
| Assessments | `ASSESSES` | 6 | `ASM-9016c479-c5dc` Inditex feedback |
| Contracts | `CONTRACT_PART_OF_PRODUCT` | 2 | `CTR-c484dadd-72f3` stackFleet product licence |
| Deliverables | `DELIVERABLE_FOR` | 9 | `DLV-7e874549-213b` stackFleet GTM plan 2026 |

The node has no `ProductCapability` and no `Requirement` edges. A completeness panel on the dashboard can show these gaps. This matches job 6 (keep quality visible).

### Team dashboard: partly supported

An `OrgUnit` reaches these items today:

- child units (`REPORTS_TO`);
- owned products (`PRODUCT_OWNED_BY`, inverse);
- requirements (`REQUIRED_BY`);
- feedback (`FEEDBACK_FROM`);
- contracts (`CONTRACT_WITH`).

The second hop through the owned products adds everything in the product dashboard. The model has three gaps:

- `Role` has no relation in `relations.yaml`, so an org chart cannot attach roles to units.
- No relation assigns an `OrgUnit` to a `BusinessProcess` or an `Application`.
- No person type exists. This is correct for v1, because the core has no owner fields.

### Process canvas: needs model changes

The processes domain has no `hierarchy_relation`. The only process relations are `PROCESS_REALIZES_VALUE_STREAM` and `PROCESS_ACCESSES_CONTRACT`. The canvas needs three model items:

1. A composition relation from `BusinessProcess` to `BusinessProcess`, for the parent box.
2. A triggering or flow relation from `BusinessProcess` to `BusinessProcess`, for the order.
3. An optional `order` property or stage for each process, for siblings without a flow edge.

Without these items, the flow canvas can only group processes inside their value stream.

### Facility dashboard: needs a type

The model has no facility, site or location type. The `Customer` description says "Put the site on the CustomerProject". A customer site dashboard can use `CustomerProject` as its subject today. An internal facility, for example the plant of an operations manager, needs a new type with the element kind location.

---

## 7. Options matrix

**Confidence:** MEDIUM (synthesis).

| Criterion | A: Local Grafana + iframe | B: Embedded Perses + CAI plugins | C: NeoDash fork | D: Own view kinds on React Flow, ELK, ECharts |
|---|---|---|---|---|
| No server, local first | No, a Grafana process [3] | Yes [6] | Needs a Neo4j driver | Yes |
| React 19 webview | iframe only | No, React 18 [6] | Old React stack | Yes |
| Named Cypher only | Needs a caid data source | Needs a CAI datasource plugin | Raw Cypher in reports [48] | Yes |
| Hierarchy, nesting, flow layouts | Layered, force, grid only [2] | Canvas, dagre pending [9] | Graph, treemap, sunburst | Yes [33][34] |
| Diff before write, editing | No | Partial | No | Yes, as FEAT-037 |
| Workspace-defined types | Field mapping per panel | Plugin specs | Label mapping | Bindings from vocabulary |
| Maintenance risk | Low, but AGPL | 0.x API changes [7] | Archived [10] | Owned code |
| Effort | Medium, poor fit | High, with fights against the framework | Medium, dead end | Medium, incremental |

**Recommendation:** D. Borrow the spec shape from B (Perses and Grafana v2) and the traversal pattern from Ardoq.

---

## 8. Drift found during the research

`studio/src/views/domains/model.ts` selects the dashboard kind by domain ID:

```ts
export function dashboardKind(domainId: string): DashboardKind {
  const id = domainId.trim().toLowerCase();
  if (id === "organization") return "org-chart";
  if (id === "strategy") return "wiki";
  return "generic";
}
```

Principle 1 says domains are workspace data. A workspace with the domain ID `org` or `people` gets no org chart. This report does not fix the drift. The binding design in section 5 removes it: a domain with a composition `hierarchy_relation` on an actor type gets the hierarchy view kind.

---

## 9. Proposed blueprint changes and next steps

These are proposals. Changes to 00 and to approved requirements need the product owner's OK.

### Proposed blueprint changes

| Doc | Section | Proposed change |
|---|---|---|
| 01 | Browse and ask | Define view kinds, bindings and dashboards. State that entity dashboards bind to one subject node. |
| 02 | Domain dashboards | Domain dashboards render from generated dashboard specs with the shared view kinds. Remove the fixed org chart and wiki rule for named domains. |
| 03 | Viewpoint definition | Add a dashboard definition in `model/dashboards/`: panels, layout, typed variables, subject. Add "view kind", "binding" and "dashboard" to § Terminology. |
| 04 | Technology | Add React Flow, ELK.js (in a worker) and ECharts to the Studio front end. Note the elkjs EPL-2.0 license. |
| 07 | Open questions | Q13 (which domains get a dashboard other than the default) becomes "which default bindings the engine ships". |

### Proposed workspace model changes (cai-vault)

1. Add a process composition relation and a process triggering relation, and set `hierarchy_relation` on the processes domain.
2. Add a relation from `Role` to `OrgUnit` (assignment).
3. Decide on a facility type with the element kind location.

### Next steps

1. Write a feature spec for view kinds and dashboard files (`blueprint/workflows/define-feature.md`).
2. Build a spike: the org chart and a process canvas on React Flow and ELK, with the existing domain data. Measure the bundle size and the layout time.
3. Replace `dashboardKind(domainId)` with a binding from the model.
4. Add the product dashboard as the first entity dashboard. Open it from the node detail panel.

---

## Limitations and Caveats

- Branch 1 returned its findings without URLs. A gap-fill cycle verified its main claims on Grafana, Scenes, Perses and NeoDash with primary sources. The claims on Superset, Metabase, Evidence and Observable rest on background knowledge.
- Performance numbers come from one vendor benchmark [38]. The spike in section 9 must measure React Flow and ELK on CAI data.
- The yFiles price did not have a primary source. This report does not use it.
- The Vega-Lite and react-grid-layout summaries come from background knowledge.
- Section 5 to section 7 are synthesis, not a source statement.

---

## Methodology

1. **Planning:** five branches, approved by the user.
2. **Execution:** four parallel research agents ran about 45 search and fetch hops.
3. **Synthesis:** six conflicts found. Four resolved, two noted (elkjs license, benchmark source).
4. **Quality control:** one branch failed the citation check. One gap-fill cycle with six searches fixed it.
5. **Local grounding:** blueprint 00, 01, 02, 03, 04, 07 and FEAT-037. The `cai-vault` model files. One `get_node` call.

**Confidence scale:**

- **HIGH:** three or more independent sources agree, or primary documentation exists.
- **MEDIUM:** two sources agree, or one authoritative source.
- **LOW:** one source, conflicting data, or inference.

---

## Citation Appendix

[1] Grafana. Node graph. https://grafana.com/docs/grafana/latest/visualizations/panels-visualizations/visualizations/node-graph/. Accessed 2026-12-15.
[2] Grafana. nodeGraph panelcfg.gen.ts. https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/nodeGraph/panelcfg.gen.ts. Accessed 2026-12-15.
[3] Grafana Labs. New in Grafana 10: Grafana Scenes. https://grafana.com/blog/new-in-grafana-10-grafana-scenes-for-building-dynamic-dashboarding-experiences/. Accessed 2026-12-15.
[4] grafana/scenes issue 247: Clarify where scenes can be used. https://github.com/grafana/scenes/issues/247. Accessed 2026-12-15.
[5] @grafana/scenes on npm. https://www.npmjs.com/package/@grafana/scenes. Accessed 2026-12-15.
[6] Perses. Embedding Perses panels. https://perses.dev/docs/perses/latest/embedding-panels/. Accessed 2026-12-15.
[7] Perses. Release v0.55.0. https://perses.dev/blog/2026/10/21/release-v0550/. Accessed 2026-12-15.
[8] Perses. Canvas plugin and Canvas model. https://perses.dev/docs/plugins/canvas/ and https://perses.dev/docs/plugins/canvas/model/. Accessed 2026-12-15.
[9] perses/plugins pull request 1004: graph features, status, badges, menus and layout. https://github.com/perses/plugins/pull/1004. Accessed 2026-12-15.
[10] neo4j-contrib/neodash README. https://github.com/neo4j-contrib/neodash/. Accessed 2026-12-15.
[11] Neo4j Community. Aura Dashboards missing many features as compared to NeoDash 2.4. https://community.neo4j.com/t/aura-dashboards-missing-many-features-as-compared-to-neodash-2-4/75091. Accessed 2026-12-15.
[12] Neo4j Labs. Graduated projects. https://neo4j.com/labs/. Accessed 2026-12-15.
[13] Ardoq. Viewpoints. https://documentation.ardoq.com/core-features/viewpoints. Accessed 2026-12-15.
[14] Ardoq. Dashboards. https://documentation.ardoq.com/core-features/dashboards. Accessed 2026-12-15.
[15] Ardoq. Capability map. https://help.ardoq.com/en/articles/44073-capability-map. Accessed 2026-12-15.
[16] Ardoq. Component Overview Page. https://help.ardoq.com/en/articles/523928-new-ardoq-experience-get-started-with-the-new-component-overview-page. Accessed 2026-12-15.
[17] SAP Learning. Exploring SAP LeanIX reports. https://learning.sap.com/courses/learning-to-use-sap-leanix-for-successful-enterprise-architecture/exploring-sap-leanix-reports_fc85fe90-f8f7-460a-9818-8e400c773cac. Accessed 2026-12-15.
[18] SAP Help. Clustering in reports. https://help.sap.com/docs/leanix/ea/clustering-in-reports. Accessed 2026-12-15.
[19] SAP Learning. Creating dashboards in SAP LeanIX. https://learning.sap.com/courses/exploring-sap-leanix-dashboards/creating-dashboards-in-sap-leanix-1. Accessed 2026-12-15.
[20] Bizzdesign. Visualization of related objects using templated views. https://help.bizzdesign.com/articles/horizzon-help/visualization-of-related-objects-using-templated-views. Accessed 2026-12-15.
[21] Bizzdesign. Working with viewpoints in a site. https://help.bizzdesign.com/articles/horizzon-help/working-with-viewpoints-in-a-site/a/h4__1640351681. Accessed 2026-12-15.
[22] linked.archi. ArchiMate 3 viewpoints. https://meta.linked.archi/archimate3/viewpoints/. Accessed 2026-12-15.
[23] Neo4j. Bloom perspective creation. https://neo4j.com/docs/bloom-user-guide/current/bloom-perspectives/perspective-creation/. Accessed 2026-12-15.
[24] Neo4j. Bloom search phrases. https://neo4j.com/docs/bloom-user-guide/current/bloom-tutorial/search-phrases-advanced/. Accessed 2026-12-15.
[25] Memgraph. Graph Style Script building blocks. https://memgraph.com/docs/memgraph-lab/features/graph-style-script/main-building-blocks. Accessed 2026-12-15.
[26] Linkurious. Styles. https://doc.linkurious.com/admin-manual/latest/styles/. Accessed 2026-12-15.
[27] yWorks. Hierarchical nesting demo. https://www.yfiles.com/demos/layout/hierarchical-nesting/. Accessed 2026-12-15.
[28] Orbus Software. Techniques for landscape diagrams, part 2: process landscape. https://www.orbussoftware.com/resources/blog/detail/techniques-for-landscape-diagrams-pt-2-process-landscape. Accessed 2026-12-15.
[29] React Flow. Sub flows. https://reactflow.dev/learn/layouting/sub-flows. Accessed 2026-12-15.
[30] xyflow discussion 3495. https://github.com/xyflow/xyflow/discussions/3495. Accessed 2026-12-15.
[31] React Flow. Migrate to v13. https://reactflow.dev/learn/troubleshooting/migrate-to-v13. Accessed 2026-12-15.
[32] React Flow. Helper lines example (Pro). https://reactflow.dev/examples/interaction/helper-lines. Accessed 2026-12-15.
[33] Eclipse ELK. Hierarchy handling. https://eclipse.dev/elk/reference/options/org-eclipse-elk-hierarchyHandling.html. Accessed 2026-12-15.
[34] Eclipse ELK. Layer partition. https://eclipse.dev/elk/reference/options/org-eclipse-elk-partitioning-partition.html. Accessed 2026-12-15.
[35] elkjs on npm. https://www.npmjs.com/package/elkjs. Accessed 2026-12-15.
[36] Cytoscape.js. https://js.cytoscape.org/. Accessed 2026-12-15.
[37] AntV G6. https://github.com/antvis/g6. Accessed 2026-12-15.
[38] AntV G6Lite. Performance metrics. https://g6lite.antv.vision/en/docs/metrics/performance. Accessed 2026-12-15.
[39] Apache ECharts. Changelog. https://echarts.apache.org/en/changelog.html. Accessed 2026-12-15.
[40] maxGraph. https://github.com/maxGraph/maxGraph. Accessed 2026-12-15.
[41] JointJS. Pricing. https://www.jointjs.com/pricing. Accessed 2026-12-15.
[42] Snyk. d3-org-chart package health. https://security.snyk.io/package/npm/d3-org-chart. Accessed 2026-12-15.
[43] Grafana. Dashboard HTTP API, schema v2. https://grafana.com/docs/grafana/latest/developer-resources/api-reference/http-api/dashboard/. Accessed 2026-12-15.
[44] Grafana. Advanced variables. https://grafana.com/docs/grafana-cloud/learn-and-build/visualizations/dashboards/variables/advanced-variables/. Accessed 2026-12-15.
[45] Perses. Dashboard API. https://perses.dev/docs/perses/latest/api/dashboard/. Accessed 2026-12-15.
[46] Perses. Variable API. https://perses.dev/docs/perses/latest/api/variable/. Accessed 2026-12-15.
[47] perses/perses issue 4631. https://github.com/perses/perses/issues/4631. Accessed 2026-12-15.
[48] Neo4j. NeoDash parameter select. https://neo4j.com/docs/neodash-commercial/current/user-guide/reports/parameter-select/. Accessed 2026-12-15.
[49] Evidence. Variables. https://docs.evidence.dev/core-concepts/variables. Accessed 2026-12-15.
[50] Backstage. Catalog customization. https://backstage.io/docs/features/software-catalog/catalog-customization/. Accessed 2026-12-15.
[51] Backstage. EntityCardBlueprint.ts. https://github.com/backstage/backstage/blob/master/plugins/catalog-react/src/alpha/blueprints/EntityCardBlueprint.ts. Accessed 2026-12-15.
[52] Vega-Lite documentation (background knowledge). https://vega.github.io/vega-lite/docs/. Not fetched.

---

## Research Metadata

- **Research Engine:** deep-research skill
- **Sub-Agents Spawned:** 4, with 2 follow-up requests
- **Total Search and Fetch Hops:** about 51
- **Re-Research Cycles:** 1
- **Conflicts Detected:** 6
- **Conflicts Resolved:** 4
