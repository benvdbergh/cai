"use strict";
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
const vscode = require("vscode");
const node_path = require("node:path");
const node_fs = require("node:fs");
const require$$0 = require("process");
const require$$0$1 = require("buffer");
const node_child_process = require("node:child_process");
const node_os = require("node:os");
function _interopNamespaceDefault(e) {
  const n = Object.create(null, { [Symbol.toStringTag]: { value: "Module" } });
  if (e) {
    for (const k in e) {
      if (k !== "default") {
        const d = Object.getOwnPropertyDescriptor(e, k);
        Object.defineProperty(n, k, d.get ? d : {
          enumerable: true,
          get: () => e[k]
        });
      }
    }
  }
  n.default = e;
  return Object.freeze(n);
}
const vscode__namespace = /* @__PURE__ */ _interopNamespaceDefault(vscode);
function node$2(partial) {
  return partial;
}
const nodes = [
  node$2({
    id: "OU-a1b2c3d4-e5f6",
    domain: "organization",
    title: "Payments",
    type: "OrgUnit",
    label: "Organizational unit",
    parentId: "",
    state: "baseline",
    folder: "vault/organization/payments",
    expectedFolder: "vault/organization/payments",
    body: [],
    retired: false
  }),
  node$2({
    id: "OU-b2c3d4e5-f6a7",
    domain: "organization",
    title: "Core Payments",
    type: "OrgUnit",
    label: "Organizational unit",
    parentId: "OU-a1b2c3d4-e5f6",
    state: "baseline",
    folder: "vault/organization/payments/core-payments",
    expectedFolder: "vault/organization/payments/core-payments",
    body: [],
    retired: false
  }),
  node$2({
    id: "TM-c3d4e5f6-a7b8",
    domain: "organization",
    title: "Digital Channels",
    type: "Team",
    label: "Team",
    parentId: "OU-b2c3d4e5-f6a7",
    state: "baseline",
    folder: "vault/organization/payments/core-payments/digital-channels",
    expectedFolder: "vault/organization/payments/core-payments/digital-channels",
    body: [],
    retired: false
  }),
  node$2({
    id: "OU-d4e5f6a7-b8c9",
    domain: "organization",
    title: "Planned Risk",
    type: "OrgUnit",
    label: "Organizational unit",
    parentId: "OU-a1b2c3d4-e5f6",
    state: "target",
    folder: "vault/organization/payments/planned-risk",
    expectedFolder: "vault/organization/payments/planned-risk",
    body: [],
    retired: false
  }),
  node$2({
    id: "GL-e5f6a7b8-c9d0",
    domain: "strategy",
    title: "Grow merchant volume",
    type: "Goal",
    label: "Goal",
    parentId: "",
    state: "baseline",
    folder: "vault/strategy/grow-merchant-volume",
    expectedFolder: "vault/strategy/grow-merchant-volume",
    body: ["Grow merchant volume is the enterprise goal for 2027."],
    retired: false
  }),
  node$2({
    id: "TH-f6a7b8c9-d0e1",
    domain: "strategy",
    title: "Self-service onboarding",
    type: "Theme",
    label: "Theme",
    parentId: "GL-e5f6a7b8-c9d0",
    state: "baseline",
    folder: "vault/strategy/grow-merchant-volume/self-service-onboarding",
    expectedFolder: "vault/strategy/grow-merchant-volume/self-service-onboarding",
    body: ["Self-service onboarding lets a merchant go live."],
    retired: false
  }),
  node$2({
    id: "EP-a7b8c9d0-e1f2",
    domain: "strategy",
    title: "Merchant onboarding",
    type: "Epic",
    label: "Epic",
    parentId: "TH-f6a7b8c9-d0e1",
    state: "baseline",
    folder: "vault/strategy/grow-merchant-volume/self-service-onboarding/merchant-onboarding",
    expectedFolder: "vault/strategy/grow-merchant-volume/self-service-onboarding/merchant-onboarding",
    body: ["Merchant onboarding covers the signup flow."],
    retired: false
  }),
  node$2({
    id: "EP-b8c9d0e1-f2a3",
    domain: "strategy",
    title: "Strong customer auth",
    type: "Epic",
    label: "Epic",
    parentId: "RG-c9d0e1f2-a3b4",
    state: "target",
    folder: "vault/strategy/psd2/strong-customer-auth",
    expectedFolder: "vault/strategy/psd2/strong-customer-auth",
    body: ["Strong customer auth refresh is a planned epic."],
    retired: false
  }),
  node$2({
    id: "RG-c9d0e1f2-a3b4",
    domain: "strategy",
    title: "PSD2",
    type: "Regulation",
    label: "Regulation",
    parentId: "",
    state: "baseline",
    folder: "vault/strategy/psd2",
    expectedFolder: "vault/strategy/psd2",
    body: ["PSD2 requires strong customer authentication."],
    retired: false
  }),
  node$2({
    id: "PC-aa11bb22-cc33",
    domain: "processes",
    title: "Order to cash",
    type: "Process",
    label: "Process",
    parentId: "",
    state: "baseline",
    folder: "vault/processes/order-to-cash",
    expectedFolder: "vault/processes/order-to-cash",
    body: [],
    retired: false
  }),
  node$2({
    id: "PC-b3c4d5e6-f7a8",
    domain: "processes",
    title: "Finance ops",
    type: "Process",
    label: "Process",
    parentId: "",
    state: "baseline",
    folder: "vault/processes/finance-ops",
    expectedFolder: "vault/processes/finance-ops",
    body: [],
    retired: false
  }),
  node$2({
    id: "PC-d0e1f2a3-b4c5",
    domain: "processes",
    title: "Settlement run",
    type: "Process",
    label: "Process",
    parentId: "PC-aa11bb22-cc33",
    state: "baseline",
    folder: "vault/processes/settlement-run",
    expectedFolder: "vault/processes/order-to-cash/settlement-run",
    body: [],
    retired: false
  }),
  node$2({
    id: "PS-e1f2a3b4-c5d6",
    domain: "processes",
    title: "Capture payment",
    type: "ProcessStep",
    label: "Process step",
    parentId: "PC-d0e1f2a3-b4c5",
    state: "baseline",
    folder: "vault/processes/order-to-cash/settlement-run/capture-payment",
    expectedFolder: "vault/processes/order-to-cash/settlement-run/capture-payment",
    body: [],
    retired: false
  }),
  node$2({
    id: "PS-a2b3c4d5-e6f7",
    domain: "processes",
    title: "Planned step",
    type: "ProcessStep",
    label: "Process step",
    parentId: "PC-d0e1f2a3-b4c5",
    state: "target",
    folder: "vault/processes/order-to-cash/settlement-run/planned-step",
    expectedFolder: "vault/processes/order-to-cash/settlement-run/planned-step",
    body: [],
    retired: false
  }),
  node$2({
    id: "CA-f1a2b3c4-d5e6",
    domain: "portfolio",
    title: "Fraud screening",
    type: "Capability",
    label: "Capability",
    parentId: "",
    state: "baseline",
    folder: "vault/portfolio/fraud-screening",
    expectedFolder: "vault/portfolio/fraud-screening",
    body: [],
    retired: false
  }),
  node$2({
    id: "APP-a1b2c3d4-e5f6",
    domain: "systems",
    title: "Ledger Service",
    type: "Application",
    label: "Application",
    parentId: "",
    state: "baseline",
    folder: "vault/systems/ledger-service",
    expectedFolder: "vault/systems/ledger-service",
    body: [],
    retired: false
  })
];
const links = [
  {
    fromId: "PC-d0e1f2a3-b4c5",
    fromTitle: "Settlement run",
    fromDomain: "processes",
    relation: "OWNED_BY",
    term: "assignment",
    inverse: true,
    toId: "OU-b2c3d4e5-f6a7",
    toTitle: "Core Payments",
    toDomain: "organization",
    state: "baseline"
  },
  {
    fromId: "TH-f6a7b8c9-d0e1",
    fromTitle: "Self-service onboarding",
    fromDomain: "strategy",
    relation: "OWNED_BY",
    term: "assignment",
    inverse: true,
    toId: "OU-a1b2c3d4-e5f6",
    toTitle: "Payments",
    toDomain: "organization",
    state: "baseline"
  },
  {
    fromId: "EP-a7b8c9d0-e1f2",
    fromTitle: "Merchant onboarding",
    fromDomain: "strategy",
    relation: "REALIZED_BY",
    term: "realization",
    toId: "CA-f1a2b3c4-d5e6",
    toTitle: "Fraud screening",
    toDomain: "portfolio",
    state: "baseline"
  }
];
function fixtureBundle$1() {
  return structuredClone({
    domains: [
      {
        id: "organization",
        title: "Organization",
        description: "Departments, teams, and roles.",
        root: "vault/organization",
        hierarchy: "REPORTS_INTO",
        overlay: "model/domains/organization.md",
        hub: "vault/organization/_organization.md"
      },
      {
        id: "strategy",
        title: "Strategy",
        description: "Goals, themes, and rules.",
        root: "vault/strategy",
        hierarchy: "PART_OF_STRATEGY",
        overlay: "model/domains/strategy.md",
        hub: "vault/strategy/_strategy.md"
      },
      {
        id: "processes",
        title: "Processes",
        description: "How work gets done.",
        root: "vault/processes",
        hierarchy: "PART_OF_PROCESS",
        overlay: "model/domains/processes.md",
        hub: "vault/processes/_processes.md"
      },
      {
        id: "portfolio",
        title: "Portfolio",
        description: "Products and the capabilities they offer.",
        root: "vault/portfolio",
        hierarchy: "PART_OF_PORTFOLIO",
        overlay: "model/domains/portfolio.md",
        hub: "vault/portfolio/_portfolio.md"
      },
      {
        id: "systems",
        title: "Systems",
        description: "The applications that support the work.",
        root: "vault/systems",
        hierarchy: "PART_OF_SYSTEM",
        overlay: "model/domains/systems.md",
        hub: "vault/systems/_systems.md"
      }
    ],
    types: [
      { name: "OrgUnit", prefix: "OU", domain: "organization", label: "Organizational unit" },
      { name: "Team", prefix: "TM", domain: "organization", label: "Team" },
      { name: "Goal", prefix: "GL", domain: "strategy", label: "Goal" },
      { name: "Theme", prefix: "TH", domain: "strategy", label: "Theme" },
      { name: "Epic", prefix: "EP", domain: "strategy", label: "Epic" },
      { name: "Regulation", prefix: "RG", domain: "strategy", label: "Regulation" },
      { name: "Process", prefix: "PC", domain: "processes", label: "Process" },
      { name: "ProcessStep", prefix: "PS", domain: "processes", label: "Process step" },
      { name: "Capability", prefix: "CA", domain: "portfolio", label: "Capability" },
      { name: "Application", prefix: "APP", domain: "systems", label: "Application" }
    ],
    relations: [
      { type: "REPORTS_INTO", from: ["OrgUnit", "Team"], to: ["OrgUnit"], term: "composition" },
      { type: "OWNED_BY", from: ["Process", "Theme"], to: ["OrgUnit"], term: "assignment", inverse: true },
      { type: "REALIZED_BY", from: ["Epic"], to: ["Capability"], term: "realization" },
      { type: "PART_OF_PROCESS", from: ["Process", "ProcessStep"], to: ["Process"], term: "composition" }
    ],
    nodes,
    links
  });
}
const TREE_VIEW_ID = "cai.views";
const CREATE_VIEWPOINT_FILTER = "__new__";
const COMMANDS = {
  openView: "cai.openView",
  runCheck: "cai.runCheck",
  switchWorkspace: "cai.switchWorkspace",
  openDomain: "cai.openDomain",
  openSettings: "cai.openSettings"
};
const VIEW_IDS = [
  "ingest",
  "domains",
  "relation-vocabulary",
  "viewpoints",
  "review",
  "notifications",
  "working-memory",
  "health",
  "front-matter",
  "completeness",
  "graph-explorer"
];
const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
function isViewId(value) {
  return VIEW_IDS.includes(value);
}
const DOMAIN_PANEL_ENTRIES = fixtureBundle$1().domains.map((domain2) => ({
  id: domain2.id,
  label: domain2.title,
  viewId: "domains",
  enabled: true
}));
const SHELL_GROUPS = [
  {
    id: "workflow",
    label: "Workflow",
    entries: [
      { id: "ingest", label: "Ingest", viewId: "ingest", enabled: true },
      { id: "review", label: "Review queue", viewId: "review", enabled: true },
      { id: "notifications", label: "Notifications", viewId: "notifications", enabled: true },
      { id: "working-memory", label: "Working memory", viewId: "working-memory", enabled: true }
    ]
  },
  {
    id: "domains",
    label: "Domains",
    entries: [
      ...DOMAIN_PANEL_ENTRIES,
      {
        id: "relation-vocabulary",
        label: "Relation vocabulary",
        viewId: "relation-vocabulary",
        enabled: true
      }
    ]
  },
  {
    id: "explore",
    label: "Explore",
    entries: [
      { id: "graph-explorer", label: "Graph explorer", viewId: "graph-explorer", enabled: true },
      { id: "completeness", label: "Completeness", viewId: "completeness", enabled: true },
      { id: "front-matter", label: "Front matter", viewId: "front-matter", enabled: true },
      { id: "connectors", label: "Connectors", enabled: false }
    ]
  },
  {
    id: "viewpoints",
    label: "Viewpoints",
    entries: [
      { id: "viewpoints", label: "Viewpoints", viewId: "viewpoints", enabled: true }
    ]
  },
  {
    id: "operate",
    label: "Operate",
    entries: [
      { id: "health", label: "Health overview", viewId: "health", enabled: true },
      { id: "automations", label: "Automations", enabled: false }
    ]
  }
];
function viewTitle(viewId) {
  if (viewId === "domains") {
    return "Domains";
  }
  for (const group of SHELL_GROUPS) {
    for (const entry of group.entries) {
      if (entry.viewId === viewId) {
        return entry.label;
      }
    }
  }
  return viewId;
}
function accentColor(setting) {
  if (setting && HEX_COLOR.test(setting)) {
    return setting;
  }
  return void 0;
}
function activeEditorPath() {
  const editor = vscode__namespace.window.activeTextEditor;
  if (!editor || editor.document.uri.scheme !== "file") return void 0;
  return editor.document.uri.fsPath;
}
function commandView(command) {
  if (command === COMMANDS.runCheck) {
    return "health";
  }
  if (command === COMMANDS.openDomain) {
    return "domains";
  }
  return void 0;
}
var dist = {};
var composer = {};
var directives = {};
var identity = {};
var hasRequiredIdentity;
function requireIdentity() {
  if (hasRequiredIdentity) return identity;
  hasRequiredIdentity = 1;
  const ALIAS = /* @__PURE__ */ Symbol.for("yaml.alias");
  const DOC = /* @__PURE__ */ Symbol.for("yaml.document");
  const MAP = /* @__PURE__ */ Symbol.for("yaml.map");
  const PAIR = /* @__PURE__ */ Symbol.for("yaml.pair");
  const SCALAR = /* @__PURE__ */ Symbol.for("yaml.scalar");
  const SEQ = /* @__PURE__ */ Symbol.for("yaml.seq");
  const NODE_TYPE = /* @__PURE__ */ Symbol.for("yaml.node.type");
  const isAlias = (node2) => !!node2 && typeof node2 === "object" && node2[NODE_TYPE] === ALIAS;
  const isDocument = (node2) => !!node2 && typeof node2 === "object" && node2[NODE_TYPE] === DOC;
  const isMap = (node2) => !!node2 && typeof node2 === "object" && node2[NODE_TYPE] === MAP;
  const isPair = (node2) => !!node2 && typeof node2 === "object" && node2[NODE_TYPE] === PAIR;
  const isScalar = (node2) => !!node2 && typeof node2 === "object" && node2[NODE_TYPE] === SCALAR;
  const isSeq = (node2) => !!node2 && typeof node2 === "object" && node2[NODE_TYPE] === SEQ;
  function isCollection(node2) {
    if (node2 && typeof node2 === "object")
      switch (node2[NODE_TYPE]) {
        case MAP:
        case SEQ:
          return true;
      }
    return false;
  }
  function isNode(node2) {
    if (node2 && typeof node2 === "object")
      switch (node2[NODE_TYPE]) {
        case ALIAS:
        case MAP:
        case SCALAR:
        case SEQ:
          return true;
      }
    return false;
  }
  const hasAnchor = (node2) => (isScalar(node2) || isCollection(node2)) && !!node2.anchor;
  identity.ALIAS = ALIAS;
  identity.DOC = DOC;
  identity.MAP = MAP;
  identity.NODE_TYPE = NODE_TYPE;
  identity.PAIR = PAIR;
  identity.SCALAR = SCALAR;
  identity.SEQ = SEQ;
  identity.hasAnchor = hasAnchor;
  identity.isAlias = isAlias;
  identity.isCollection = isCollection;
  identity.isDocument = isDocument;
  identity.isMap = isMap;
  identity.isNode = isNode;
  identity.isPair = isPair;
  identity.isScalar = isScalar;
  identity.isSeq = isSeq;
  return identity;
}
var visit = {};
var hasRequiredVisit;
function requireVisit() {
  if (hasRequiredVisit) return visit;
  hasRequiredVisit = 1;
  var identity2 = requireIdentity();
  const BREAK = /* @__PURE__ */ Symbol("break visit");
  const SKIP = /* @__PURE__ */ Symbol("skip children");
  const REMOVE = /* @__PURE__ */ Symbol("remove node");
  function visit$1(node2, visitor) {
    const visitor_ = initVisitor(visitor);
    if (identity2.isDocument(node2)) {
      const cd = visit_(null, node2.contents, visitor_, Object.freeze([node2]));
      if (cd === REMOVE)
        node2.contents = null;
    } else
      visit_(null, node2, visitor_, Object.freeze([]));
  }
  visit$1.BREAK = BREAK;
  visit$1.SKIP = SKIP;
  visit$1.REMOVE = REMOVE;
  function visit_(key, node2, visitor, path) {
    const ctrl = callVisitor(key, node2, visitor, path);
    if (identity2.isNode(ctrl) || identity2.isPair(ctrl)) {
      replaceNode(key, path, ctrl);
      return visit_(key, ctrl, visitor, path);
    }
    if (typeof ctrl !== "symbol") {
      if (identity2.isCollection(node2)) {
        path = Object.freeze(path.concat(node2));
        for (let i = 0; i < node2.items.length; ++i) {
          const ci = visit_(i, node2.items[i], visitor, path);
          if (typeof ci === "number")
            i = ci - 1;
          else if (ci === BREAK)
            return BREAK;
          else if (ci === REMOVE) {
            node2.items.splice(i, 1);
            i -= 1;
          }
        }
      } else if (identity2.isPair(node2)) {
        path = Object.freeze(path.concat(node2));
        const ck = visit_("key", node2.key, visitor, path);
        if (ck === BREAK)
          return BREAK;
        else if (ck === REMOVE)
          node2.key = null;
        const cv = visit_("value", node2.value, visitor, path);
        if (cv === BREAK)
          return BREAK;
        else if (cv === REMOVE)
          node2.value = null;
      }
    }
    return ctrl;
  }
  async function visitAsync(node2, visitor) {
    const visitor_ = initVisitor(visitor);
    if (identity2.isDocument(node2)) {
      const cd = await visitAsync_(null, node2.contents, visitor_, Object.freeze([node2]));
      if (cd === REMOVE)
        node2.contents = null;
    } else
      await visitAsync_(null, node2, visitor_, Object.freeze([]));
  }
  visitAsync.BREAK = BREAK;
  visitAsync.SKIP = SKIP;
  visitAsync.REMOVE = REMOVE;
  async function visitAsync_(key, node2, visitor, path) {
    const ctrl = await callVisitor(key, node2, visitor, path);
    if (identity2.isNode(ctrl) || identity2.isPair(ctrl)) {
      replaceNode(key, path, ctrl);
      return visitAsync_(key, ctrl, visitor, path);
    }
    if (typeof ctrl !== "symbol") {
      if (identity2.isCollection(node2)) {
        path = Object.freeze(path.concat(node2));
        for (let i = 0; i < node2.items.length; ++i) {
          const ci = await visitAsync_(i, node2.items[i], visitor, path);
          if (typeof ci === "number")
            i = ci - 1;
          else if (ci === BREAK)
            return BREAK;
          else if (ci === REMOVE) {
            node2.items.splice(i, 1);
            i -= 1;
          }
        }
      } else if (identity2.isPair(node2)) {
        path = Object.freeze(path.concat(node2));
        const ck = await visitAsync_("key", node2.key, visitor, path);
        if (ck === BREAK)
          return BREAK;
        else if (ck === REMOVE)
          node2.key = null;
        const cv = await visitAsync_("value", node2.value, visitor, path);
        if (cv === BREAK)
          return BREAK;
        else if (cv === REMOVE)
          node2.value = null;
      }
    }
    return ctrl;
  }
  function initVisitor(visitor) {
    if (typeof visitor === "object" && (visitor.Collection || visitor.Node || visitor.Value)) {
      return Object.assign({
        Alias: visitor.Node,
        Map: visitor.Node,
        Scalar: visitor.Node,
        Seq: visitor.Node
      }, visitor.Value && {
        Map: visitor.Value,
        Scalar: visitor.Value,
        Seq: visitor.Value
      }, visitor.Collection && {
        Map: visitor.Collection,
        Seq: visitor.Collection
      }, visitor);
    }
    return visitor;
  }
  function callVisitor(key, node2, visitor, path) {
    if (typeof visitor === "function")
      return visitor(key, node2, path);
    if (identity2.isMap(node2))
      return visitor.Map?.(key, node2, path);
    if (identity2.isSeq(node2))
      return visitor.Seq?.(key, node2, path);
    if (identity2.isPair(node2))
      return visitor.Pair?.(key, node2, path);
    if (identity2.isScalar(node2))
      return visitor.Scalar?.(key, node2, path);
    if (identity2.isAlias(node2))
      return visitor.Alias?.(key, node2, path);
    return void 0;
  }
  function replaceNode(key, path, node2) {
    const parent = path[path.length - 1];
    if (identity2.isCollection(parent)) {
      parent.items[key] = node2;
    } else if (identity2.isPair(parent)) {
      if (key === "key")
        parent.key = node2;
      else
        parent.value = node2;
    } else if (identity2.isDocument(parent)) {
      parent.contents = node2;
    } else {
      const pt = identity2.isAlias(parent) ? "alias" : "scalar";
      throw new Error(`Cannot replace node with ${pt} parent`);
    }
  }
  visit.visit = visit$1;
  visit.visitAsync = visitAsync;
  return visit;
}
var hasRequiredDirectives;
function requireDirectives() {
  if (hasRequiredDirectives) return directives;
  hasRequiredDirectives = 1;
  var identity2 = requireIdentity();
  var visit2 = requireVisit();
  const escapeChars = {
    "!": "%21",
    ",": "%2C",
    "[": "%5B",
    "]": "%5D",
    "{": "%7B",
    "}": "%7D"
  };
  const escapeTagName = (tn) => tn.replace(/[!,[\]{}]/g, (ch) => escapeChars[ch]);
  class Directives {
    constructor(yaml, tags2) {
      this.docStart = null;
      this.docEnd = false;
      this.yaml = Object.assign({}, Directives.defaultYaml, yaml);
      this.tags = Object.assign({}, Directives.defaultTags, tags2);
    }
    clone() {
      const copy = new Directives(this.yaml, this.tags);
      copy.docStart = this.docStart;
      return copy;
    }
    /**
     * During parsing, get a Directives instance for the current document and
     * update the stream state according to the current version's spec.
     */
    atDocument() {
      const res = new Directives(this.yaml, this.tags);
      switch (this.yaml.version) {
        case "1.1":
          this.atNextDocument = true;
          break;
        case "1.2":
          this.atNextDocument = false;
          this.yaml = {
            explicit: Directives.defaultYaml.explicit,
            version: "1.2"
          };
          this.tags = Object.assign({}, Directives.defaultTags);
          break;
      }
      return res;
    }
    /**
     * @param onError - May be called even if the action was successful
     * @returns `true` on success
     */
    add(line, onError) {
      if (this.atNextDocument) {
        this.yaml = { explicit: Directives.defaultYaml.explicit, version: "1.1" };
        this.tags = Object.assign({}, Directives.defaultTags);
        this.atNextDocument = false;
      }
      const parts = line.trim().split(/[ \t]+/);
      const name = parts.shift();
      switch (name) {
        case "%TAG": {
          if (parts.length !== 2) {
            onError(0, "%TAG directive should contain exactly two parts");
            if (parts.length < 2)
              return false;
          }
          const [handle, prefix] = parts;
          this.tags[handle] = prefix;
          return true;
        }
        case "%YAML": {
          this.yaml.explicit = true;
          if (parts.length !== 1) {
            onError(0, "%YAML directive should contain exactly one part");
            return false;
          }
          const [version] = parts;
          if (version === "1.1" || version === "1.2") {
            this.yaml.version = version;
            return true;
          } else {
            const isValid = /^\d+\.\d+$/.test(version);
            onError(6, `Unsupported YAML version ${version}`, isValid);
            return false;
          }
        }
        default:
          onError(0, `Unknown directive ${name}`, true);
          return false;
      }
    }
    /**
     * Resolves a tag, matching handles to those defined in %TAG directives.
     *
     * @returns Resolved tag, which may also be the non-specific tag `'!'` or a
     *   `'!local'` tag, or `null` if unresolvable.
     */
    tagName(source, onError) {
      if (source === "!")
        return "!";
      if (source[0] !== "!") {
        onError(`Not a valid tag: ${source}`);
        return null;
      }
      if (source[1] === "<") {
        const verbatim = source.slice(2, -1);
        if (verbatim === "!" || verbatim === "!!") {
          onError(`Verbatim tags aren't resolved, so ${source} is invalid.`);
          return null;
        }
        if (source[source.length - 1] !== ">")
          onError("Verbatim tags must end with a >");
        return verbatim;
      }
      const [, handle, suffix] = source.match(/^(.*!)([^!]*)$/s);
      if (!suffix)
        onError(`The ${source} tag has no suffix`);
      const prefix = this.tags[handle];
      if (prefix) {
        try {
          return prefix + decodeURIComponent(suffix);
        } catch (error) {
          onError(String(error));
          return null;
        }
      }
      if (handle === "!")
        return source;
      onError(`Could not resolve tag: ${source}`);
      return null;
    }
    /**
     * Given a fully resolved tag, returns its printable string form,
     * taking into account current tag prefixes and defaults.
     */
    tagString(tag) {
      for (const [handle, prefix] of Object.entries(this.tags)) {
        if (tag.startsWith(prefix))
          return handle + escapeTagName(tag.substring(prefix.length));
      }
      return tag[0] === "!" ? tag : `!<${tag}>`;
    }
    toString(doc) {
      const lines = this.yaml.explicit ? [`%YAML ${this.yaml.version || "1.2"}`] : [];
      const tagEntries = Object.entries(this.tags);
      let tagNames;
      if (doc && tagEntries.length > 0 && identity2.isNode(doc.contents)) {
        const tags2 = {};
        visit2.visit(doc.contents, (_key, node2) => {
          if (identity2.isNode(node2) && node2.tag)
            tags2[node2.tag] = true;
        });
        tagNames = Object.keys(tags2);
      } else
        tagNames = [];
      for (const [handle, prefix] of tagEntries) {
        if (handle === "!!" && prefix === "tag:yaml.org,2002:")
          continue;
        if (!doc || tagNames.some((tn) => tn.startsWith(prefix)))
          lines.push(`%TAG ${handle} ${prefix}`);
      }
      return lines.join("\n");
    }
  }
  Directives.defaultYaml = { explicit: false, version: "1.2" };
  Directives.defaultTags = { "!!": "tag:yaml.org,2002:" };
  directives.Directives = Directives;
  return directives;
}
var Document = {};
var Alias = {};
var anchors = {};
var hasRequiredAnchors;
function requireAnchors() {
  if (hasRequiredAnchors) return anchors;
  hasRequiredAnchors = 1;
  var identity2 = requireIdentity();
  var visit2 = requireVisit();
  function anchorIsValid(anchor) {
    if (/[\x00-\x19\s,[\]{}]/.test(anchor)) {
      const sa = JSON.stringify(anchor);
      const msg = `Anchor must not contain whitespace or control characters: ${sa}`;
      throw new Error(msg);
    }
    return true;
  }
  function anchorNames(root) {
    const anchors2 = /* @__PURE__ */ new Set();
    visit2.visit(root, {
      Value(_key, node2) {
        if (node2.anchor)
          anchors2.add(node2.anchor);
      }
    });
    return anchors2;
  }
  function findNewAnchor(prefix, exclude) {
    for (let i = 1; true; ++i) {
      const name = `${prefix}${i}`;
      if (!exclude.has(name))
        return name;
    }
  }
  function createNodeAnchors(doc, prefix) {
    const aliasObjects = [];
    const sourceObjects = /* @__PURE__ */ new Map();
    let prevAnchors = null;
    return {
      onAnchor: (source) => {
        aliasObjects.push(source);
        prevAnchors ?? (prevAnchors = anchorNames(doc));
        const anchor = findNewAnchor(prefix, prevAnchors);
        prevAnchors.add(anchor);
        return anchor;
      },
      /**
       * With circular references, the source node is only resolved after all
       * of its child nodes are. This is why anchors are set only after all of
       * the nodes have been created.
       */
      setAnchors: () => {
        for (const source of aliasObjects) {
          const ref = sourceObjects.get(source);
          if (typeof ref === "object" && ref.anchor && (identity2.isScalar(ref.node) || identity2.isCollection(ref.node))) {
            ref.node.anchor = ref.anchor;
          } else {
            const error = new Error("Failed to resolve repeated object (this should not happen)");
            error.source = source;
            throw error;
          }
        }
      },
      sourceObjects
    };
  }
  anchors.anchorIsValid = anchorIsValid;
  anchors.anchorNames = anchorNames;
  anchors.createNodeAnchors = createNodeAnchors;
  anchors.findNewAnchor = findNewAnchor;
  return anchors;
}
var Node = {};
var applyReviver = {};
var hasRequiredApplyReviver;
function requireApplyReviver() {
  if (hasRequiredApplyReviver) return applyReviver;
  hasRequiredApplyReviver = 1;
  function applyReviver$1(reviver, obj, key, val) {
    if (val && typeof val === "object") {
      if (Array.isArray(val)) {
        for (let i = 0, len = val.length; i < len; ++i) {
          const v0 = val[i];
          const v1 = applyReviver$1(reviver, val, String(i), v0);
          if (v1 === void 0)
            delete val[i];
          else if (v1 !== v0)
            val[i] = v1;
        }
      } else if (val instanceof Map) {
        for (const k of Array.from(val.keys())) {
          const v0 = val.get(k);
          const v1 = applyReviver$1(reviver, val, k, v0);
          if (v1 === void 0)
            val.delete(k);
          else if (v1 !== v0)
            val.set(k, v1);
        }
      } else if (val instanceof Set) {
        for (const v0 of Array.from(val)) {
          const v1 = applyReviver$1(reviver, val, v0, v0);
          if (v1 === void 0)
            val.delete(v0);
          else if (v1 !== v0) {
            val.delete(v0);
            val.add(v1);
          }
        }
      } else {
        for (const [k, v0] of Object.entries(val)) {
          const v1 = applyReviver$1(reviver, val, k, v0);
          if (v1 === void 0)
            delete val[k];
          else if (v1 !== v0)
            val[k] = v1;
        }
      }
    }
    return reviver.call(obj, key, val);
  }
  applyReviver.applyReviver = applyReviver$1;
  return applyReviver;
}
var toJS = {};
var hasRequiredToJS;
function requireToJS() {
  if (hasRequiredToJS) return toJS;
  hasRequiredToJS = 1;
  var identity2 = requireIdentity();
  function toJS$1(value, arg, ctx) {
    if (Array.isArray(value))
      return value.map((v, i) => toJS$1(v, String(i), ctx));
    if (value && typeof value.toJSON === "function") {
      if (!ctx || !identity2.hasAnchor(value))
        return value.toJSON(arg, ctx);
      const data = { aliasCount: 0, count: 1, res: void 0 };
      ctx.anchors.set(value, data);
      ctx.onCreate = (res2) => {
        data.res = res2;
        delete ctx.onCreate;
      };
      const res = value.toJSON(arg, ctx);
      if (ctx.onCreate)
        ctx.onCreate(res);
      return res;
    }
    if (typeof value === "bigint" && !ctx?.keep)
      return Number(value);
    return value;
  }
  toJS.toJS = toJS$1;
  return toJS;
}
var hasRequiredNode;
function requireNode() {
  if (hasRequiredNode) return Node;
  hasRequiredNode = 1;
  var applyReviver2 = requireApplyReviver();
  var identity2 = requireIdentity();
  var toJS2 = requireToJS();
  class NodeBase {
    constructor(type) {
      Object.defineProperty(this, identity2.NODE_TYPE, { value: type });
    }
    /** Create a copy of this node.  */
    clone() {
      const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
      if (this.range)
        copy.range = this.range.slice();
      return copy;
    }
    /** A plain JavaScript representation of this node. */
    toJS(doc, { mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
      if (!identity2.isDocument(doc))
        throw new TypeError("A document argument is required");
      const ctx = {
        anchors: /* @__PURE__ */ new Map(),
        doc,
        keep: true,
        mapAsMap: mapAsMap === true,
        mapKeyWarned: false,
        maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
      };
      const res = toJS2.toJS(this, "", ctx);
      if (typeof onAnchor === "function")
        for (const { count, res: res2 } of ctx.anchors.values())
          onAnchor(res2, count);
      return typeof reviver === "function" ? applyReviver2.applyReviver(reviver, { "": res }, "", res) : res;
    }
  }
  Node.NodeBase = NodeBase;
  return Node;
}
var hasRequiredAlias;
function requireAlias() {
  if (hasRequiredAlias) return Alias;
  hasRequiredAlias = 1;
  var anchors2 = requireAnchors();
  var visit2 = requireVisit();
  var identity2 = requireIdentity();
  var Node2 = requireNode();
  var toJS2 = requireToJS();
  let Alias$1 = class Alias extends Node2.NodeBase {
    constructor(source) {
      super(identity2.ALIAS);
      this.source = source;
      Object.defineProperty(this, "tag", {
        set() {
          throw new Error("Alias nodes cannot have tags");
        }
      });
    }
    /**
     * Resolve the value of this alias within `doc`, finding the last
     * instance of the `source` anchor before this node.
     */
    resolve(doc, ctx) {
      if (ctx?.maxAliasCount === 0)
        throw new ReferenceError("Alias resolution is disabled");
      let nodes2;
      if (ctx?.aliasResolveCache) {
        nodes2 = ctx.aliasResolveCache;
      } else {
        nodes2 = [];
        visit2.visit(doc, {
          Node: (_key, node2) => {
            if (identity2.isAlias(node2) || identity2.hasAnchor(node2))
              nodes2.push(node2);
          }
        });
        if (ctx)
          ctx.aliasResolveCache = nodes2;
      }
      let found = void 0;
      for (const node2 of nodes2) {
        if (node2 === this)
          break;
        if (node2.anchor === this.source)
          found = node2;
      }
      if (found && ctx) {
        const { anchors: anchors3, doc: doc2, maxAliasCount } = ctx;
        let data = anchors3.get(found);
        if (!data) {
          toJS2.toJS(found, null, ctx);
          data = anchors3.get(found);
        }
        if (data?.res === void 0) {
          const msg = "This should not happen: Alias anchor was not resolved?";
          throw new ReferenceError(msg);
        }
        if (maxAliasCount >= 0) {
          data.count += 1;
          if (data.aliasCount === 0)
            data.aliasCount = getAliasCount(doc2, found, anchors3);
          if (data.count * data.aliasCount > maxAliasCount) {
            const msg = "Excessive alias count indicates a resource exhaustion attack";
            throw new ReferenceError(msg);
          }
        }
      }
      return found;
    }
    toJSON(_arg, ctx) {
      if (!ctx)
        return { source: this.source };
      const source = this.resolve(ctx.doc, ctx);
      if (!source) {
        const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
        throw new ReferenceError(msg);
      }
      return ctx.anchors.get(source).res;
    }
    toString(ctx, _onComment, _onChompKeep) {
      const src = `*${this.source}`;
      if (ctx) {
        anchors2.anchorIsValid(this.source);
        if (ctx.options.verifyAliasOrder && !ctx.anchors.has(this.source)) {
          const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
          throw new Error(msg);
        }
        if (ctx.implicitKey)
          return `${src} `;
      }
      return src;
    }
  };
  function getAliasCount(doc, node2, anchors3) {
    if (identity2.isAlias(node2)) {
      const source = node2.resolve(doc);
      const anchor = anchors3 && source && anchors3.get(source);
      return anchor ? anchor.count * anchor.aliasCount : 0;
    } else if (identity2.isCollection(node2)) {
      let count = 0;
      for (const item of node2.items) {
        const c = getAliasCount(doc, item, anchors3);
        if (c > count)
          count = c;
      }
      return count;
    } else if (identity2.isPair(node2)) {
      const kc = getAliasCount(doc, node2.key, anchors3);
      const vc = getAliasCount(doc, node2.value, anchors3);
      return Math.max(kc, vc);
    }
    return 1;
  }
  Alias.Alias = Alias$1;
  return Alias;
}
var Collection = {};
var createNode = {};
var Scalar = {};
var hasRequiredScalar;
function requireScalar() {
  if (hasRequiredScalar) return Scalar;
  hasRequiredScalar = 1;
  var identity2 = requireIdentity();
  var Node2 = requireNode();
  var toJS2 = requireToJS();
  const isScalarValue = (value) => !value || typeof value !== "function" && typeof value !== "object";
  let Scalar$1 = class Scalar extends Node2.NodeBase {
    constructor(value) {
      super(identity2.SCALAR);
      this.value = value;
    }
    toJSON(arg, ctx) {
      return ctx?.keep ? this.value : toJS2.toJS(this.value, arg, ctx);
    }
    toString() {
      return String(this.value);
    }
  };
  Scalar$1.BLOCK_FOLDED = "BLOCK_FOLDED";
  Scalar$1.BLOCK_LITERAL = "BLOCK_LITERAL";
  Scalar$1.PLAIN = "PLAIN";
  Scalar$1.QUOTE_DOUBLE = "QUOTE_DOUBLE";
  Scalar$1.QUOTE_SINGLE = "QUOTE_SINGLE";
  Scalar.Scalar = Scalar$1;
  Scalar.isScalarValue = isScalarValue;
  return Scalar;
}
var hasRequiredCreateNode;
function requireCreateNode() {
  if (hasRequiredCreateNode) return createNode;
  hasRequiredCreateNode = 1;
  var Alias2 = requireAlias();
  var identity2 = requireIdentity();
  var Scalar2 = requireScalar();
  const defaultTagPrefix = "tag:yaml.org,2002:";
  function findTagObject(value, tagName, tags2) {
    if (tagName) {
      const match = tags2.filter((t) => t.tag === tagName);
      const tagObj = match.find((t) => !t.format) ?? match[0];
      if (!tagObj)
        throw new Error(`Tag ${tagName} not found`);
      return tagObj;
    }
    return tags2.find((t) => t.identify?.(value) && !t.format);
  }
  function createNode$1(value, tagName, ctx) {
    if (identity2.isDocument(value))
      value = value.contents;
    if (identity2.isNode(value))
      return value;
    if (identity2.isPair(value)) {
      const map2 = ctx.schema[identity2.MAP].createNode?.(ctx.schema, null, ctx);
      map2.items.push(value);
      return map2;
    }
    if (value instanceof String || value instanceof Number || value instanceof Boolean || typeof BigInt !== "undefined" && value instanceof BigInt) {
      value = value.valueOf();
    }
    const { aliasDuplicateObjects, onAnchor, onTagObj, schema: schema2, sourceObjects } = ctx;
    let ref = void 0;
    if (aliasDuplicateObjects && value && typeof value === "object") {
      ref = sourceObjects.get(value);
      if (ref) {
        ref.anchor ?? (ref.anchor = onAnchor(value));
        return new Alias2.Alias(ref.anchor);
      } else {
        ref = { anchor: null, node: null };
        sourceObjects.set(value, ref);
      }
    }
    if (tagName?.startsWith("!!"))
      tagName = defaultTagPrefix + tagName.slice(2);
    let tagObj = findTagObject(value, tagName, schema2.tags);
    if (!tagObj) {
      if (value && typeof value.toJSON === "function") {
        value = value.toJSON();
      }
      if (!value || typeof value !== "object") {
        const node3 = new Scalar2.Scalar(value);
        if (ref)
          ref.node = node3;
        return node3;
      }
      tagObj = value instanceof Map ? schema2[identity2.MAP] : Symbol.iterator in Object(value) ? schema2[identity2.SEQ] : schema2[identity2.MAP];
    }
    if (onTagObj) {
      onTagObj(tagObj);
      delete ctx.onTagObj;
    }
    const node2 = tagObj?.createNode ? tagObj.createNode(ctx.schema, value, ctx) : typeof tagObj?.nodeClass?.from === "function" ? tagObj.nodeClass.from(ctx.schema, value, ctx) : new Scalar2.Scalar(value);
    if (tagName)
      node2.tag = tagName;
    else if (!tagObj.default)
      node2.tag = tagObj.tag;
    if (ref)
      ref.node = node2;
    return node2;
  }
  createNode.createNode = createNode$1;
  return createNode;
}
var hasRequiredCollection;
function requireCollection() {
  if (hasRequiredCollection) return Collection;
  hasRequiredCollection = 1;
  var createNode2 = requireCreateNode();
  var identity2 = requireIdentity();
  var Node2 = requireNode();
  function collectionFromPath(schema2, path, value) {
    let v = value;
    for (let i = path.length - 1; i >= 0; --i) {
      const k = path[i];
      if (typeof k === "number" && Number.isInteger(k) && k >= 0) {
        const a = [];
        a[k] = v;
        v = a;
      } else {
        v = /* @__PURE__ */ new Map([[k, v]]);
      }
    }
    return createNode2.createNode(v, void 0, {
      aliasDuplicateObjects: false,
      keepUndefined: false,
      onAnchor: () => {
        throw new Error("This should not happen, please report a bug.");
      },
      schema: schema2,
      sourceObjects: /* @__PURE__ */ new Map()
    });
  }
  const isEmptyPath = (path) => path == null || typeof path === "object" && !!path[Symbol.iterator]().next().done;
  let Collection$1 = class Collection extends Node2.NodeBase {
    constructor(type, schema2) {
      super(type);
      Object.defineProperty(this, "schema", {
        value: schema2,
        configurable: true,
        enumerable: false,
        writable: true
      });
    }
    /**
     * Create a copy of this collection.
     *
     * @param schema - If defined, overwrites the original's schema
     */
    clone(schema2) {
      const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
      if (schema2)
        copy.schema = schema2;
      copy.items = copy.items.map((it) => identity2.isNode(it) || identity2.isPair(it) ? it.clone(schema2) : it);
      if (this.range)
        copy.range = this.range.slice();
      return copy;
    }
    /**
     * Adds a value to the collection. For `!!map` and `!!omap` the value must
     * be a Pair instance or a `{ key, value }` object, which may not have a key
     * that already exists in the map.
     */
    addIn(path, value) {
      if (isEmptyPath(path))
        this.add(value);
      else {
        const [key, ...rest] = path;
        const node2 = this.get(key, true);
        if (identity2.isCollection(node2))
          node2.addIn(rest, value);
        else if (node2 === void 0 && this.schema)
          this.set(key, collectionFromPath(this.schema, rest, value));
        else
          throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
      }
    }
    /**
     * Removes a value from the collection.
     * @returns `true` if the item was found and removed.
     */
    deleteIn(path) {
      const [key, ...rest] = path;
      if (rest.length === 0)
        return this.delete(key);
      const node2 = this.get(key, true);
      if (identity2.isCollection(node2))
        return node2.deleteIn(rest);
      else
        throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
    }
    /**
     * Returns item at `key`, or `undefined` if not found. By default unwraps
     * scalar values from their surrounding node; to disable set `keepScalar` to
     * `true` (collections are always returned intact).
     */
    getIn(path, keepScalar) {
      const [key, ...rest] = path;
      const node2 = this.get(key, true);
      if (rest.length === 0)
        return !keepScalar && identity2.isScalar(node2) ? node2.value : node2;
      else
        return identity2.isCollection(node2) ? node2.getIn(rest, keepScalar) : void 0;
    }
    hasAllNullValues(allowScalar) {
      return this.items.every((node2) => {
        if (!identity2.isPair(node2))
          return false;
        const n = node2.value;
        return n == null || allowScalar && identity2.isScalar(n) && n.value == null && !n.commentBefore && !n.comment && !n.tag;
      });
    }
    /**
     * Checks if the collection includes a value with the key `key`.
     */
    hasIn(path) {
      const [key, ...rest] = path;
      if (rest.length === 0)
        return this.has(key);
      const node2 = this.get(key, true);
      return identity2.isCollection(node2) ? node2.hasIn(rest) : false;
    }
    /**
     * Sets a value in this collection. For `!!set`, `value` needs to be a
     * boolean to add/remove the item from the set.
     */
    setIn(path, value) {
      const [key, ...rest] = path;
      if (rest.length === 0) {
        this.set(key, value);
      } else {
        const node2 = this.get(key, true);
        if (identity2.isCollection(node2))
          node2.setIn(rest, value);
        else if (node2 === void 0 && this.schema)
          this.set(key, collectionFromPath(this.schema, rest, value));
        else
          throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
      }
    }
  };
  Collection.Collection = Collection$1;
  Collection.collectionFromPath = collectionFromPath;
  Collection.isEmptyPath = isEmptyPath;
  return Collection;
}
var Pair = {};
var stringifyPair = {};
var stringify = {};
var stringifyComment = {};
var hasRequiredStringifyComment;
function requireStringifyComment() {
  if (hasRequiredStringifyComment) return stringifyComment;
  hasRequiredStringifyComment = 1;
  const stringifyComment$1 = (str2) => str2.replace(/^(?!$)(?: $)?/gm, "#");
  function indentComment(comment, indent) {
    if (/^\n+$/.test(comment))
      return comment.substring(1);
    return indent ? comment.replace(/^(?! *$)/gm, indent) : comment;
  }
  const lineComment = (str2, indent, comment) => str2.endsWith("\n") ? indentComment(comment, indent) : comment.includes("\n") ? "\n" + indentComment(comment, indent) : (str2.endsWith(" ") ? "" : " ") + comment;
  stringifyComment.indentComment = indentComment;
  stringifyComment.lineComment = lineComment;
  stringifyComment.stringifyComment = stringifyComment$1;
  return stringifyComment;
}
var stringifyString = {};
var foldFlowLines = {};
var hasRequiredFoldFlowLines;
function requireFoldFlowLines() {
  if (hasRequiredFoldFlowLines) return foldFlowLines;
  hasRequiredFoldFlowLines = 1;
  const FOLD_FLOW = "flow";
  const FOLD_BLOCK = "block";
  const FOLD_QUOTED = "quoted";
  function foldFlowLines$1(text2, indent, mode = "flow", { indentAtStart, lineWidth = 80, minContentWidth = 20, onFold, onOverflow } = {}) {
    if (!lineWidth || lineWidth < 0)
      return text2;
    if (lineWidth < minContentWidth)
      minContentWidth = 0;
    const endStep = Math.max(1 + minContentWidth, 1 + lineWidth - indent.length);
    if (text2.length <= endStep)
      return text2;
    const folds = [];
    const escapedFolds = {};
    let end = lineWidth - indent.length;
    if (typeof indentAtStart === "number") {
      if (indentAtStart > lineWidth - Math.max(2, minContentWidth))
        folds.push(0);
      else
        end = lineWidth - indentAtStart;
    }
    let split = void 0;
    let prev = void 0;
    let overflow = false;
    let i = -1;
    let escStart = -1;
    let escEnd = -1;
    if (mode === FOLD_BLOCK) {
      i = consumeMoreIndentedLines(text2, i, indent.length);
      if (i !== -1)
        end = i + endStep;
    }
    for (let ch; ch = text2[i += 1]; ) {
      if (mode === FOLD_QUOTED && ch === "\\") {
        escStart = i;
        switch (text2[i + 1]) {
          case "x":
            i += 3;
            break;
          case "u":
            i += 5;
            break;
          case "U":
            i += 9;
            break;
          default:
            i += 1;
        }
        escEnd = i;
      }
      if (ch === "\n") {
        if (mode === FOLD_BLOCK)
          i = consumeMoreIndentedLines(text2, i, indent.length);
        end = i + indent.length + endStep;
        split = void 0;
      } else {
        if (ch === " " && prev && prev !== " " && prev !== "\n" && prev !== "	") {
          const next = text2[i + 1];
          if (next && next !== " " && next !== "\n" && next !== "	")
            split = i;
        }
        if (i >= end) {
          if (split) {
            folds.push(split);
            end = split + endStep;
            split = void 0;
          } else if (mode === FOLD_QUOTED) {
            while (prev === " " || prev === "	") {
              prev = ch;
              ch = text2[i += 1];
              overflow = true;
            }
            const j = i > escEnd + 1 ? i - 2 : escStart - 1;
            if (escapedFolds[j])
              return text2;
            folds.push(j);
            escapedFolds[j] = true;
            end = j + endStep;
            split = void 0;
          } else {
            overflow = true;
          }
        }
      }
      prev = ch;
    }
    if (overflow && onOverflow)
      onOverflow();
    if (folds.length === 0)
      return text2;
    if (onFold)
      onFold();
    let res = text2.slice(0, folds[0]);
    for (let i2 = 0; i2 < folds.length; ++i2) {
      const fold = folds[i2];
      const end2 = folds[i2 + 1] || text2.length;
      if (fold === 0)
        res = `
${indent}${text2.slice(0, end2)}`;
      else {
        if (mode === FOLD_QUOTED && escapedFolds[fold])
          res += `${text2[fold]}\\`;
        res += `
${indent}${text2.slice(fold + 1, end2)}`;
      }
    }
    return res;
  }
  function consumeMoreIndentedLines(text2, i, indent) {
    let end = i;
    let start = i + 1;
    let ch = text2[start];
    while (ch === " " || ch === "	") {
      if (i < start + indent) {
        ch = text2[++i];
      } else {
        do {
          ch = text2[++i];
        } while (ch && ch !== "\n");
        end = i;
        start = i + 1;
        ch = text2[start];
      }
    }
    return end;
  }
  foldFlowLines.FOLD_BLOCK = FOLD_BLOCK;
  foldFlowLines.FOLD_FLOW = FOLD_FLOW;
  foldFlowLines.FOLD_QUOTED = FOLD_QUOTED;
  foldFlowLines.foldFlowLines = foldFlowLines$1;
  return foldFlowLines;
}
var hasRequiredStringifyString;
function requireStringifyString() {
  if (hasRequiredStringifyString) return stringifyString;
  hasRequiredStringifyString = 1;
  var Scalar2 = requireScalar();
  var foldFlowLines2 = requireFoldFlowLines();
  const getFoldOptions = (ctx, isBlock) => ({
    indentAtStart: isBlock ? ctx.indent.length : ctx.indentAtStart,
    lineWidth: ctx.options.lineWidth,
    minContentWidth: ctx.options.minContentWidth
  });
  const containsDocumentMarker = (str2) => /^(%|---|\.\.\.)/m.test(str2);
  function lineLengthOverLimit(str2, lineWidth, indentLength) {
    if (!lineWidth || lineWidth < 0)
      return false;
    const limit = lineWidth - indentLength;
    const strLen = str2.length;
    if (strLen <= limit)
      return false;
    for (let i = 0, start = 0; i < strLen; ++i) {
      if (str2[i] === "\n") {
        if (i - start > limit)
          return true;
        start = i + 1;
        if (strLen - start <= limit)
          return false;
      }
    }
    return true;
  }
  function doubleQuotedString(value, ctx) {
    const json = JSON.stringify(value);
    if (ctx.options.doubleQuotedAsJSON)
      return json;
    const { implicitKey } = ctx;
    const minMultiLineLength = ctx.options.doubleQuotedMinMultiLineLength;
    const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
    let str2 = "";
    let start = 0;
    for (let i = 0, ch = json[i]; ch; ch = json[++i]) {
      if (ch === " " && json[i + 1] === "\\" && json[i + 2] === "n") {
        str2 += json.slice(start, i) + "\\ ";
        i += 1;
        start = i;
        ch = "\\";
      }
      if (ch === "\\")
        switch (json[i + 1]) {
          case "u":
            {
              str2 += json.slice(start, i);
              const code = json.substr(i + 2, 4);
              switch (code) {
                case "0000":
                  str2 += "\\0";
                  break;
                case "0007":
                  str2 += "\\a";
                  break;
                case "000b":
                  str2 += "\\v";
                  break;
                case "001b":
                  str2 += "\\e";
                  break;
                case "0085":
                  str2 += "\\N";
                  break;
                case "00a0":
                  str2 += "\\_";
                  break;
                case "2028":
                  str2 += "\\L";
                  break;
                case "2029":
                  str2 += "\\P";
                  break;
                default:
                  if (code.substr(0, 2) === "00")
                    str2 += "\\x" + code.substr(2);
                  else
                    str2 += json.substr(i, 6);
              }
              i += 5;
              start = i + 1;
            }
            break;
          case "n":
            if (implicitKey || json[i + 2] === '"' || json.length < minMultiLineLength) {
              i += 1;
            } else {
              str2 += json.slice(start, i) + "\n\n";
              while (json[i + 2] === "\\" && json[i + 3] === "n" && json[i + 4] !== '"') {
                str2 += "\n";
                i += 2;
              }
              str2 += indent;
              if (json[i + 2] === " ")
                str2 += "\\";
              i += 1;
              start = i + 1;
            }
            break;
          default:
            i += 1;
        }
    }
    str2 = start ? str2 + json.slice(start) : json;
    return implicitKey ? str2 : foldFlowLines2.foldFlowLines(str2, indent, foldFlowLines2.FOLD_QUOTED, getFoldOptions(ctx, false));
  }
  function singleQuotedString(value, ctx) {
    if (ctx.options.singleQuote === false || ctx.implicitKey && value.includes("\n") || /[ \t]\n|\n[ \t]/.test(value))
      return doubleQuotedString(value, ctx);
    const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
    const res = "'" + value.replace(/'/g, "''").replace(/\n+/g, `$&
${indent}`) + "'";
    return ctx.implicitKey ? res : foldFlowLines2.foldFlowLines(res, indent, foldFlowLines2.FOLD_FLOW, getFoldOptions(ctx, false));
  }
  function quotedString(value, ctx) {
    const { singleQuote } = ctx.options;
    let qs;
    if (singleQuote === false)
      qs = doubleQuotedString;
    else {
      const hasDouble = value.includes('"');
      const hasSingle = value.includes("'");
      if (hasDouble && !hasSingle)
        qs = singleQuotedString;
      else if (hasSingle && !hasDouble)
        qs = doubleQuotedString;
      else
        qs = singleQuote ? singleQuotedString : doubleQuotedString;
    }
    return qs(value, ctx);
  }
  let blockEndNewlines;
  try {
    blockEndNewlines = new RegExp("(^|(?<!\n))\n+(?!\n|$)", "g");
  } catch {
    blockEndNewlines = /\n+(?!\n|$)/g;
  }
  function blockString({ comment, type, value }, ctx, onComment, onChompKeep) {
    const { blockQuote, commentString, lineWidth } = ctx.options;
    if (!blockQuote || /\n[\t ]+$/.test(value)) {
      return quotedString(value, ctx);
    }
    const indent = ctx.indent || (ctx.forceBlockIndent || containsDocumentMarker(value) ? "  " : "");
    const literal = blockQuote === "literal" ? true : blockQuote === "folded" || type === Scalar2.Scalar.BLOCK_FOLDED ? false : type === Scalar2.Scalar.BLOCK_LITERAL ? true : !lineLengthOverLimit(value, lineWidth, indent.length);
    if (!value)
      return literal ? "|\n" : ">\n";
    let chomp;
    let endStart;
    for (endStart = value.length; endStart > 0; --endStart) {
      const ch = value[endStart - 1];
      if (ch !== "\n" && ch !== "	" && ch !== " ")
        break;
    }
    let end = value.substring(endStart);
    const endNlPos = end.indexOf("\n");
    if (endNlPos === -1) {
      chomp = "-";
    } else if (value === end || endNlPos !== end.length - 1) {
      chomp = "+";
      if (onChompKeep)
        onChompKeep();
    } else {
      chomp = "";
    }
    if (end) {
      value = value.slice(0, -end.length);
      if (end[end.length - 1] === "\n")
        end = end.slice(0, -1);
      end = end.replace(blockEndNewlines, `$&${indent}`);
    }
    let startWithSpace = false;
    let startEnd;
    let startNlPos = -1;
    for (startEnd = 0; startEnd < value.length; ++startEnd) {
      const ch = value[startEnd];
      if (ch === " ")
        startWithSpace = true;
      else if (ch === "\n")
        startNlPos = startEnd;
      else
        break;
    }
    let start = value.substring(0, startNlPos < startEnd ? startNlPos + 1 : startEnd);
    if (start) {
      value = value.substring(start.length);
      start = start.replace(/\n+/g, `$&${indent}`);
    }
    const indentSize = indent ? "2" : "1";
    let header = (startWithSpace ? indentSize : "") + chomp;
    if (comment) {
      header += " " + commentString(comment.replace(/ ?[\r\n]+/g, " "));
      if (onComment)
        onComment();
    }
    if (!literal) {
      const foldedValue = value.replace(/\n+/g, "\n$&").replace(/(?:^|\n)([\t ].*)(?:([\n\t ]*)\n(?![\n\t ]))?/g, "$1$2").replace(/\n+/g, `$&${indent}`);
      let literalFallback = false;
      const foldOptions = getFoldOptions(ctx, true);
      if (blockQuote !== "folded" && type !== Scalar2.Scalar.BLOCK_FOLDED) {
        foldOptions.onOverflow = () => {
          literalFallback = true;
        };
      }
      const body = foldFlowLines2.foldFlowLines(`${start}${foldedValue}${end}`, indent, foldFlowLines2.FOLD_BLOCK, foldOptions);
      if (!literalFallback)
        return `>${header}
${indent}${body}`;
    }
    value = value.replace(/\n+/g, `$&${indent}`);
    return `|${header}
${indent}${start}${value}${end}`;
  }
  function plainString(item, ctx, onComment, onChompKeep) {
    const { type, value } = item;
    const { actualString, implicitKey, indent, indentStep, inFlow } = ctx;
    if (implicitKey && value.includes("\n") || inFlow && /[[\]{},]/.test(value)) {
      return quotedString(value, ctx);
    }
    if (/^[\n\t ,[\]{}#&*!|>'"%@`]|^[?-]$|^[?-][ \t]|[\n:][ \t]|[ \t]\n|[\n\t ]#|[\n\t :]$/.test(value)) {
      return implicitKey || inFlow || !value.includes("\n") ? quotedString(value, ctx) : blockString(item, ctx, onComment, onChompKeep);
    }
    if (!implicitKey && !inFlow && type !== Scalar2.Scalar.PLAIN && value.includes("\n")) {
      return blockString(item, ctx, onComment, onChompKeep);
    }
    if (containsDocumentMarker(value)) {
      if (indent === "") {
        ctx.forceBlockIndent = true;
        return blockString(item, ctx, onComment, onChompKeep);
      } else if (implicitKey && indent === indentStep) {
        return quotedString(value, ctx);
      }
    }
    const str2 = value.replace(/\n+/g, `$&
${indent}`);
    if (actualString) {
      const test = (tag) => tag.default && tag.tag !== "tag:yaml.org,2002:str" && tag.test?.test(str2);
      const { compat, tags: tags2 } = ctx.doc.schema;
      if (tags2.some(test) || compat?.some(test))
        return quotedString(value, ctx);
    }
    return implicitKey ? str2 : foldFlowLines2.foldFlowLines(str2, indent, foldFlowLines2.FOLD_FLOW, getFoldOptions(ctx, false));
  }
  function stringifyString$1(item, ctx, onComment, onChompKeep) {
    const { implicitKey, inFlow } = ctx;
    const ss = typeof item.value === "string" ? item : Object.assign({}, item, { value: String(item.value) });
    let { type } = item;
    if (type !== Scalar2.Scalar.QUOTE_DOUBLE) {
      if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u{D800}-\u{DFFF}]/u.test(ss.value))
        type = Scalar2.Scalar.QUOTE_DOUBLE;
    }
    const _stringify = (_type) => {
      switch (_type) {
        case Scalar2.Scalar.BLOCK_FOLDED:
        case Scalar2.Scalar.BLOCK_LITERAL:
          return implicitKey || inFlow ? quotedString(ss.value, ctx) : blockString(ss, ctx, onComment, onChompKeep);
        case Scalar2.Scalar.QUOTE_DOUBLE:
          return doubleQuotedString(ss.value, ctx);
        case Scalar2.Scalar.QUOTE_SINGLE:
          return singleQuotedString(ss.value, ctx);
        case Scalar2.Scalar.PLAIN:
          return plainString(ss, ctx, onComment, onChompKeep);
        default:
          return null;
      }
    };
    let res = _stringify(type);
    if (res === null) {
      const { defaultKeyType, defaultStringType } = ctx.options;
      const t = implicitKey && defaultKeyType || defaultStringType;
      res = _stringify(t);
      if (res === null)
        throw new Error(`Unsupported default string type ${t}`);
    }
    return res;
  }
  stringifyString.stringifyString = stringifyString$1;
  return stringifyString;
}
var hasRequiredStringify;
function requireStringify() {
  if (hasRequiredStringify) return stringify;
  hasRequiredStringify = 1;
  var anchors2 = requireAnchors();
  var identity2 = requireIdentity();
  var stringifyComment2 = requireStringifyComment();
  var stringifyString2 = requireStringifyString();
  function createStringifyContext(doc, options) {
    const opt = Object.assign({
      blockQuote: true,
      commentString: stringifyComment2.stringifyComment,
      defaultKeyType: null,
      defaultStringType: "PLAIN",
      directives: null,
      doubleQuotedAsJSON: false,
      doubleQuotedMinMultiLineLength: 40,
      falseStr: "false",
      flowCollectionPadding: true,
      indentSeq: true,
      lineWidth: 80,
      minContentWidth: 20,
      nullStr: "null",
      simpleKeys: false,
      singleQuote: null,
      trailingComma: false,
      trueStr: "true",
      verifyAliasOrder: true
    }, doc.schema.toStringOptions, options);
    let inFlow;
    switch (opt.collectionStyle) {
      case "block":
        inFlow = false;
        break;
      case "flow":
        inFlow = true;
        break;
      default:
        inFlow = null;
    }
    return {
      anchors: /* @__PURE__ */ new Set(),
      doc,
      flowCollectionPadding: opt.flowCollectionPadding ? " " : "",
      indent: "",
      indentStep: typeof opt.indent === "number" ? " ".repeat(opt.indent) : "  ",
      inFlow,
      options: opt
    };
  }
  function getTagObject(tags2, item) {
    if (item.tag) {
      const match = tags2.filter((t) => t.tag === item.tag);
      if (match.length > 0)
        return match.find((t) => t.format === item.format) ?? match[0];
    }
    let tagObj = void 0;
    let obj;
    if (identity2.isScalar(item)) {
      obj = item.value;
      let match = tags2.filter((t) => t.identify?.(obj));
      if (match.length > 1) {
        const testMatch = match.filter((t) => t.test);
        if (testMatch.length > 0)
          match = testMatch;
      }
      tagObj = match.find((t) => t.format === item.format) ?? match.find((t) => !t.format);
    } else {
      obj = item;
      tagObj = tags2.find((t) => t.nodeClass && obj instanceof t.nodeClass);
    }
    if (!tagObj) {
      const name = obj?.constructor?.name ?? (obj === null ? "null" : typeof obj);
      throw new Error(`Tag not resolved for ${name} value`);
    }
    return tagObj;
  }
  function stringifyProps(node2, tagObj, { anchors: anchors$1, doc }) {
    if (!doc.directives)
      return "";
    const props = [];
    const anchor = (identity2.isScalar(node2) || identity2.isCollection(node2)) && node2.anchor;
    if (anchor && anchors2.anchorIsValid(anchor)) {
      anchors$1.add(anchor);
      props.push(`&${anchor}`);
    }
    const tag = node2.tag ?? (tagObj.default ? null : tagObj.tag);
    if (tag)
      props.push(doc.directives.tagString(tag));
    return props.join(" ");
  }
  function stringify$1(item, ctx, onComment, onChompKeep) {
    if (identity2.isPair(item))
      return item.toString(ctx, onComment, onChompKeep);
    if (identity2.isAlias(item)) {
      if (ctx.doc.directives)
        return item.toString(ctx);
      if (ctx.resolvedAliases?.has(item)) {
        throw new TypeError(`Cannot stringify circular structure without alias nodes`);
      } else {
        if (ctx.resolvedAliases)
          ctx.resolvedAliases.add(item);
        else
          ctx.resolvedAliases = /* @__PURE__ */ new Set([item]);
        item = item.resolve(ctx.doc);
      }
    }
    let tagObj = void 0;
    const node2 = identity2.isNode(item) ? item : ctx.doc.createNode(item, { onTagObj: (o) => tagObj = o });
    tagObj ?? (tagObj = getTagObject(ctx.doc.schema.tags, node2));
    const props = stringifyProps(node2, tagObj, ctx);
    if (props.length > 0)
      ctx.indentAtStart = (ctx.indentAtStart ?? 0) + props.length + 1;
    const str2 = typeof tagObj.stringify === "function" ? tagObj.stringify(node2, ctx, onComment, onChompKeep) : identity2.isScalar(node2) ? stringifyString2.stringifyString(node2, ctx, onComment, onChompKeep) : node2.toString(ctx, onComment, onChompKeep);
    if (!props)
      return str2;
    return identity2.isScalar(node2) || str2[0] === "{" || str2[0] === "[" ? `${props} ${str2}` : `${props}
${ctx.indent}${str2}`;
  }
  stringify.createStringifyContext = createStringifyContext;
  stringify.stringify = stringify$1;
  return stringify;
}
var hasRequiredStringifyPair;
function requireStringifyPair() {
  if (hasRequiredStringifyPair) return stringifyPair;
  hasRequiredStringifyPair = 1;
  var identity2 = requireIdentity();
  var Scalar2 = requireScalar();
  var stringify2 = requireStringify();
  var stringifyComment2 = requireStringifyComment();
  function stringifyPair$1({ key, value }, ctx, onComment, onChompKeep) {
    const { allNullValues, doc, indent, indentStep, options: { commentString, indentSeq, simpleKeys } } = ctx;
    let keyComment = identity2.isNode(key) && key.comment || null;
    if (simpleKeys) {
      if (keyComment) {
        throw new Error("With simple keys, key nodes cannot have comments");
      }
      if (identity2.isCollection(key) || !identity2.isNode(key) && typeof key === "object") {
        const msg = "With simple keys, collection cannot be used as a key value";
        throw new Error(msg);
      }
    }
    let explicitKey = !simpleKeys && (!key || keyComment && value == null && !ctx.inFlow || identity2.isCollection(key) || (identity2.isScalar(key) ? key.type === Scalar2.Scalar.BLOCK_FOLDED || key.type === Scalar2.Scalar.BLOCK_LITERAL : typeof key === "object"));
    ctx = Object.assign({}, ctx, {
      allNullValues: false,
      implicitKey: !explicitKey && (simpleKeys || !allNullValues),
      indent: indent + indentStep
    });
    let keyCommentDone = false;
    let chompKeep = false;
    let str2 = stringify2.stringify(key, ctx, () => keyCommentDone = true, () => chompKeep = true);
    if (!explicitKey && !ctx.inFlow && str2.length > 1024) {
      if (simpleKeys)
        throw new Error("With simple keys, single line scalar must not span more than 1024 characters");
      explicitKey = true;
    }
    if (ctx.inFlow) {
      if (allNullValues || value == null) {
        if (keyCommentDone && onComment)
          onComment();
        return str2 === "" ? "?" : explicitKey ? `? ${str2}` : str2;
      }
    } else if (allNullValues && !simpleKeys || value == null && explicitKey) {
      str2 = `? ${str2}`;
      if (keyComment && !keyCommentDone) {
        str2 += stringifyComment2.lineComment(str2, ctx.indent, commentString(keyComment));
      } else if (chompKeep && onChompKeep)
        onChompKeep();
      return str2;
    }
    if (keyCommentDone)
      keyComment = null;
    if (explicitKey) {
      if (keyComment)
        str2 += stringifyComment2.lineComment(str2, ctx.indent, commentString(keyComment));
      str2 = `? ${str2}
${indent}:`;
    } else {
      str2 = `${str2}:`;
      if (keyComment)
        str2 += stringifyComment2.lineComment(str2, ctx.indent, commentString(keyComment));
    }
    let vsb, vcb, valueComment;
    if (identity2.isNode(value)) {
      vsb = !!value.spaceBefore;
      vcb = value.commentBefore;
      valueComment = value.comment;
    } else {
      vsb = false;
      vcb = null;
      valueComment = null;
      if (value && typeof value === "object")
        value = doc.createNode(value);
    }
    ctx.implicitKey = false;
    if (!explicitKey && !keyComment && identity2.isScalar(value))
      ctx.indentAtStart = str2.length + 1;
    chompKeep = false;
    if (!indentSeq && indentStep.length >= 2 && !ctx.inFlow && !explicitKey && identity2.isSeq(value) && !value.flow && !value.tag && !value.anchor) {
      ctx.indent = ctx.indent.substring(2);
    }
    let valueCommentDone = false;
    const valueStr = stringify2.stringify(value, ctx, () => valueCommentDone = true, () => chompKeep = true);
    let ws = " ";
    if (keyComment || vsb || vcb) {
      ws = vsb ? "\n" : "";
      if (vcb) {
        const cs = commentString(vcb);
        ws += `
${stringifyComment2.indentComment(cs, ctx.indent)}`;
      }
      if (valueStr === "" && !ctx.inFlow) {
        if (ws === "\n" && valueComment)
          ws = "\n\n";
      } else {
        ws += `
${ctx.indent}`;
      }
    } else if (!explicitKey && identity2.isCollection(value)) {
      const vs0 = valueStr[0];
      const nl0 = valueStr.indexOf("\n");
      const hasNewline = nl0 !== -1;
      const flow = ctx.inFlow ?? value.flow ?? value.items.length === 0;
      if (hasNewline || !flow) {
        let hasPropsLine = false;
        if (hasNewline && (vs0 === "&" || vs0 === "!")) {
          let sp0 = valueStr.indexOf(" ");
          if (vs0 === "&" && sp0 !== -1 && sp0 < nl0 && valueStr[sp0 + 1] === "!") {
            sp0 = valueStr.indexOf(" ", sp0 + 1);
          }
          if (sp0 === -1 || nl0 < sp0)
            hasPropsLine = true;
        }
        if (!hasPropsLine)
          ws = `
${ctx.indent}`;
      }
    } else if (valueStr === "" || valueStr[0] === "\n") {
      ws = "";
    }
    str2 += ws + valueStr;
    if (ctx.inFlow) {
      if (valueCommentDone && onComment)
        onComment();
    } else if (valueComment && !valueCommentDone) {
      str2 += stringifyComment2.lineComment(str2, ctx.indent, commentString(valueComment));
    } else if (chompKeep && onChompKeep) {
      onChompKeep();
    }
    return str2;
  }
  stringifyPair.stringifyPair = stringifyPair$1;
  return stringifyPair;
}
var addPairToJSMap = {};
var log = {};
var hasRequiredLog;
function requireLog() {
  if (hasRequiredLog) return log;
  hasRequiredLog = 1;
  var node_process = require$$0;
  function debug(logLevel, ...messages) {
    if (logLevel === "debug")
      console.log(...messages);
  }
  function warn(logLevel, warning) {
    if (logLevel === "debug" || logLevel === "warn") {
      if (typeof node_process.emitWarning === "function")
        node_process.emitWarning(warning);
      else
        console.warn(warning);
    }
  }
  log.debug = debug;
  log.warn = warn;
  return log;
}
var merge = {};
var hasRequiredMerge;
function requireMerge() {
  if (hasRequiredMerge) return merge;
  hasRequiredMerge = 1;
  var identity2 = requireIdentity();
  var Scalar2 = requireScalar();
  const MERGE_KEY = "<<";
  const merge$1 = {
    identify: (value) => value === MERGE_KEY || typeof value === "symbol" && value.description === MERGE_KEY,
    default: "key",
    tag: "tag:yaml.org,2002:merge",
    test: /^<<$/,
    resolve: () => Object.assign(new Scalar2.Scalar(Symbol(MERGE_KEY)), {
      addToJSMap: addMergeToJSMap
    }),
    stringify: () => MERGE_KEY
  };
  const isMergeKey = (ctx, key) => (merge$1.identify(key) || identity2.isScalar(key) && (!key.type || key.type === Scalar2.Scalar.PLAIN) && merge$1.identify(key.value)) && ctx?.doc.schema.tags.some((tag) => tag.tag === merge$1.tag && tag.default);
  function addMergeToJSMap(ctx, map2, value) {
    const source = resolveAliasValue(ctx, value);
    if (identity2.isSeq(source))
      for (const it of source.items)
        mergeValue(ctx, map2, it);
    else if (Array.isArray(source))
      for (const it of source)
        mergeValue(ctx, map2, it);
    else
      mergeValue(ctx, map2, source);
  }
  function mergeValue(ctx, map2, value) {
    const source = resolveAliasValue(ctx, value);
    if (!identity2.isMap(source))
      throw new Error("Merge sources must be maps or map aliases");
    const srcMap = source.toJSON(null, ctx, Map);
    for (const [key, value2] of srcMap) {
      if (map2 instanceof Map) {
        if (!map2.has(key))
          map2.set(key, value2);
      } else if (map2 instanceof Set) {
        map2.add(key);
      } else if (!Object.prototype.hasOwnProperty.call(map2, key)) {
        Object.defineProperty(map2, key, {
          value: value2,
          writable: true,
          enumerable: true,
          configurable: true
        });
      }
    }
    return map2;
  }
  function resolveAliasValue(ctx, value) {
    return ctx && identity2.isAlias(value) ? value.resolve(ctx.doc, ctx) : value;
  }
  merge.addMergeToJSMap = addMergeToJSMap;
  merge.isMergeKey = isMergeKey;
  merge.merge = merge$1;
  return merge;
}
var hasRequiredAddPairToJSMap;
function requireAddPairToJSMap() {
  if (hasRequiredAddPairToJSMap) return addPairToJSMap;
  hasRequiredAddPairToJSMap = 1;
  var log2 = requireLog();
  var merge2 = requireMerge();
  var stringify2 = requireStringify();
  var identity2 = requireIdentity();
  var toJS2 = requireToJS();
  function addPairToJSMap$1(ctx, map2, { key, value }) {
    if (identity2.isNode(key) && key.addToJSMap)
      key.addToJSMap(ctx, map2, value);
    else if (merge2.isMergeKey(ctx, key))
      merge2.addMergeToJSMap(ctx, map2, value);
    else {
      const jsKey = toJS2.toJS(key, "", ctx);
      if (map2 instanceof Map) {
        map2.set(jsKey, toJS2.toJS(value, jsKey, ctx));
      } else if (map2 instanceof Set) {
        map2.add(jsKey);
      } else {
        const stringKey = stringifyKey(key, jsKey, ctx);
        const jsValue = toJS2.toJS(value, stringKey, ctx);
        if (stringKey in map2)
          Object.defineProperty(map2, stringKey, {
            value: jsValue,
            writable: true,
            enumerable: true,
            configurable: true
          });
        else
          map2[stringKey] = jsValue;
      }
    }
    return map2;
  }
  function stringifyKey(key, jsKey, ctx) {
    if (jsKey === null)
      return "";
    if (typeof jsKey !== "object")
      return String(jsKey);
    if (identity2.isNode(key) && ctx?.doc) {
      const strCtx = stringify2.createStringifyContext(ctx.doc, {});
      strCtx.anchors = /* @__PURE__ */ new Set();
      for (const node2 of ctx.anchors.keys())
        strCtx.anchors.add(node2.anchor);
      strCtx.inFlow = true;
      strCtx.inStringifyKey = true;
      const strKey = key.toString(strCtx);
      if (!ctx.mapKeyWarned) {
        let jsonStr = JSON.stringify(strKey);
        if (jsonStr.length > 40)
          jsonStr = jsonStr.substring(0, 36) + '..."';
        log2.warn(ctx.doc.options.logLevel, `Keys with collection values will be stringified due to JS Object restrictions: ${jsonStr}. Set mapAsMap: true to use object keys.`);
        ctx.mapKeyWarned = true;
      }
      return strKey;
    }
    return JSON.stringify(jsKey);
  }
  addPairToJSMap.addPairToJSMap = addPairToJSMap$1;
  return addPairToJSMap;
}
var hasRequiredPair;
function requirePair() {
  if (hasRequiredPair) return Pair;
  hasRequiredPair = 1;
  var createNode2 = requireCreateNode();
  var stringifyPair2 = requireStringifyPair();
  var addPairToJSMap2 = requireAddPairToJSMap();
  var identity2 = requireIdentity();
  function createPair(key, value, ctx) {
    const k = createNode2.createNode(key, void 0, ctx);
    const v = createNode2.createNode(value, void 0, ctx);
    return new Pair$1(k, v);
  }
  let Pair$1 = class Pair2 {
    constructor(key, value = null) {
      Object.defineProperty(this, identity2.NODE_TYPE, { value: identity2.PAIR });
      this.key = key;
      this.value = value;
    }
    clone(schema2) {
      let { key, value } = this;
      if (identity2.isNode(key))
        key = key.clone(schema2);
      if (identity2.isNode(value))
        value = value.clone(schema2);
      return new Pair2(key, value);
    }
    toJSON(_, ctx) {
      const pair = ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
      return addPairToJSMap2.addPairToJSMap(ctx, pair, this);
    }
    toString(ctx, onComment, onChompKeep) {
      return ctx?.doc ? stringifyPair2.stringifyPair(this, ctx, onComment, onChompKeep) : JSON.stringify(this);
    }
  };
  Pair.Pair = Pair$1;
  Pair.createPair = createPair;
  return Pair;
}
var Schema = {};
var map = {};
var YAMLMap = {};
var stringifyCollection = {};
var hasRequiredStringifyCollection;
function requireStringifyCollection() {
  if (hasRequiredStringifyCollection) return stringifyCollection;
  hasRequiredStringifyCollection = 1;
  var identity2 = requireIdentity();
  var stringify2 = requireStringify();
  var stringifyComment2 = requireStringifyComment();
  function stringifyCollection$1(collection, ctx, options) {
    const flow = ctx.inFlow ?? collection.flow;
    const stringify3 = flow ? stringifyFlowCollection : stringifyBlockCollection;
    return stringify3(collection, ctx, options);
  }
  function stringifyBlockCollection({ comment, items }, ctx, { blockItemPrefix, flowChars, itemIndent, onChompKeep, onComment }) {
    const { indent, options: { commentString } } = ctx;
    const itemCtx = Object.assign({}, ctx, { indent: itemIndent, type: null });
    let chompKeep = false;
    const lines = [];
    for (let i = 0; i < items.length; ++i) {
      const item = items[i];
      let comment2 = null;
      if (identity2.isNode(item)) {
        if (!chompKeep && item.spaceBefore)
          lines.push("");
        addCommentBefore(ctx, lines, item.commentBefore, chompKeep);
        if (item.comment)
          comment2 = item.comment;
      } else if (identity2.isPair(item)) {
        const ik = identity2.isNode(item.key) ? item.key : null;
        if (ik) {
          if (!chompKeep && ik.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, ik.commentBefore, chompKeep);
        }
      }
      chompKeep = false;
      let str3 = stringify2.stringify(item, itemCtx, () => comment2 = null, () => chompKeep = true);
      if (comment2)
        str3 += stringifyComment2.lineComment(str3, itemIndent, commentString(comment2));
      if (chompKeep && comment2)
        chompKeep = false;
      lines.push(blockItemPrefix + str3);
    }
    let str2;
    if (lines.length === 0) {
      str2 = flowChars.start + flowChars.end;
    } else {
      str2 = lines[0];
      for (let i = 1; i < lines.length; ++i) {
        const line = lines[i];
        str2 += line ? `
${indent}${line}` : "\n";
      }
    }
    if (comment) {
      str2 += "\n" + stringifyComment2.indentComment(commentString(comment), indent);
      if (onComment)
        onComment();
    } else if (chompKeep && onChompKeep)
      onChompKeep();
    return str2;
  }
  function stringifyFlowCollection({ items }, ctx, { flowChars, itemIndent }) {
    const { indent, indentStep, flowCollectionPadding: fcPadding, options: { commentString } } = ctx;
    itemIndent += indentStep;
    const itemCtx = Object.assign({}, ctx, {
      indent: itemIndent,
      inFlow: true,
      type: null
    });
    let reqNewline = false;
    let linesAtValue = 0;
    const lines = [];
    for (let i = 0; i < items.length; ++i) {
      const item = items[i];
      let comment = null;
      if (identity2.isNode(item)) {
        if (item.spaceBefore)
          lines.push("");
        addCommentBefore(ctx, lines, item.commentBefore, false);
        if (item.comment)
          comment = item.comment;
      } else if (identity2.isPair(item)) {
        const ik = identity2.isNode(item.key) ? item.key : null;
        if (ik) {
          if (ik.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, ik.commentBefore, false);
          if (ik.comment)
            reqNewline = true;
        }
        const iv = identity2.isNode(item.value) ? item.value : null;
        if (iv) {
          if (iv.comment)
            comment = iv.comment;
          if (iv.commentBefore)
            reqNewline = true;
        } else if (item.value == null && ik?.comment) {
          comment = ik.comment;
        }
      }
      if (comment)
        reqNewline = true;
      let str2 = stringify2.stringify(item, itemCtx, () => comment = null);
      reqNewline || (reqNewline = lines.length > linesAtValue || str2.includes("\n"));
      if (i < items.length - 1) {
        str2 += ",";
      } else if (ctx.options.trailingComma) {
        if (ctx.options.lineWidth > 0) {
          reqNewline || (reqNewline = lines.reduce((sum, line) => sum + line.length + 2, 2) + (str2.length + 2) > ctx.options.lineWidth);
        }
        if (reqNewline) {
          str2 += ",";
        }
      }
      if (comment)
        str2 += stringifyComment2.lineComment(str2, itemIndent, commentString(comment));
      lines.push(str2);
      linesAtValue = lines.length;
    }
    const { start, end } = flowChars;
    if (lines.length === 0) {
      return start + end;
    } else {
      if (!reqNewline) {
        const len = lines.reduce((sum, line) => sum + line.length + 2, 2);
        reqNewline = ctx.options.lineWidth > 0 && len > ctx.options.lineWidth;
      }
      if (reqNewline) {
        let str2 = start;
        for (const line of lines)
          str2 += line ? `
${indentStep}${indent}${line}` : "\n";
        return `${str2}
${indent}${end}`;
      } else {
        return `${start}${fcPadding}${lines.join(" ")}${fcPadding}${end}`;
      }
    }
  }
  function addCommentBefore({ indent, options: { commentString } }, lines, comment, chompKeep) {
    if (comment && chompKeep)
      comment = comment.replace(/^\n+/, "");
    if (comment) {
      const ic = stringifyComment2.indentComment(commentString(comment), indent);
      lines.push(ic.trimStart());
    }
  }
  stringifyCollection.stringifyCollection = stringifyCollection$1;
  return stringifyCollection;
}
var hasRequiredYAMLMap;
function requireYAMLMap() {
  if (hasRequiredYAMLMap) return YAMLMap;
  hasRequiredYAMLMap = 1;
  var stringifyCollection2 = requireStringifyCollection();
  var addPairToJSMap2 = requireAddPairToJSMap();
  var Collection2 = requireCollection();
  var identity2 = requireIdentity();
  var Pair2 = requirePair();
  var Scalar2 = requireScalar();
  function findPair(items, key) {
    const k = identity2.isScalar(key) ? key.value : key;
    for (const it of items) {
      if (identity2.isPair(it)) {
        if (it.key === key || it.key === k)
          return it;
        if (identity2.isScalar(it.key) && it.key.value === k)
          return it;
      }
    }
    return void 0;
  }
  let YAMLMap$1 = class YAMLMap extends Collection2.Collection {
    static get tagName() {
      return "tag:yaml.org,2002:map";
    }
    constructor(schema2) {
      super(identity2.MAP, schema2);
      this.items = [];
    }
    /**
     * A generic collection parsing method that can be extended
     * to other node classes that inherit from YAMLMap
     */
    static from(schema2, obj, ctx) {
      const { keepUndefined, replacer } = ctx;
      const map2 = new this(schema2);
      const add = (key, value) => {
        if (typeof replacer === "function")
          value = replacer.call(obj, key, value);
        else if (Array.isArray(replacer) && !replacer.includes(key))
          return;
        if (value !== void 0 || keepUndefined)
          map2.items.push(Pair2.createPair(key, value, ctx));
      };
      if (obj instanceof Map) {
        for (const [key, value] of obj)
          add(key, value);
      } else if (obj && typeof obj === "object") {
        for (const key of Object.keys(obj))
          add(key, obj[key]);
      }
      if (typeof schema2.sortMapEntries === "function") {
        map2.items.sort(schema2.sortMapEntries);
      }
      return map2;
    }
    /**
     * Adds a value to the collection.
     *
     * @param overwrite - If not set `true`, using a key that is already in the
     *   collection will throw. Otherwise, overwrites the previous value.
     */
    add(pair, overwrite) {
      let _pair;
      if (identity2.isPair(pair))
        _pair = pair;
      else if (!pair || typeof pair !== "object" || !("key" in pair)) {
        _pair = new Pair2.Pair(pair, pair?.value);
      } else
        _pair = new Pair2.Pair(pair.key, pair.value);
      const prev = findPair(this.items, _pair.key);
      const sortEntries = this.schema?.sortMapEntries;
      if (prev) {
        if (!overwrite)
          throw new Error(`Key ${_pair.key} already set`);
        if (identity2.isScalar(prev.value) && Scalar2.isScalarValue(_pair.value))
          prev.value.value = _pair.value;
        else
          prev.value = _pair.value;
      } else if (sortEntries) {
        const i = this.items.findIndex((item) => sortEntries(_pair, item) < 0);
        if (i === -1)
          this.items.push(_pair);
        else
          this.items.splice(i, 0, _pair);
      } else {
        this.items.push(_pair);
      }
    }
    delete(key) {
      const it = findPair(this.items, key);
      if (!it)
        return false;
      const del = this.items.splice(this.items.indexOf(it), 1);
      return del.length > 0;
    }
    get(key, keepScalar) {
      const it = findPair(this.items, key);
      const node2 = it?.value;
      return (!keepScalar && identity2.isScalar(node2) ? node2.value : node2) ?? void 0;
    }
    has(key) {
      return !!findPair(this.items, key);
    }
    set(key, value) {
      this.add(new Pair2.Pair(key, value), true);
    }
    /**
     * @param ctx - Conversion context, originally set in Document#toJS()
     * @param {Class} Type - If set, forces the returned collection type
     * @returns Instance of Type, Map, or Object
     */
    toJSON(_, ctx, Type) {
      const map2 = Type ? new Type() : ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
      if (ctx?.onCreate)
        ctx.onCreate(map2);
      for (const item of this.items)
        addPairToJSMap2.addPairToJSMap(ctx, map2, item);
      return map2;
    }
    toString(ctx, onComment, onChompKeep) {
      if (!ctx)
        return JSON.stringify(this);
      for (const item of this.items) {
        if (!identity2.isPair(item))
          throw new Error(`Map items must all be pairs; found ${JSON.stringify(item)} instead`);
      }
      if (!ctx.allNullValues && this.hasAllNullValues(false))
        ctx = Object.assign({}, ctx, { allNullValues: true });
      return stringifyCollection2.stringifyCollection(this, ctx, {
        blockItemPrefix: "",
        flowChars: { start: "{", end: "}" },
        itemIndent: ctx.indent || "",
        onChompKeep,
        onComment
      });
    }
  };
  YAMLMap.YAMLMap = YAMLMap$1;
  YAMLMap.findPair = findPair;
  return YAMLMap;
}
var hasRequiredMap;
function requireMap() {
  if (hasRequiredMap) return map;
  hasRequiredMap = 1;
  var identity2 = requireIdentity();
  var YAMLMap2 = requireYAMLMap();
  const map$1 = {
    collection: "map",
    default: true,
    nodeClass: YAMLMap2.YAMLMap,
    tag: "tag:yaml.org,2002:map",
    resolve(map2, onError) {
      if (!identity2.isMap(map2))
        onError("Expected a mapping for this tag");
      return map2;
    },
    createNode: (schema2, obj, ctx) => YAMLMap2.YAMLMap.from(schema2, obj, ctx)
  };
  map.map = map$1;
  return map;
}
var seq = {};
var YAMLSeq = {};
var hasRequiredYAMLSeq;
function requireYAMLSeq() {
  if (hasRequiredYAMLSeq) return YAMLSeq;
  hasRequiredYAMLSeq = 1;
  var createNode2 = requireCreateNode();
  var stringifyCollection2 = requireStringifyCollection();
  var Collection2 = requireCollection();
  var identity2 = requireIdentity();
  var Scalar2 = requireScalar();
  var toJS2 = requireToJS();
  let YAMLSeq$1 = class YAMLSeq extends Collection2.Collection {
    static get tagName() {
      return "tag:yaml.org,2002:seq";
    }
    constructor(schema2) {
      super(identity2.SEQ, schema2);
      this.items = [];
    }
    add(value) {
      this.items.push(value);
    }
    /**
     * Removes a value from the collection.
     *
     * `key` must contain a representation of an integer for this to succeed.
     * It may be wrapped in a `Scalar`.
     *
     * @returns `true` if the item was found and removed.
     */
    delete(key) {
      const idx = asItemIndex(key);
      if (typeof idx !== "number")
        return false;
      const del = this.items.splice(idx, 1);
      return del.length > 0;
    }
    get(key, keepScalar) {
      const idx = asItemIndex(key);
      if (typeof idx !== "number")
        return void 0;
      const it = this.items[idx];
      return !keepScalar && identity2.isScalar(it) ? it.value : it;
    }
    /**
     * Checks if the collection includes a value with the key `key`.
     *
     * `key` must contain a representation of an integer for this to succeed.
     * It may be wrapped in a `Scalar`.
     */
    has(key) {
      const idx = asItemIndex(key);
      return typeof idx === "number" && idx < this.items.length;
    }
    /**
     * Sets a value in this collection. For `!!set`, `value` needs to be a
     * boolean to add/remove the item from the set.
     *
     * If `key` does not contain a representation of an integer, this will throw.
     * It may be wrapped in a `Scalar`.
     */
    set(key, value) {
      const idx = asItemIndex(key);
      if (typeof idx !== "number")
        throw new Error(`Expected a valid index, not ${key}.`);
      const prev = this.items[idx];
      if (identity2.isScalar(prev) && Scalar2.isScalarValue(value))
        prev.value = value;
      else
        this.items[idx] = value;
    }
    toJSON(_, ctx) {
      const seq2 = [];
      if (ctx?.onCreate)
        ctx.onCreate(seq2);
      let i = 0;
      for (const item of this.items)
        seq2.push(toJS2.toJS(item, String(i++), ctx));
      return seq2;
    }
    toString(ctx, onComment, onChompKeep) {
      if (!ctx)
        return JSON.stringify(this);
      return stringifyCollection2.stringifyCollection(this, ctx, {
        blockItemPrefix: "- ",
        flowChars: { start: "[", end: "]" },
        itemIndent: (ctx.indent || "") + "  ",
        onChompKeep,
        onComment
      });
    }
    static from(schema2, obj, ctx) {
      const { replacer } = ctx;
      const seq2 = new this(schema2);
      if (obj && Symbol.iterator in Object(obj)) {
        let i = 0;
        for (let it of obj) {
          if (typeof replacer === "function") {
            const key = obj instanceof Set ? it : String(i++);
            it = replacer.call(obj, key, it);
          }
          seq2.items.push(createNode2.createNode(it, void 0, ctx));
        }
      }
      return seq2;
    }
  };
  function asItemIndex(key) {
    let idx = identity2.isScalar(key) ? key.value : key;
    if (idx && typeof idx === "string")
      idx = Number(idx);
    return typeof idx === "number" && Number.isInteger(idx) && idx >= 0 ? idx : null;
  }
  YAMLSeq.YAMLSeq = YAMLSeq$1;
  return YAMLSeq;
}
var hasRequiredSeq;
function requireSeq() {
  if (hasRequiredSeq) return seq;
  hasRequiredSeq = 1;
  var identity2 = requireIdentity();
  var YAMLSeq2 = requireYAMLSeq();
  const seq$1 = {
    collection: "seq",
    default: true,
    nodeClass: YAMLSeq2.YAMLSeq,
    tag: "tag:yaml.org,2002:seq",
    resolve(seq2, onError) {
      if (!identity2.isSeq(seq2))
        onError("Expected a sequence for this tag");
      return seq2;
    },
    createNode: (schema2, obj, ctx) => YAMLSeq2.YAMLSeq.from(schema2, obj, ctx)
  };
  seq.seq = seq$1;
  return seq;
}
var string = {};
var hasRequiredString;
function requireString() {
  if (hasRequiredString) return string;
  hasRequiredString = 1;
  var stringifyString2 = requireStringifyString();
  const string$1 = {
    identify: (value) => typeof value === "string",
    default: true,
    tag: "tag:yaml.org,2002:str",
    resolve: (str2) => str2,
    stringify(item, ctx, onComment, onChompKeep) {
      ctx = Object.assign({ actualString: true }, ctx);
      return stringifyString2.stringifyString(item, ctx, onComment, onChompKeep);
    }
  };
  string.string = string$1;
  return string;
}
var tags = {};
var _null = {};
var hasRequired_null;
function require_null() {
  if (hasRequired_null) return _null;
  hasRequired_null = 1;
  var Scalar2 = requireScalar();
  const nullTag = {
    identify: (value) => value == null,
    createNode: () => new Scalar2.Scalar(null),
    default: true,
    tag: "tag:yaml.org,2002:null",
    test: /^(?:~|[Nn]ull|NULL)?$/,
    resolve: () => new Scalar2.Scalar(null),
    stringify: ({ source }, ctx) => typeof source === "string" && nullTag.test.test(source) ? source : ctx.options.nullStr
  };
  _null.nullTag = nullTag;
  return _null;
}
var bool$4 = {};
var hasRequiredBool$1;
function requireBool$1() {
  if (hasRequiredBool$1) return bool$4;
  hasRequiredBool$1 = 1;
  var Scalar2 = requireScalar();
  const boolTag = {
    identify: (value) => typeof value === "boolean",
    default: true,
    tag: "tag:yaml.org,2002:bool",
    test: /^(?:[Tt]rue|TRUE|[Ff]alse|FALSE)$/,
    resolve: (str2) => new Scalar2.Scalar(str2[0] === "t" || str2[0] === "T"),
    stringify({ source, value }, ctx) {
      if (source && boolTag.test.test(source)) {
        const sv = source[0] === "t" || source[0] === "T";
        if (value === sv)
          return source;
      }
      return value ? ctx.options.trueStr : ctx.options.falseStr;
    }
  };
  bool$4.boolTag = boolTag;
  return bool$4;
}
var float$1 = {};
var stringifyNumber = {};
var hasRequiredStringifyNumber;
function requireStringifyNumber() {
  if (hasRequiredStringifyNumber) return stringifyNumber;
  hasRequiredStringifyNumber = 1;
  function stringifyNumber$1({ format, minFractionDigits, tag, value }) {
    if (typeof value === "bigint")
      return String(value);
    const num = typeof value === "number" ? value : Number(value);
    if (!isFinite(num))
      return isNaN(num) ? ".nan" : num < 0 ? "-.inf" : ".inf";
    let n = Object.is(value, -0) ? "-0" : JSON.stringify(value);
    if (!format && minFractionDigits && (!tag || tag === "tag:yaml.org,2002:float") && /^-?\d/.test(n) && !n.includes("e")) {
      let i = n.indexOf(".");
      if (i < 0) {
        i = n.length;
        n += ".";
      }
      let d = minFractionDigits - (n.length - i - 1);
      while (d-- > 0)
        n += "0";
    }
    return n;
  }
  stringifyNumber.stringifyNumber = stringifyNumber$1;
  return stringifyNumber;
}
var hasRequiredFloat$1;
function requireFloat$1() {
  if (hasRequiredFloat$1) return float$1;
  hasRequiredFloat$1 = 1;
  var Scalar2 = requireScalar();
  var stringifyNumber2 = requireStringifyNumber();
  const floatNaN = {
    identify: (value) => typeof value === "number",
    default: true,
    tag: "tag:yaml.org,2002:float",
    test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
    resolve: (str2) => str2.slice(-3).toLowerCase() === "nan" ? NaN : str2[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
    stringify: stringifyNumber2.stringifyNumber
  };
  const floatExp = {
    identify: (value) => typeof value === "number",
    default: true,
    tag: "tag:yaml.org,2002:float",
    format: "EXP",
    test: /^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)[eE][-+]?[0-9]+$/,
    resolve: (str2) => parseFloat(str2),
    stringify(node2) {
      const num = Number(node2.value);
      return isFinite(num) ? num.toExponential() : stringifyNumber2.stringifyNumber(node2);
    }
  };
  const float2 = {
    identify: (value) => typeof value === "number",
    default: true,
    tag: "tag:yaml.org,2002:float",
    test: /^[-+]?(?:\.[0-9]+|[0-9]+\.[0-9]*)$/,
    resolve(str2) {
      const node2 = new Scalar2.Scalar(parseFloat(str2));
      const dot = str2.indexOf(".");
      if (dot !== -1 && str2[str2.length - 1] === "0")
        node2.minFractionDigits = str2.length - dot - 1;
      return node2;
    },
    stringify: stringifyNumber2.stringifyNumber
  };
  float$1.float = float2;
  float$1.floatExp = floatExp;
  float$1.floatNaN = floatNaN;
  return float$1;
}
var int$3 = {};
var hasRequiredInt$1;
function requireInt$1() {
  if (hasRequiredInt$1) return int$3;
  hasRequiredInt$1 = 1;
  var stringifyNumber2 = requireStringifyNumber();
  const intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
  const intResolve = (str2, offset, radix, { intAsBigInt }) => intAsBigInt ? BigInt(str2) : parseInt(str2.substring(offset), radix);
  function intStringify(node2, radix, prefix) {
    const { value } = node2;
    if (intIdentify(value) && value >= 0)
      return prefix + value.toString(radix);
    return stringifyNumber2.stringifyNumber(node2);
  }
  const intOct = {
    identify: (value) => intIdentify(value) && value >= 0,
    default: true,
    tag: "tag:yaml.org,2002:int",
    format: "OCT",
    test: /^0o[0-7]+$/,
    resolve: (str2, _onError, opt) => intResolve(str2, 2, 8, opt),
    stringify: (node2) => intStringify(node2, 8, "0o")
  };
  const int2 = {
    identify: intIdentify,
    default: true,
    tag: "tag:yaml.org,2002:int",
    test: /^[-+]?[0-9]+$/,
    resolve: (str2, _onError, opt) => intResolve(str2, 0, 10, opt),
    stringify: stringifyNumber2.stringifyNumber
  };
  const intHex = {
    identify: (value) => intIdentify(value) && value >= 0,
    default: true,
    tag: "tag:yaml.org,2002:int",
    format: "HEX",
    test: /^0x[0-9a-fA-F]+$/,
    resolve: (str2, _onError, opt) => intResolve(str2, 2, 16, opt),
    stringify: (node2) => intStringify(node2, 16, "0x")
  };
  int$3.int = int2;
  int$3.intHex = intHex;
  int$3.intOct = intOct;
  return int$3;
}
var schema$2 = {};
var hasRequiredSchema$3;
function requireSchema$3() {
  if (hasRequiredSchema$3) return schema$2;
  hasRequiredSchema$3 = 1;
  var map2 = requireMap();
  var _null2 = require_null();
  var seq2 = requireSeq();
  var string2 = requireString();
  var bool2 = requireBool$1();
  var float2 = requireFloat$1();
  var int2 = requireInt$1();
  const schema2 = [
    map2.map,
    seq2.seq,
    string2.string,
    _null2.nullTag,
    bool2.boolTag,
    int2.intOct,
    int2.int,
    int2.intHex,
    float2.floatNaN,
    float2.floatExp,
    float2.float
  ];
  schema$2.schema = schema2;
  return schema$2;
}
var schema$1 = {};
var hasRequiredSchema$2;
function requireSchema$2() {
  if (hasRequiredSchema$2) return schema$1;
  hasRequiredSchema$2 = 1;
  var Scalar2 = requireScalar();
  var map2 = requireMap();
  var seq2 = requireSeq();
  function intIdentify(value) {
    return typeof value === "bigint" || Number.isInteger(value);
  }
  const stringifyJSON = ({ value }) => JSON.stringify(value);
  const jsonScalars = [
    {
      identify: (value) => typeof value === "string",
      default: true,
      tag: "tag:yaml.org,2002:str",
      resolve: (str2) => str2,
      stringify: stringifyJSON
    },
    {
      identify: (value) => value == null,
      createNode: () => new Scalar2.Scalar(null),
      default: true,
      tag: "tag:yaml.org,2002:null",
      test: /^null$/,
      resolve: () => null,
      stringify: stringifyJSON
    },
    {
      identify: (value) => typeof value === "boolean",
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^true$|^false$/,
      resolve: (str2) => str2 === "true",
      stringify: stringifyJSON
    },
    {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^-?(?:0|[1-9][0-9]*)$/,
      resolve: (str2, _onError, { intAsBigInt }) => intAsBigInt ? BigInt(str2) : parseInt(str2, 10),
      stringify: ({ value }) => intIdentify(value) ? value.toString() : JSON.stringify(value)
    },
    {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$/,
      resolve: (str2) => parseFloat(str2),
      stringify: stringifyJSON
    }
  ];
  const jsonError = {
    default: true,
    tag: "",
    test: /^/,
    resolve(str2, onError) {
      onError(`Unresolved plain scalar ${JSON.stringify(str2)}`);
      return str2;
    }
  };
  const schema2 = [map2.map, seq2.seq].concat(jsonScalars, jsonError);
  schema$1.schema = schema2;
  return schema$1;
}
var binary = {};
var hasRequiredBinary;
function requireBinary() {
  if (hasRequiredBinary) return binary;
  hasRequiredBinary = 1;
  var node_buffer = require$$0$1;
  var Scalar2 = requireScalar();
  var stringifyString2 = requireStringifyString();
  const binary$1 = {
    identify: (value) => value instanceof Uint8Array,
    // Buffer inherits from Uint8Array
    default: false,
    tag: "tag:yaml.org,2002:binary",
    /**
     * Returns a Buffer in node and an Uint8Array in browsers
     *
     * To use the resulting buffer as an image, you'll want to do something like:
     *
     *   const blob = new Blob([buffer], { type: 'image/jpeg' })
     *   document.querySelector('#photo').src = URL.createObjectURL(blob)
     */
    resolve(src, onError) {
      if (typeof node_buffer.Buffer === "function") {
        return node_buffer.Buffer.from(src, "base64");
      } else if (typeof atob === "function") {
        const str2 = atob(src.replace(/[\n\r]/g, ""));
        const buffer = new Uint8Array(str2.length);
        for (let i = 0; i < str2.length; ++i)
          buffer[i] = str2.charCodeAt(i);
        return buffer;
      } else {
        onError("This environment does not support reading binary tags; either Buffer or atob is required");
        return src;
      }
    },
    stringify({ comment, type, value }, ctx, onComment, onChompKeep) {
      if (!value)
        return "";
      const buf = value;
      let str2;
      if (typeof node_buffer.Buffer === "function") {
        str2 = buf instanceof node_buffer.Buffer ? buf.toString("base64") : node_buffer.Buffer.from(buf.buffer).toString("base64");
      } else if (typeof btoa === "function") {
        let s = "";
        for (let i = 0; i < buf.length; ++i)
          s += String.fromCharCode(buf[i]);
        str2 = btoa(s);
      } else {
        throw new Error("This environment does not support writing binary tags; either Buffer or btoa is required");
      }
      type ?? (type = Scalar2.Scalar.BLOCK_LITERAL);
      if (type !== Scalar2.Scalar.QUOTE_DOUBLE) {
        const lineWidth = Math.max(ctx.options.lineWidth - ctx.indent.length, ctx.options.minContentWidth);
        const n = Math.ceil(str2.length / lineWidth);
        const lines = new Array(n);
        for (let i = 0, o = 0; i < n; ++i, o += lineWidth) {
          lines[i] = str2.substr(o, lineWidth);
        }
        str2 = lines.join(type === Scalar2.Scalar.BLOCK_LITERAL ? "\n" : " ");
      }
      return stringifyString2.stringifyString({ comment, type, value: str2 }, ctx, onComment, onChompKeep);
    }
  };
  binary.binary = binary$1;
  return binary;
}
var omap = {};
var pairs = {};
var hasRequiredPairs;
function requirePairs() {
  if (hasRequiredPairs) return pairs;
  hasRequiredPairs = 1;
  var identity2 = requireIdentity();
  var Pair2 = requirePair();
  var Scalar2 = requireScalar();
  var YAMLSeq2 = requireYAMLSeq();
  function resolvePairs(seq2, onError) {
    if (identity2.isSeq(seq2)) {
      for (let i = 0; i < seq2.items.length; ++i) {
        let item = seq2.items[i];
        if (identity2.isPair(item))
          continue;
        else if (identity2.isMap(item)) {
          if (item.items.length > 1)
            onError("Each pair must have its own sequence indicator");
          const pair = item.items[0] || new Pair2.Pair(new Scalar2.Scalar(null));
          if (item.commentBefore)
            pair.key.commentBefore = pair.key.commentBefore ? `${item.commentBefore}
${pair.key.commentBefore}` : item.commentBefore;
          if (item.comment) {
            const cn = pair.value ?? pair.key;
            cn.comment = cn.comment ? `${item.comment}
${cn.comment}` : item.comment;
          }
          item = pair;
        }
        seq2.items[i] = identity2.isPair(item) ? item : new Pair2.Pair(item);
      }
    } else
      onError("Expected a sequence for this tag");
    return seq2;
  }
  function createPairs(schema2, iterable, ctx) {
    const { replacer } = ctx;
    const pairs2 = new YAMLSeq2.YAMLSeq(schema2);
    pairs2.tag = "tag:yaml.org,2002:pairs";
    let i = 0;
    if (iterable && Symbol.iterator in Object(iterable))
      for (let it of iterable) {
        if (typeof replacer === "function")
          it = replacer.call(iterable, String(i++), it);
        let key, value;
        if (Array.isArray(it)) {
          if (it.length === 2) {
            key = it[0];
            value = it[1];
          } else
            throw new TypeError(`Expected [key, value] tuple: ${it}`);
        } else if (it && it instanceof Object) {
          const keys = Object.keys(it);
          if (keys.length === 1) {
            key = keys[0];
            value = it[key];
          } else {
            throw new TypeError(`Expected tuple with one key, not ${keys.length} keys`);
          }
        } else {
          key = it;
        }
        pairs2.items.push(Pair2.createPair(key, value, ctx));
      }
    return pairs2;
  }
  const pairs$1 = {
    collection: "seq",
    default: false,
    tag: "tag:yaml.org,2002:pairs",
    resolve: resolvePairs,
    createNode: createPairs
  };
  pairs.createPairs = createPairs;
  pairs.pairs = pairs$1;
  pairs.resolvePairs = resolvePairs;
  return pairs;
}
var hasRequiredOmap;
function requireOmap() {
  if (hasRequiredOmap) return omap;
  hasRequiredOmap = 1;
  var identity2 = requireIdentity();
  var toJS2 = requireToJS();
  var YAMLMap2 = requireYAMLMap();
  var YAMLSeq2 = requireYAMLSeq();
  var pairs2 = requirePairs();
  class YAMLOMap extends YAMLSeq2.YAMLSeq {
    constructor() {
      super();
      this.add = YAMLMap2.YAMLMap.prototype.add.bind(this);
      this.delete = YAMLMap2.YAMLMap.prototype.delete.bind(this);
      this.get = YAMLMap2.YAMLMap.prototype.get.bind(this);
      this.has = YAMLMap2.YAMLMap.prototype.has.bind(this);
      this.set = YAMLMap2.YAMLMap.prototype.set.bind(this);
      this.tag = YAMLOMap.tag;
    }
    /**
     * If `ctx` is given, the return type is actually `Map<unknown, unknown>`,
     * but TypeScript won't allow widening the signature of a child method.
     */
    toJSON(_, ctx) {
      if (!ctx)
        return super.toJSON(_);
      const map2 = /* @__PURE__ */ new Map();
      if (ctx?.onCreate)
        ctx.onCreate(map2);
      for (const pair of this.items) {
        let key, value;
        if (identity2.isPair(pair)) {
          key = toJS2.toJS(pair.key, "", ctx);
          value = toJS2.toJS(pair.value, key, ctx);
        } else {
          key = toJS2.toJS(pair, "", ctx);
        }
        if (map2.has(key))
          throw new Error("Ordered maps must not include duplicate keys");
        map2.set(key, value);
      }
      return map2;
    }
    static from(schema2, iterable, ctx) {
      const pairs$1 = pairs2.createPairs(schema2, iterable, ctx);
      const omap2 = new this();
      omap2.items = pairs$1.items;
      return omap2;
    }
  }
  YAMLOMap.tag = "tag:yaml.org,2002:omap";
  const omap$1 = {
    collection: "seq",
    identify: (value) => value instanceof Map,
    nodeClass: YAMLOMap,
    default: false,
    tag: "tag:yaml.org,2002:omap",
    resolve(seq2, onError) {
      const pairs$1 = pairs2.resolvePairs(seq2, onError);
      const seenKeys = [];
      for (const { key } of pairs$1.items) {
        if (identity2.isScalar(key)) {
          if (seenKeys.includes(key.value)) {
            onError(`Ordered maps must not include duplicate keys: ${key.value}`);
          } else {
            seenKeys.push(key.value);
          }
        }
      }
      return Object.assign(new YAMLOMap(), pairs$1);
    },
    createNode: (schema2, iterable, ctx) => YAMLOMap.from(schema2, iterable, ctx)
  };
  omap.YAMLOMap = YAMLOMap;
  omap.omap = omap$1;
  return omap;
}
var schema = {};
var bool$3 = {};
var hasRequiredBool;
function requireBool() {
  if (hasRequiredBool) return bool$3;
  hasRequiredBool = 1;
  var Scalar2 = requireScalar();
  function boolStringify({ value, source }, ctx) {
    const boolObj = value ? trueTag : falseTag;
    if (source && boolObj.test.test(source))
      return source;
    return value ? ctx.options.trueStr : ctx.options.falseStr;
  }
  const trueTag = {
    identify: (value) => value === true,
    default: true,
    tag: "tag:yaml.org,2002:bool",
    test: /^(?:Y|y|[Yy]es|YES|[Tt]rue|TRUE|[Oo]n|ON)$/,
    resolve: () => new Scalar2.Scalar(true),
    stringify: boolStringify
  };
  const falseTag = {
    identify: (value) => value === false,
    default: true,
    tag: "tag:yaml.org,2002:bool",
    test: /^(?:N|n|[Nn]o|NO|[Ff]alse|FALSE|[Oo]ff|OFF)$/,
    resolve: () => new Scalar2.Scalar(false),
    stringify: boolStringify
  };
  bool$3.falseTag = falseTag;
  bool$3.trueTag = trueTag;
  return bool$3;
}
var float = {};
var hasRequiredFloat;
function requireFloat() {
  if (hasRequiredFloat) return float;
  hasRequiredFloat = 1;
  var Scalar2 = requireScalar();
  var stringifyNumber2 = requireStringifyNumber();
  const floatNaN = {
    identify: (value) => typeof value === "number",
    default: true,
    tag: "tag:yaml.org,2002:float",
    test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
    resolve: (str2) => str2.slice(-3).toLowerCase() === "nan" ? NaN : str2[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
    stringify: stringifyNumber2.stringifyNumber
  };
  const floatExp = {
    identify: (value) => typeof value === "number",
    default: true,
    tag: "tag:yaml.org,2002:float",
    format: "EXP",
    test: /^[-+]?(?:[0-9][0-9_]*)?(?:\.[0-9_]*)?[eE][-+]?[0-9]+$/,
    resolve: (str2) => parseFloat(str2.replace(/_/g, "")),
    stringify(node2) {
      const num = Number(node2.value);
      return isFinite(num) ? num.toExponential() : stringifyNumber2.stringifyNumber(node2);
    }
  };
  const float$12 = {
    identify: (value) => typeof value === "number",
    default: true,
    tag: "tag:yaml.org,2002:float",
    test: /^[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*$/,
    resolve(str2) {
      const node2 = new Scalar2.Scalar(parseFloat(str2.replace(/_/g, "")));
      const dot = str2.indexOf(".");
      if (dot !== -1) {
        const f = str2.substring(dot + 1).replace(/_/g, "");
        if (f[f.length - 1] === "0")
          node2.minFractionDigits = f.length;
      }
      return node2;
    },
    stringify: stringifyNumber2.stringifyNumber
  };
  float.float = float$12;
  float.floatExp = floatExp;
  float.floatNaN = floatNaN;
  return float;
}
var int$2 = {};
var hasRequiredInt;
function requireInt() {
  if (hasRequiredInt) return int$2;
  hasRequiredInt = 1;
  var stringifyNumber2 = requireStringifyNumber();
  const intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
  function intResolve(str2, offset, radix, { intAsBigInt }) {
    const sign = str2[0];
    if (sign === "-" || sign === "+")
      offset += 1;
    str2 = str2.substring(offset).replace(/_/g, "");
    if (intAsBigInt) {
      switch (radix) {
        case 2:
          str2 = `0b${str2}`;
          break;
        case 8:
          str2 = `0o${str2}`;
          break;
        case 16:
          str2 = `0x${str2}`;
          break;
      }
      const n2 = BigInt(str2);
      return sign === "-" ? BigInt(-1) * n2 : n2;
    }
    const n = parseInt(str2, radix);
    return sign === "-" ? -1 * n : n;
  }
  function intStringify(node2, radix, prefix) {
    const { value } = node2;
    if (intIdentify(value)) {
      const str2 = value.toString(radix);
      return value < 0 ? "-" + prefix + str2.substr(1) : prefix + str2;
    }
    return stringifyNumber2.stringifyNumber(node2);
  }
  const intBin = {
    identify: intIdentify,
    default: true,
    tag: "tag:yaml.org,2002:int",
    format: "BIN",
    test: /^[-+]?0b[0-1_]+$/,
    resolve: (str2, _onError, opt) => intResolve(str2, 2, 2, opt),
    stringify: (node2) => intStringify(node2, 2, "0b")
  };
  const intOct = {
    identify: intIdentify,
    default: true,
    tag: "tag:yaml.org,2002:int",
    format: "OCT",
    test: /^[-+]?0[0-7_]+$/,
    resolve: (str2, _onError, opt) => intResolve(str2, 1, 8, opt),
    stringify: (node2) => intStringify(node2, 8, "0")
  };
  const int2 = {
    identify: intIdentify,
    default: true,
    tag: "tag:yaml.org,2002:int",
    test: /^[-+]?[0-9][0-9_]*$/,
    resolve: (str2, _onError, opt) => intResolve(str2, 0, 10, opt),
    stringify: stringifyNumber2.stringifyNumber
  };
  const intHex = {
    identify: intIdentify,
    default: true,
    tag: "tag:yaml.org,2002:int",
    format: "HEX",
    test: /^[-+]?0x[0-9a-fA-F_]+$/,
    resolve: (str2, _onError, opt) => intResolve(str2, 2, 16, opt),
    stringify: (node2) => intStringify(node2, 16, "0x")
  };
  int$2.int = int2;
  int$2.intBin = intBin;
  int$2.intHex = intHex;
  int$2.intOct = intOct;
  return int$2;
}
var set = {};
var hasRequiredSet;
function requireSet() {
  if (hasRequiredSet) return set;
  hasRequiredSet = 1;
  var identity2 = requireIdentity();
  var Pair2 = requirePair();
  var YAMLMap2 = requireYAMLMap();
  class YAMLSet extends YAMLMap2.YAMLMap {
    constructor(schema2) {
      super(schema2);
      this.tag = YAMLSet.tag;
    }
    add(key) {
      let pair;
      if (identity2.isPair(key))
        pair = key;
      else if (key && typeof key === "object" && "key" in key && "value" in key && key.value === null)
        pair = new Pair2.Pair(key.key, null);
      else
        pair = new Pair2.Pair(key, null);
      const prev = YAMLMap2.findPair(this.items, pair.key);
      if (!prev)
        this.items.push(pair);
    }
    /**
     * If `keepPair` is `true`, returns the Pair matching `key`.
     * Otherwise, returns the value of that Pair's key.
     */
    get(key, keepPair) {
      const pair = YAMLMap2.findPair(this.items, key);
      return !keepPair && identity2.isPair(pair) ? identity2.isScalar(pair.key) ? pair.key.value : pair.key : pair;
    }
    set(key, value) {
      if (typeof value !== "boolean")
        throw new Error(`Expected boolean value for set(key, value) in a YAML set, not ${typeof value}`);
      const prev = YAMLMap2.findPair(this.items, key);
      if (prev && !value) {
        this.items.splice(this.items.indexOf(prev), 1);
      } else if (!prev && value) {
        this.items.push(new Pair2.Pair(key));
      }
    }
    toJSON(_, ctx) {
      return super.toJSON(_, ctx, Set);
    }
    toString(ctx, onComment, onChompKeep) {
      if (!ctx)
        return JSON.stringify(this);
      if (this.hasAllNullValues(true))
        return super.toString(Object.assign({}, ctx, { allNullValues: true }), onComment, onChompKeep);
      else
        throw new Error("Set items must all have null values");
    }
    static from(schema2, iterable, ctx) {
      const { replacer } = ctx;
      const set2 = new this(schema2);
      if (iterable && Symbol.iterator in Object(iterable))
        for (let value of iterable) {
          if (typeof replacer === "function")
            value = replacer.call(iterable, value, value);
          set2.items.push(Pair2.createPair(value, null, ctx));
        }
      return set2;
    }
  }
  YAMLSet.tag = "tag:yaml.org,2002:set";
  const set$1 = {
    collection: "map",
    identify: (value) => value instanceof Set,
    nodeClass: YAMLSet,
    default: false,
    tag: "tag:yaml.org,2002:set",
    createNode: (schema2, iterable, ctx) => YAMLSet.from(schema2, iterable, ctx),
    resolve(map2, onError) {
      if (identity2.isMap(map2)) {
        if (map2.hasAllNullValues(true))
          return Object.assign(new YAMLSet(), map2);
        else
          onError("Set items must all have null values");
      } else
        onError("Expected a mapping for this tag");
      return map2;
    }
  };
  set.YAMLSet = YAMLSet;
  set.set = set$1;
  return set;
}
var timestamp = {};
var hasRequiredTimestamp;
function requireTimestamp() {
  if (hasRequiredTimestamp) return timestamp;
  hasRequiredTimestamp = 1;
  var stringifyNumber2 = requireStringifyNumber();
  function parseSexagesimal(str2, asBigInt) {
    const sign = str2[0];
    const parts = sign === "-" || sign === "+" ? str2.substring(1) : str2;
    const num = (n) => asBigInt ? BigInt(n) : Number(n);
    const res = parts.replace(/_/g, "").split(":").reduce((res2, p) => res2 * num(60) + num(p), num(0));
    return sign === "-" ? num(-1) * res : res;
  }
  function stringifySexagesimal(node2) {
    let { value } = node2;
    let num = (n) => n;
    if (typeof value === "bigint")
      num = (n) => BigInt(n);
    else if (isNaN(value) || !isFinite(value))
      return stringifyNumber2.stringifyNumber(node2);
    let sign = "";
    if (value < 0) {
      sign = "-";
      value *= num(-1);
    }
    const _60 = num(60);
    const parts = [value % _60];
    if (value < 60) {
      parts.unshift(0);
    } else {
      value = (value - parts[0]) / _60;
      parts.unshift(value % _60);
      if (value >= 60) {
        value = (value - parts[0]) / _60;
        parts.unshift(value);
      }
    }
    return sign + parts.map((n) => String(n).padStart(2, "0")).join(":").replace(/000000\d*$/, "");
  }
  const intTime = {
    identify: (value) => typeof value === "bigint" || Number.isInteger(value),
    default: true,
    tag: "tag:yaml.org,2002:int",
    format: "TIME",
    test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+$/,
    resolve: (str2, _onError, { intAsBigInt }) => parseSexagesimal(str2, intAsBigInt),
    stringify: stringifySexagesimal
  };
  const floatTime = {
    identify: (value) => typeof value === "number",
    default: true,
    tag: "tag:yaml.org,2002:float",
    format: "TIME",
    test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*$/,
    resolve: (str2) => parseSexagesimal(str2, false),
    stringify: stringifySexagesimal
  };
  const timestamp$1 = {
    identify: (value) => value instanceof Date,
    default: true,
    tag: "tag:yaml.org,2002:timestamp",
    // If the time zone is omitted, the timestamp is assumed to be specified in UTC. The time part
    // may be omitted altogether, resulting in a date format. In such a case, the time part is
    // assumed to be 00:00:00Z (start of day, UTC).
    test: RegExp("^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})(?:(?:t|T|[ \\t]+)([0-9]{1,2}):([0-9]{1,2}):([0-9]{1,2}(\\.[0-9]+)?)(?:[ \\t]*(Z|[-+][012]?[0-9](?::[0-9]{2})?))?)?$"),
    resolve(str2) {
      const match = str2.match(timestamp$1.test);
      if (!match)
        throw new Error("!!timestamp expects a date, starting with yyyy-mm-dd");
      const [, year, month, day, hour, minute, second] = match.map(Number);
      const millisec = match[7] ? Number((match[7] + "00").substr(1, 3)) : 0;
      let date = Date.UTC(year, month - 1, day, hour || 0, minute || 0, second || 0, millisec);
      const tz = match[8];
      if (tz && tz !== "Z") {
        let d = parseSexagesimal(tz, false);
        if (Math.abs(d) < 30)
          d *= 60;
        date -= 6e4 * d;
      }
      return new Date(date);
    },
    stringify: ({ value }) => value?.toISOString().replace(/(T00:00:00)?\.000Z$/, "") ?? ""
  };
  timestamp.floatTime = floatTime;
  timestamp.intTime = intTime;
  timestamp.timestamp = timestamp$1;
  return timestamp;
}
var hasRequiredSchema$1;
function requireSchema$1() {
  if (hasRequiredSchema$1) return schema;
  hasRequiredSchema$1 = 1;
  var map2 = requireMap();
  var _null2 = require_null();
  var seq2 = requireSeq();
  var string2 = requireString();
  var binary2 = requireBinary();
  var bool2 = requireBool();
  var float2 = requireFloat();
  var int2 = requireInt();
  var merge2 = requireMerge();
  var omap2 = requireOmap();
  var pairs2 = requirePairs();
  var set2 = requireSet();
  var timestamp2 = requireTimestamp();
  const schema$12 = [
    map2.map,
    seq2.seq,
    string2.string,
    _null2.nullTag,
    bool2.trueTag,
    bool2.falseTag,
    int2.intBin,
    int2.intOct,
    int2.int,
    int2.intHex,
    float2.floatNaN,
    float2.floatExp,
    float2.float,
    binary2.binary,
    merge2.merge,
    omap2.omap,
    pairs2.pairs,
    set2.set,
    timestamp2.intTime,
    timestamp2.floatTime,
    timestamp2.timestamp
  ];
  schema.schema = schema$12;
  return schema;
}
var hasRequiredTags;
function requireTags() {
  if (hasRequiredTags) return tags;
  hasRequiredTags = 1;
  var map2 = requireMap();
  var _null2 = require_null();
  var seq2 = requireSeq();
  var string2 = requireString();
  var bool2 = requireBool$1();
  var float2 = requireFloat$1();
  var int2 = requireInt$1();
  var schema2 = requireSchema$3();
  var schema$12 = requireSchema$2();
  var binary2 = requireBinary();
  var merge2 = requireMerge();
  var omap2 = requireOmap();
  var pairs2 = requirePairs();
  var schema$22 = requireSchema$1();
  var set2 = requireSet();
  var timestamp2 = requireTimestamp();
  const schemas = /* @__PURE__ */ new Map([
    ["core", schema2.schema],
    ["failsafe", [map2.map, seq2.seq, string2.string]],
    ["json", schema$12.schema],
    ["yaml11", schema$22.schema],
    ["yaml-1.1", schema$22.schema]
  ]);
  const tagsByName = {
    binary: binary2.binary,
    bool: bool2.boolTag,
    float: float2.float,
    floatExp: float2.floatExp,
    floatNaN: float2.floatNaN,
    floatTime: timestamp2.floatTime,
    int: int2.int,
    intHex: int2.intHex,
    intOct: int2.intOct,
    intTime: timestamp2.intTime,
    map: map2.map,
    merge: merge2.merge,
    null: _null2.nullTag,
    omap: omap2.omap,
    pairs: pairs2.pairs,
    seq: seq2.seq,
    set: set2.set,
    timestamp: timestamp2.timestamp
  };
  const coreKnownTags = {
    "tag:yaml.org,2002:binary": binary2.binary,
    "tag:yaml.org,2002:merge": merge2.merge,
    "tag:yaml.org,2002:omap": omap2.omap,
    "tag:yaml.org,2002:pairs": pairs2.pairs,
    "tag:yaml.org,2002:set": set2.set,
    "tag:yaml.org,2002:timestamp": timestamp2.timestamp
  };
  function getTags(customTags, schemaName, addMergeTag) {
    const schemaTags = schemas.get(schemaName);
    if (schemaTags && !customTags) {
      return addMergeTag && !schemaTags.includes(merge2.merge) ? schemaTags.concat(merge2.merge) : schemaTags.slice();
    }
    let tags2 = schemaTags;
    if (!tags2) {
      if (Array.isArray(customTags))
        tags2 = [];
      else {
        const keys = Array.from(schemas.keys()).filter((key) => key !== "yaml11").map((key) => JSON.stringify(key)).join(", ");
        throw new Error(`Unknown schema "${schemaName}"; use one of ${keys} or define customTags array`);
      }
    }
    if (Array.isArray(customTags)) {
      for (const tag of customTags)
        tags2 = tags2.concat(tag);
    } else if (typeof customTags === "function") {
      tags2 = customTags(tags2.slice());
    }
    if (addMergeTag)
      tags2 = tags2.concat(merge2.merge);
    return tags2.reduce((tags3, tag) => {
      const tagObj = typeof tag === "string" ? tagsByName[tag] : tag;
      if (!tagObj) {
        const tagName = JSON.stringify(tag);
        const keys = Object.keys(tagsByName).map((key) => JSON.stringify(key)).join(", ");
        throw new Error(`Unknown custom tag ${tagName}; use one of ${keys}`);
      }
      if (!tags3.includes(tagObj))
        tags3.push(tagObj);
      return tags3;
    }, []);
  }
  tags.coreKnownTags = coreKnownTags;
  tags.getTags = getTags;
  return tags;
}
var hasRequiredSchema;
function requireSchema() {
  if (hasRequiredSchema) return Schema;
  hasRequiredSchema = 1;
  var identity2 = requireIdentity();
  var map2 = requireMap();
  var seq2 = requireSeq();
  var string2 = requireString();
  var tags2 = requireTags();
  const sortMapEntriesByKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  let Schema$1 = class Schema2 {
    constructor({ compat, customTags, merge: merge2, resolveKnownTags, schema: schema2, sortMapEntries, toStringDefaults }) {
      this.compat = Array.isArray(compat) ? tags2.getTags(compat, "compat") : compat ? tags2.getTags(null, compat) : null;
      this.name = typeof schema2 === "string" && schema2 || "core";
      this.knownTags = resolveKnownTags ? tags2.coreKnownTags : {};
      this.tags = tags2.getTags(customTags, this.name, merge2);
      this.toStringOptions = toStringDefaults ?? null;
      Object.defineProperty(this, identity2.MAP, { value: map2.map });
      Object.defineProperty(this, identity2.SCALAR, { value: string2.string });
      Object.defineProperty(this, identity2.SEQ, { value: seq2.seq });
      this.sortMapEntries = typeof sortMapEntries === "function" ? sortMapEntries : sortMapEntries === true ? sortMapEntriesByKey : null;
    }
    clone() {
      const copy = Object.create(Schema2.prototype, Object.getOwnPropertyDescriptors(this));
      copy.tags = this.tags.slice();
      return copy;
    }
  };
  Schema.Schema = Schema$1;
  return Schema;
}
var stringifyDocument = {};
var hasRequiredStringifyDocument;
function requireStringifyDocument() {
  if (hasRequiredStringifyDocument) return stringifyDocument;
  hasRequiredStringifyDocument = 1;
  var identity2 = requireIdentity();
  var stringify2 = requireStringify();
  var stringifyComment2 = requireStringifyComment();
  function stringifyDocument$1(doc, options) {
    const lines = [];
    let hasDirectives = options.directives === true;
    if (options.directives !== false && doc.directives) {
      const dir = doc.directives.toString(doc);
      if (dir) {
        lines.push(dir);
        hasDirectives = true;
      } else if (doc.directives.docStart)
        hasDirectives = true;
    }
    if (hasDirectives)
      lines.push("---");
    const ctx = stringify2.createStringifyContext(doc, options);
    const { commentString } = ctx.options;
    if (doc.commentBefore) {
      if (lines.length !== 1)
        lines.unshift("");
      const cs = commentString(doc.commentBefore);
      lines.unshift(stringifyComment2.indentComment(cs, ""));
    }
    let chompKeep = false;
    let contentComment = null;
    if (doc.contents) {
      if (identity2.isNode(doc.contents)) {
        if (doc.contents.spaceBefore && hasDirectives)
          lines.push("");
        if (doc.contents.commentBefore) {
          const cs = commentString(doc.contents.commentBefore);
          lines.push(stringifyComment2.indentComment(cs, ""));
        }
        ctx.forceBlockIndent = !!doc.comment;
        contentComment = doc.contents.comment;
      }
      const onChompKeep = contentComment ? void 0 : () => chompKeep = true;
      let body = stringify2.stringify(doc.contents, ctx, () => contentComment = null, onChompKeep);
      if (contentComment)
        body += stringifyComment2.lineComment(body, "", commentString(contentComment));
      if ((body[0] === "|" || body[0] === ">") && lines[lines.length - 1] === "---") {
        lines[lines.length - 1] = `--- ${body}`;
      } else
        lines.push(body);
    } else {
      lines.push(stringify2.stringify(doc.contents, ctx));
    }
    if (doc.directives?.docEnd) {
      if (doc.comment) {
        const cs = commentString(doc.comment);
        if (cs.includes("\n")) {
          lines.push("...");
          lines.push(stringifyComment2.indentComment(cs, ""));
        } else {
          lines.push(`... ${cs}`);
        }
      } else {
        lines.push("...");
      }
    } else {
      let dc = doc.comment;
      if (dc && chompKeep)
        dc = dc.replace(/^\n+/, "");
      if (dc) {
        if ((!chompKeep || contentComment) && lines[lines.length - 1] !== "")
          lines.push("");
        lines.push(stringifyComment2.indentComment(commentString(dc), ""));
      }
    }
    return lines.join("\n") + "\n";
  }
  stringifyDocument.stringifyDocument = stringifyDocument$1;
  return stringifyDocument;
}
var hasRequiredDocument;
function requireDocument() {
  if (hasRequiredDocument) return Document;
  hasRequiredDocument = 1;
  var Alias2 = requireAlias();
  var Collection2 = requireCollection();
  var identity2 = requireIdentity();
  var Pair2 = requirePair();
  var toJS2 = requireToJS();
  var Schema2 = requireSchema();
  var stringifyDocument2 = requireStringifyDocument();
  var anchors2 = requireAnchors();
  var applyReviver2 = requireApplyReviver();
  var createNode2 = requireCreateNode();
  var directives2 = requireDirectives();
  let Document$1 = class Document2 {
    constructor(value, replacer, options) {
      this.commentBefore = null;
      this.comment = null;
      this.errors = [];
      this.warnings = [];
      Object.defineProperty(this, identity2.NODE_TYPE, { value: identity2.DOC });
      let _replacer = null;
      if (typeof replacer === "function" || Array.isArray(replacer)) {
        _replacer = replacer;
      } else if (options === void 0 && replacer) {
        options = replacer;
        replacer = void 0;
      }
      const opt = Object.assign({
        intAsBigInt: false,
        keepSourceTokens: false,
        logLevel: "warn",
        prettyErrors: true,
        strict: true,
        stringKeys: false,
        uniqueKeys: true,
        version: "1.2"
      }, options);
      this.options = opt;
      let { version } = opt;
      if (options?._directives) {
        this.directives = options._directives.atDocument();
        if (this.directives.yaml.explicit)
          version = this.directives.yaml.version;
      } else
        this.directives = new directives2.Directives({ version });
      this.setSchema(version, options);
      this.contents = value === void 0 ? null : this.createNode(value, _replacer, options);
    }
    /**
     * Create a deep copy of this Document and its contents.
     *
     * Custom Node values that inherit from `Object` still refer to their original instances.
     */
    clone() {
      const copy = Object.create(Document2.prototype, {
        [identity2.NODE_TYPE]: { value: identity2.DOC }
      });
      copy.commentBefore = this.commentBefore;
      copy.comment = this.comment;
      copy.errors = this.errors.slice();
      copy.warnings = this.warnings.slice();
      copy.options = Object.assign({}, this.options);
      if (this.directives)
        copy.directives = this.directives.clone();
      copy.schema = this.schema.clone();
      copy.contents = identity2.isNode(this.contents) ? this.contents.clone(copy.schema) : this.contents;
      if (this.range)
        copy.range = this.range.slice();
      return copy;
    }
    /** Adds a value to the document. */
    add(value) {
      if (assertCollection(this.contents))
        this.contents.add(value);
    }
    /** Adds a value to the document. */
    addIn(path, value) {
      if (assertCollection(this.contents))
        this.contents.addIn(path, value);
    }
    /**
     * Create a new `Alias` node, ensuring that the target `node` has the required anchor.
     *
     * If `node` already has an anchor, `name` is ignored.
     * Otherwise, the `node.anchor` value will be set to `name`,
     * or if an anchor with that name is already present in the document,
     * `name` will be used as a prefix for a new unique anchor.
     * If `name` is undefined, the generated anchor will use 'a' as a prefix.
     */
    createAlias(node2, name) {
      if (!node2.anchor) {
        const prev = anchors2.anchorNames(this);
        node2.anchor = // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
        !name || prev.has(name) ? anchors2.findNewAnchor(name || "a", prev) : name;
      }
      return new Alias2.Alias(node2.anchor);
    }
    createNode(value, replacer, options) {
      let _replacer = void 0;
      if (typeof replacer === "function") {
        value = replacer.call({ "": value }, "", value);
        _replacer = replacer;
      } else if (Array.isArray(replacer)) {
        const keyToStr = (v) => typeof v === "number" || v instanceof String || v instanceof Number;
        const asStr = replacer.filter(keyToStr).map(String);
        if (asStr.length > 0)
          replacer = replacer.concat(asStr);
        _replacer = replacer;
      } else if (options === void 0 && replacer) {
        options = replacer;
        replacer = void 0;
      }
      const { aliasDuplicateObjects, anchorPrefix, flow, keepUndefined, onTagObj, tag } = options ?? {};
      const { onAnchor, setAnchors, sourceObjects } = anchors2.createNodeAnchors(
        this,
        // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
        anchorPrefix || "a"
      );
      const ctx = {
        aliasDuplicateObjects: aliasDuplicateObjects ?? true,
        keepUndefined: keepUndefined ?? false,
        onAnchor,
        onTagObj,
        replacer: _replacer,
        schema: this.schema,
        sourceObjects
      };
      const node2 = createNode2.createNode(value, tag, ctx);
      if (flow && identity2.isCollection(node2))
        node2.flow = true;
      setAnchors();
      return node2;
    }
    /**
     * Convert a key and a value into a `Pair` using the current schema,
     * recursively wrapping all values as `Scalar` or `Collection` nodes.
     */
    createPair(key, value, options = {}) {
      const k = this.createNode(key, null, options);
      const v = this.createNode(value, null, options);
      return new Pair2.Pair(k, v);
    }
    /**
     * Removes a value from the document.
     * @returns `true` if the item was found and removed.
     */
    delete(key) {
      return assertCollection(this.contents) ? this.contents.delete(key) : false;
    }
    /**
     * Removes a value from the document.
     * @returns `true` if the item was found and removed.
     */
    deleteIn(path) {
      if (Collection2.isEmptyPath(path)) {
        if (this.contents == null)
          return false;
        this.contents = null;
        return true;
      }
      return assertCollection(this.contents) ? this.contents.deleteIn(path) : false;
    }
    /**
     * Returns item at `key`, or `undefined` if not found. By default unwraps
     * scalar values from their surrounding node; to disable set `keepScalar` to
     * `true` (collections are always returned intact).
     */
    get(key, keepScalar) {
      return identity2.isCollection(this.contents) ? this.contents.get(key, keepScalar) : void 0;
    }
    /**
     * Returns item at `path`, or `undefined` if not found. By default unwraps
     * scalar values from their surrounding node; to disable set `keepScalar` to
     * `true` (collections are always returned intact).
     */
    getIn(path, keepScalar) {
      if (Collection2.isEmptyPath(path))
        return !keepScalar && identity2.isScalar(this.contents) ? this.contents.value : this.contents;
      return identity2.isCollection(this.contents) ? this.contents.getIn(path, keepScalar) : void 0;
    }
    /**
     * Checks if the document includes a value with the key `key`.
     */
    has(key) {
      return identity2.isCollection(this.contents) ? this.contents.has(key) : false;
    }
    /**
     * Checks if the document includes a value at `path`.
     */
    hasIn(path) {
      if (Collection2.isEmptyPath(path))
        return this.contents !== void 0;
      return identity2.isCollection(this.contents) ? this.contents.hasIn(path) : false;
    }
    /**
     * Sets a value in this document. For `!!set`, `value` needs to be a
     * boolean to add/remove the item from the set.
     */
    set(key, value) {
      if (this.contents == null) {
        this.contents = Collection2.collectionFromPath(this.schema, [key], value);
      } else if (assertCollection(this.contents)) {
        this.contents.set(key, value);
      }
    }
    /**
     * Sets a value in this document. For `!!set`, `value` needs to be a
     * boolean to add/remove the item from the set.
     */
    setIn(path, value) {
      if (Collection2.isEmptyPath(path)) {
        this.contents = value;
      } else if (this.contents == null) {
        this.contents = Collection2.collectionFromPath(this.schema, Array.from(path), value);
      } else if (assertCollection(this.contents)) {
        this.contents.setIn(path, value);
      }
    }
    /**
     * Change the YAML version and schema used by the document.
     * A `null` version disables support for directives, explicit tags, anchors, and aliases.
     * It also requires the `schema` option to be given as a `Schema` instance value.
     *
     * Overrides all previously set schema options.
     */
    setSchema(version, options = {}) {
      if (typeof version === "number")
        version = String(version);
      let opt;
      switch (version) {
        case "1.1":
          if (this.directives)
            this.directives.yaml.version = "1.1";
          else
            this.directives = new directives2.Directives({ version: "1.1" });
          opt = { resolveKnownTags: false, schema: "yaml-1.1" };
          break;
        case "1.2":
        case "next":
          if (this.directives)
            this.directives.yaml.version = version;
          else
            this.directives = new directives2.Directives({ version });
          opt = { resolveKnownTags: true, schema: "core" };
          break;
        case null:
          if (this.directives)
            delete this.directives;
          opt = null;
          break;
        default: {
          const sv = JSON.stringify(version);
          throw new Error(`Expected '1.1', '1.2' or null as first argument, but found: ${sv}`);
        }
      }
      if (options.schema instanceof Object)
        this.schema = options.schema;
      else if (opt)
        this.schema = new Schema2.Schema(Object.assign(opt, options));
      else
        throw new Error(`With a null YAML version, the { schema: Schema } option is required`);
    }
    // json & jsonArg are only used from toJSON()
    toJS({ json, jsonArg, mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
      const ctx = {
        anchors: /* @__PURE__ */ new Map(),
        doc: this,
        keep: !json,
        mapAsMap: mapAsMap === true,
        mapKeyWarned: false,
        maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
      };
      const res = toJS2.toJS(this.contents, jsonArg ?? "", ctx);
      if (typeof onAnchor === "function")
        for (const { count, res: res2 } of ctx.anchors.values())
          onAnchor(res2, count);
      return typeof reviver === "function" ? applyReviver2.applyReviver(reviver, { "": res }, "", res) : res;
    }
    /**
     * A JSON representation of the document `contents`.
     *
     * @param jsonArg Used by `JSON.stringify` to indicate the array index or
     *   property name.
     */
    toJSON(jsonArg, onAnchor) {
      return this.toJS({ json: true, jsonArg, mapAsMap: false, onAnchor });
    }
    /** A YAML representation of the document. */
    toString(options = {}) {
      if (this.errors.length > 0)
        throw new Error("Document with errors cannot be stringified");
      if ("indent" in options && (!Number.isInteger(options.indent) || Number(options.indent) <= 0)) {
        const s = JSON.stringify(options.indent);
        throw new Error(`"indent" option must be a positive integer, not ${s}`);
      }
      return stringifyDocument2.stringifyDocument(this, options);
    }
  };
  function assertCollection(contents) {
    if (identity2.isCollection(contents))
      return true;
    throw new Error("Expected a YAML collection as document contents");
  }
  Document.Document = Document$1;
  return Document;
}
var errors = {};
var hasRequiredErrors;
function requireErrors() {
  if (hasRequiredErrors) return errors;
  hasRequiredErrors = 1;
  class YAMLError extends Error {
    constructor(name, pos, code, message) {
      super();
      this.name = name;
      this.code = code;
      this.message = message;
      this.pos = pos;
    }
  }
  class YAMLParseError extends YAMLError {
    constructor(pos, code, message) {
      super("YAMLParseError", pos, code, message);
    }
  }
  class YAMLWarning extends YAMLError {
    constructor(pos, code, message) {
      super("YAMLWarning", pos, code, message);
    }
  }
  const prettifyError = (src, lc) => (error) => {
    if (error.pos[0] === -1)
      return;
    error.linePos = error.pos.map((pos) => lc.linePos(pos));
    const { line, col } = error.linePos[0];
    error.message += ` at line ${line}, column ${col}`;
    let ci = col - 1;
    let lineStr = src.substring(lc.lineStarts[line - 1], lc.lineStarts[line]).replace(/[\n\r]+$/, "");
    if (ci >= 60 && lineStr.length > 80) {
      const trimStart = Math.min(ci - 39, lineStr.length - 79);
      lineStr = "…" + lineStr.substring(trimStart);
      ci -= trimStart - 1;
    }
    if (lineStr.length > 80)
      lineStr = lineStr.substring(0, 79) + "…";
    if (line > 1 && /^ *$/.test(lineStr.substring(0, ci))) {
      let prev = src.substring(lc.lineStarts[line - 2], lc.lineStarts[line - 1]);
      if (prev.length > 80)
        prev = prev.substring(0, 79) + "…\n";
      lineStr = prev + lineStr;
    }
    if (/[^ ]/.test(lineStr)) {
      let count = 1;
      const end = error.linePos[1];
      if (end?.line === line && end.col > col) {
        count = Math.max(1, Math.min(end.col - col, 80 - ci));
      }
      const pointer = " ".repeat(ci) + "^".repeat(count);
      error.message += `:

${lineStr}
${pointer}
`;
    }
  };
  errors.YAMLError = YAMLError;
  errors.YAMLParseError = YAMLParseError;
  errors.YAMLWarning = YAMLWarning;
  errors.prettifyError = prettifyError;
  return errors;
}
var composeDoc = {};
var composeNode = {};
var composeCollection = {};
var resolveBlockMap = {};
var resolveProps = {};
var hasRequiredResolveProps;
function requireResolveProps() {
  if (hasRequiredResolveProps) return resolveProps;
  hasRequiredResolveProps = 1;
  function resolveProps$1(tokens, { flow, indicator, next, offset, onError, parentIndent, startOnNewline }) {
    let spaceBefore = false;
    let atNewline = startOnNewline;
    let hasSpace = startOnNewline;
    let comment = "";
    let commentSep = "";
    let hasNewline = false;
    let reqSpace = false;
    let tab = null;
    let anchor = null;
    let tag = null;
    let newlineAfterProp = null;
    let comma = null;
    let found = null;
    let start = null;
    for (const token of tokens) {
      if (reqSpace) {
        if (token.type !== "space" && token.type !== "newline" && token.type !== "comma")
          onError(token.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
        reqSpace = false;
      }
      if (tab) {
        if (atNewline && token.type !== "comment" && token.type !== "newline") {
          onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
        }
        tab = null;
      }
      switch (token.type) {
        case "space":
          if (!flow && (indicator !== "doc-start" || next?.type !== "flow-collection") && token.source.includes("	")) {
            tab = token;
          }
          hasSpace = true;
          break;
        case "comment": {
          if (!hasSpace)
            onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
          const cb = token.source.substring(1) || " ";
          if (!comment)
            comment = cb;
          else
            comment += commentSep + cb;
          commentSep = "";
          atNewline = false;
          break;
        }
        case "newline":
          if (atNewline) {
            if (comment)
              comment += token.source;
            else if (!found || indicator !== "seq-item-ind")
              spaceBefore = true;
          } else
            commentSep += token.source;
          atNewline = true;
          hasNewline = true;
          if (anchor || tag)
            newlineAfterProp = token;
          hasSpace = true;
          break;
        case "anchor":
          if (anchor)
            onError(token, "MULTIPLE_ANCHORS", "A node can have at most one anchor");
          if (token.source.endsWith(":"))
            onError(token.offset + token.source.length - 1, "BAD_ALIAS", "Anchor ending in : is ambiguous", true);
          anchor = token;
          start ?? (start = token.offset);
          atNewline = false;
          hasSpace = false;
          reqSpace = true;
          break;
        case "tag": {
          if (tag)
            onError(token, "MULTIPLE_TAGS", "A node can have at most one tag");
          tag = token;
          start ?? (start = token.offset);
          atNewline = false;
          hasSpace = false;
          reqSpace = true;
          break;
        }
        case indicator:
          if (anchor || tag)
            onError(token, "BAD_PROP_ORDER", `Anchors and tags must be after the ${token.source} indicator`);
          if (found)
            onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.source} in ${flow ?? "collection"}`);
          found = token;
          atNewline = indicator === "seq-item-ind" || indicator === "explicit-key-ind";
          hasSpace = false;
          break;
        case "comma":
          if (flow) {
            if (comma)
              onError(token, "UNEXPECTED_TOKEN", `Unexpected , in ${flow}`);
            comma = token;
            atNewline = false;
            hasSpace = false;
            break;
          }
        // else fallthrough
        default:
          onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.type} token`);
          atNewline = false;
          hasSpace = false;
      }
    }
    const last = tokens[tokens.length - 1];
    const end = last ? last.offset + last.source.length : offset;
    if (reqSpace && next && next.type !== "space" && next.type !== "newline" && next.type !== "comma" && (next.type !== "scalar" || next.source !== "")) {
      onError(next.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
    }
    if (tab && (atNewline && tab.indent <= parentIndent || next?.type === "block-map" || next?.type === "block-seq"))
      onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
    return {
      comma,
      found,
      spaceBefore,
      comment,
      hasNewline,
      anchor,
      tag,
      newlineAfterProp,
      end,
      start: start ?? end
    };
  }
  resolveProps.resolveProps = resolveProps$1;
  return resolveProps;
}
var utilContainsNewline = {};
var hasRequiredUtilContainsNewline;
function requireUtilContainsNewline() {
  if (hasRequiredUtilContainsNewline) return utilContainsNewline;
  hasRequiredUtilContainsNewline = 1;
  function containsNewline(key) {
    if (!key)
      return null;
    switch (key.type) {
      case "alias":
      case "scalar":
      case "double-quoted-scalar":
      case "single-quoted-scalar":
        if (key.source.includes("\n"))
          return true;
        if (key.end) {
          for (const st of key.end)
            if (st.type === "newline")
              return true;
        }
        return false;
      case "flow-collection":
        for (const it of key.items) {
          for (const st of it.start)
            if (st.type === "newline")
              return true;
          if (it.sep) {
            for (const st of it.sep)
              if (st.type === "newline")
                return true;
          }
          if (containsNewline(it.key) || containsNewline(it.value))
            return true;
        }
        return false;
      default:
        return true;
    }
  }
  utilContainsNewline.containsNewline = containsNewline;
  return utilContainsNewline;
}
var utilFlowIndentCheck = {};
var hasRequiredUtilFlowIndentCheck;
function requireUtilFlowIndentCheck() {
  if (hasRequiredUtilFlowIndentCheck) return utilFlowIndentCheck;
  hasRequiredUtilFlowIndentCheck = 1;
  var utilContainsNewline2 = requireUtilContainsNewline();
  function flowIndentCheck(indent, fc, onError) {
    if (fc?.type === "flow-collection") {
      const end = fc.end[0];
      if (end.indent === indent && (end.source === "]" || end.source === "}") && utilContainsNewline2.containsNewline(fc)) {
        const msg = "Flow end indicator should be more indented than parent";
        onError(end, "BAD_INDENT", msg, true);
      }
    }
  }
  utilFlowIndentCheck.flowIndentCheck = flowIndentCheck;
  return utilFlowIndentCheck;
}
var utilMapIncludes = {};
var hasRequiredUtilMapIncludes;
function requireUtilMapIncludes() {
  if (hasRequiredUtilMapIncludes) return utilMapIncludes;
  hasRequiredUtilMapIncludes = 1;
  var identity2 = requireIdentity();
  function mapIncludes(ctx, items, search) {
    const { uniqueKeys } = ctx.options;
    if (uniqueKeys === false)
      return false;
    const isEqual = typeof uniqueKeys === "function" ? uniqueKeys : (a, b) => a === b || identity2.isScalar(a) && identity2.isScalar(b) && a.value === b.value;
    return items.some((pair) => isEqual(pair.key, search));
  }
  utilMapIncludes.mapIncludes = mapIncludes;
  return utilMapIncludes;
}
var hasRequiredResolveBlockMap;
function requireResolveBlockMap() {
  if (hasRequiredResolveBlockMap) return resolveBlockMap;
  hasRequiredResolveBlockMap = 1;
  var Pair2 = requirePair();
  var YAMLMap2 = requireYAMLMap();
  var resolveProps2 = requireResolveProps();
  var utilContainsNewline2 = requireUtilContainsNewline();
  var utilFlowIndentCheck2 = requireUtilFlowIndentCheck();
  var utilMapIncludes2 = requireUtilMapIncludes();
  const startColMsg = "All mapping items must start at the same column";
  function resolveBlockMap$1({ composeNode: composeNode2, composeEmptyNode }, ctx, bm, onError, tag) {
    const NodeClass = tag?.nodeClass ?? YAMLMap2.YAMLMap;
    const map2 = new NodeClass(ctx.schema);
    if (ctx.atRoot)
      ctx.atRoot = false;
    let offset = bm.offset;
    let commentEnd = null;
    for (const collItem of bm.items) {
      const { start, key, sep, value } = collItem;
      const keyProps = resolveProps2.resolveProps(start, {
        indicator: "explicit-key-ind",
        next: key ?? sep?.[0],
        offset,
        onError,
        parentIndent: bm.indent,
        startOnNewline: true
      });
      const implicitKey = !keyProps.found;
      if (implicitKey) {
        if (key) {
          if (key.type === "block-seq")
            onError(offset, "BLOCK_AS_IMPLICIT_KEY", "A block sequence may not be used as an implicit map key");
          else if ("indent" in key && key.indent !== bm.indent)
            onError(offset, "BAD_INDENT", startColMsg);
        }
        if (!keyProps.anchor && !keyProps.tag && !sep) {
          commentEnd = keyProps.end;
          if (keyProps.comment) {
            if (map2.comment)
              map2.comment += "\n" + keyProps.comment;
            else
              map2.comment = keyProps.comment;
          }
          continue;
        }
        if (keyProps.newlineAfterProp || utilContainsNewline2.containsNewline(key)) {
          onError(key ?? start[start.length - 1], "MULTILINE_IMPLICIT_KEY", "Implicit keys need to be on a single line");
        }
      } else if (keyProps.found?.indent !== bm.indent) {
        onError(offset, "BAD_INDENT", startColMsg);
      }
      ctx.atKey = true;
      const keyStart = keyProps.end;
      const keyNode = key ? composeNode2(ctx, key, keyProps, onError) : composeEmptyNode(ctx, keyStart, start, null, keyProps, onError);
      if (ctx.schema.compat)
        utilFlowIndentCheck2.flowIndentCheck(bm.indent, key, onError);
      ctx.atKey = false;
      if (utilMapIncludes2.mapIncludes(ctx, map2.items, keyNode))
        onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
      const valueProps = resolveProps2.resolveProps(sep ?? [], {
        indicator: "map-value-ind",
        next: value,
        offset: keyNode.range[2],
        onError,
        parentIndent: bm.indent,
        startOnNewline: !key || key.type === "block-scalar"
      });
      offset = valueProps.end;
      if (valueProps.found) {
        if (implicitKey) {
          if (value?.type === "block-map" && !valueProps.hasNewline)
            onError(offset, "BLOCK_AS_IMPLICIT_KEY", "Nested mappings are not allowed in compact mappings");
          if (ctx.options.strict && keyProps.start < valueProps.found.offset - 1024)
            onError(keyNode.range, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit block mapping key");
        }
        const valueNode = value ? composeNode2(ctx, value, valueProps, onError) : composeEmptyNode(ctx, offset, sep, null, valueProps, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck2.flowIndentCheck(bm.indent, value, onError);
        offset = valueNode.range[2];
        const pair = new Pair2.Pair(keyNode, valueNode);
        if (ctx.options.keepSourceTokens)
          pair.srcToken = collItem;
        map2.items.push(pair);
      } else {
        if (implicitKey)
          onError(keyNode.range, "MISSING_CHAR", "Implicit map keys need to be followed by map values");
        if (valueProps.comment) {
          if (keyNode.comment)
            keyNode.comment += "\n" + valueProps.comment;
          else
            keyNode.comment = valueProps.comment;
        }
        const pair = new Pair2.Pair(keyNode);
        if (ctx.options.keepSourceTokens)
          pair.srcToken = collItem;
        map2.items.push(pair);
      }
    }
    if (commentEnd && commentEnd < offset)
      onError(commentEnd, "IMPOSSIBLE", "Map comment with trailing content");
    map2.range = [bm.offset, offset, commentEnd ?? offset];
    return map2;
  }
  resolveBlockMap.resolveBlockMap = resolveBlockMap$1;
  return resolveBlockMap;
}
var resolveBlockSeq = {};
var hasRequiredResolveBlockSeq;
function requireResolveBlockSeq() {
  if (hasRequiredResolveBlockSeq) return resolveBlockSeq;
  hasRequiredResolveBlockSeq = 1;
  var YAMLSeq2 = requireYAMLSeq();
  var resolveProps2 = requireResolveProps();
  var utilFlowIndentCheck2 = requireUtilFlowIndentCheck();
  function resolveBlockSeq$1({ composeNode: composeNode2, composeEmptyNode }, ctx, bs, onError, tag) {
    const NodeClass = tag?.nodeClass ?? YAMLSeq2.YAMLSeq;
    const seq2 = new NodeClass(ctx.schema);
    if (ctx.atRoot)
      ctx.atRoot = false;
    if (ctx.atKey)
      ctx.atKey = false;
    let offset = bs.offset;
    let commentEnd = null;
    for (const { start, value } of bs.items) {
      const props = resolveProps2.resolveProps(start, {
        indicator: "seq-item-ind",
        next: value,
        offset,
        onError,
        parentIndent: bs.indent,
        startOnNewline: true
      });
      if (!props.found) {
        if (props.anchor || props.tag || value) {
          if (value?.type === "block-seq")
            onError(props.end, "BAD_INDENT", "All sequence items must start at the same column");
          else
            onError(offset, "MISSING_CHAR", "Sequence item without - indicator");
        } else {
          commentEnd = props.end;
          if (props.comment)
            seq2.comment = props.comment;
          continue;
        }
      }
      const node2 = value ? composeNode2(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, start, null, props, onError);
      if (ctx.schema.compat)
        utilFlowIndentCheck2.flowIndentCheck(bs.indent, value, onError);
      offset = node2.range[2];
      seq2.items.push(node2);
    }
    seq2.range = [bs.offset, offset, commentEnd ?? offset];
    return seq2;
  }
  resolveBlockSeq.resolveBlockSeq = resolveBlockSeq$1;
  return resolveBlockSeq;
}
var resolveFlowCollection = {};
var resolveEnd = {};
var hasRequiredResolveEnd;
function requireResolveEnd() {
  if (hasRequiredResolveEnd) return resolveEnd;
  hasRequiredResolveEnd = 1;
  function resolveEnd$1(end, offset, reqSpace, onError) {
    let comment = "";
    if (end) {
      let hasSpace = false;
      let sep = "";
      for (const token of end) {
        const { source, type } = token;
        switch (type) {
          case "space":
            hasSpace = true;
            break;
          case "comment": {
            if (reqSpace && !hasSpace)
              onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
            const cb = source.substring(1) || " ";
            if (!comment)
              comment = cb;
            else
              comment += sep + cb;
            sep = "";
            break;
          }
          case "newline":
            if (comment)
              sep += source;
            hasSpace = true;
            break;
          default:
            onError(token, "UNEXPECTED_TOKEN", `Unexpected ${type} at node end`);
        }
        offset += source.length;
      }
    }
    return { comment, offset };
  }
  resolveEnd.resolveEnd = resolveEnd$1;
  return resolveEnd;
}
var hasRequiredResolveFlowCollection;
function requireResolveFlowCollection() {
  if (hasRequiredResolveFlowCollection) return resolveFlowCollection;
  hasRequiredResolveFlowCollection = 1;
  var identity2 = requireIdentity();
  var Pair2 = requirePair();
  var YAMLMap2 = requireYAMLMap();
  var YAMLSeq2 = requireYAMLSeq();
  var resolveEnd2 = requireResolveEnd();
  var resolveProps2 = requireResolveProps();
  var utilContainsNewline2 = requireUtilContainsNewline();
  var utilMapIncludes2 = requireUtilMapIncludes();
  const blockMsg = "Block collections are not allowed within flow collections";
  const isBlock = (token) => token && (token.type === "block-map" || token.type === "block-seq");
  function resolveFlowCollection$1({ composeNode: composeNode2, composeEmptyNode }, ctx, fc, onError, tag) {
    const isMap = fc.start.source === "{";
    const fcName = isMap ? "flow map" : "flow sequence";
    const NodeClass = tag?.nodeClass ?? (isMap ? YAMLMap2.YAMLMap : YAMLSeq2.YAMLSeq);
    const coll = new NodeClass(ctx.schema);
    coll.flow = true;
    const atRoot = ctx.atRoot;
    if (atRoot)
      ctx.atRoot = false;
    if (ctx.atKey)
      ctx.atKey = false;
    let offset = fc.offset + fc.start.source.length;
    for (let i = 0; i < fc.items.length; ++i) {
      const collItem = fc.items[i];
      const { start, key, sep, value } = collItem;
      const props = resolveProps2.resolveProps(start, {
        flow: fcName,
        indicator: "explicit-key-ind",
        next: key ?? sep?.[0],
        offset,
        onError,
        parentIndent: fc.indent,
        startOnNewline: false
      });
      if (!props.found) {
        if (!props.anchor && !props.tag && !sep && !value) {
          if (i === 0 && props.comma)
            onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
          else if (i < fc.items.length - 1)
            onError(props.start, "UNEXPECTED_TOKEN", `Unexpected empty item in ${fcName}`);
          if (props.comment) {
            if (coll.comment)
              coll.comment += "\n" + props.comment;
            else
              coll.comment = props.comment;
          }
          offset = props.end;
          continue;
        }
        if (!isMap && ctx.options.strict && utilContainsNewline2.containsNewline(key))
          onError(
            key,
            // checked by containsNewline()
            "MULTILINE_IMPLICIT_KEY",
            "Implicit keys of flow sequence pairs need to be on a single line"
          );
      }
      if (i === 0) {
        if (props.comma)
          onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
      } else {
        if (!props.comma)
          onError(props.start, "MISSING_CHAR", `Missing , between ${fcName} items`);
        if (props.comment) {
          let prevItemComment = "";
          loop: for (const st of start) {
            switch (st.type) {
              case "comma":
              case "space":
                break;
              case "comment":
                prevItemComment = st.source.substring(1);
                break loop;
              default:
                break loop;
            }
          }
          if (prevItemComment) {
            let prev = coll.items[coll.items.length - 1];
            if (identity2.isPair(prev))
              prev = prev.value ?? prev.key;
            if (prev.comment)
              prev.comment += "\n" + prevItemComment;
            else
              prev.comment = prevItemComment;
            props.comment = props.comment.substring(prevItemComment.length + 1);
          }
        }
      }
      if (!isMap && !sep && !props.found) {
        const valueNode = value ? composeNode2(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, sep, null, props, onError);
        coll.items.push(valueNode);
        offset = valueNode.range[2];
        if (isBlock(value))
          onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
      } else {
        ctx.atKey = true;
        const keyStart = props.end;
        const keyNode = key ? composeNode2(ctx, key, props, onError) : composeEmptyNode(ctx, keyStart, start, null, props, onError);
        if (isBlock(key))
          onError(keyNode.range, "BLOCK_IN_FLOW", blockMsg);
        ctx.atKey = false;
        const valueProps = resolveProps2.resolveProps(sep ?? [], {
          flow: fcName,
          indicator: "map-value-ind",
          next: value,
          offset: keyNode.range[2],
          onError,
          parentIndent: fc.indent,
          startOnNewline: false
        });
        if (valueProps.found) {
          if (!isMap && !props.found && ctx.options.strict) {
            if (sep)
              for (const st of sep) {
                if (st === valueProps.found)
                  break;
                if (st.type === "newline") {
                  onError(st, "MULTILINE_IMPLICIT_KEY", "Implicit keys of flow sequence pairs need to be on a single line");
                  break;
                }
              }
            if (props.start < valueProps.found.offset - 1024)
              onError(valueProps.found, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit flow sequence key");
          }
        } else if (value) {
          if ("source" in value && value.source?.[0] === ":")
            onError(value, "MISSING_CHAR", `Missing space after : in ${fcName}`);
          else
            onError(valueProps.start, "MISSING_CHAR", `Missing , or : between ${fcName} items`);
        }
        const valueNode = value ? composeNode2(ctx, value, valueProps, onError) : valueProps.found ? composeEmptyNode(ctx, valueProps.end, sep, null, valueProps, onError) : null;
        if (valueNode) {
          if (isBlock(value))
            onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
        } else if (valueProps.comment) {
          if (keyNode.comment)
            keyNode.comment += "\n" + valueProps.comment;
          else
            keyNode.comment = valueProps.comment;
        }
        const pair = new Pair2.Pair(keyNode, valueNode);
        if (ctx.options.keepSourceTokens)
          pair.srcToken = collItem;
        if (isMap) {
          const map2 = coll;
          if (utilMapIncludes2.mapIncludes(ctx, map2.items, keyNode))
            onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
          map2.items.push(pair);
        } else {
          const map2 = new YAMLMap2.YAMLMap(ctx.schema);
          map2.flow = true;
          map2.items.push(pair);
          const endRange = (valueNode ?? keyNode).range;
          map2.range = [keyNode.range[0], endRange[1], endRange[2]];
          coll.items.push(map2);
        }
        offset = valueNode ? valueNode.range[2] : valueProps.end;
      }
    }
    const expectedEnd = isMap ? "}" : "]";
    const [ce, ...ee] = fc.end;
    let cePos = offset;
    if (ce?.source === expectedEnd)
      cePos = ce.offset + ce.source.length;
    else {
      const name = fcName[0].toUpperCase() + fcName.substring(1);
      const msg = atRoot ? `${name} must end with a ${expectedEnd}` : `${name} in block collection must be sufficiently indented and end with a ${expectedEnd}`;
      onError(offset, atRoot ? "MISSING_CHAR" : "BAD_INDENT", msg);
      if (ce && ce.source.length !== 1)
        ee.unshift(ce);
    }
    if (ee.length > 0) {
      const end = resolveEnd2.resolveEnd(ee, cePos, ctx.options.strict, onError);
      if (end.comment) {
        if (coll.comment)
          coll.comment += "\n" + end.comment;
        else
          coll.comment = end.comment;
      }
      coll.range = [fc.offset, cePos, end.offset];
    } else {
      coll.range = [fc.offset, cePos, cePos];
    }
    return coll;
  }
  resolveFlowCollection.resolveFlowCollection = resolveFlowCollection$1;
  return resolveFlowCollection;
}
var hasRequiredComposeCollection;
function requireComposeCollection() {
  if (hasRequiredComposeCollection) return composeCollection;
  hasRequiredComposeCollection = 1;
  var identity2 = requireIdentity();
  var Scalar2 = requireScalar();
  var YAMLMap2 = requireYAMLMap();
  var YAMLSeq2 = requireYAMLSeq();
  var resolveBlockMap2 = requireResolveBlockMap();
  var resolveBlockSeq2 = requireResolveBlockSeq();
  var resolveFlowCollection2 = requireResolveFlowCollection();
  function resolveCollection(CN, ctx, token, onError, tagName, tag) {
    const coll = token.type === "block-map" ? resolveBlockMap2.resolveBlockMap(CN, ctx, token, onError, tag) : token.type === "block-seq" ? resolveBlockSeq2.resolveBlockSeq(CN, ctx, token, onError, tag) : resolveFlowCollection2.resolveFlowCollection(CN, ctx, token, onError, tag);
    const Coll = coll.constructor;
    if (tagName === "!" || tagName === Coll.tagName) {
      coll.tag = Coll.tagName;
      return coll;
    }
    if (tagName)
      coll.tag = tagName;
    return coll;
  }
  function composeCollection$1(CN, ctx, token, props, onError) {
    const tagToken = props.tag;
    const tagName = !tagToken ? null : ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg));
    if (token.type === "block-seq") {
      const { anchor, newlineAfterProp: nl } = props;
      const lastProp = anchor && tagToken ? anchor.offset > tagToken.offset ? anchor : tagToken : anchor ?? tagToken;
      if (lastProp && (!nl || nl.offset < lastProp.offset)) {
        const message = "Missing newline after block sequence props";
        onError(lastProp, "MISSING_CHAR", message);
      }
    }
    const expType = token.type === "block-map" ? "map" : token.type === "block-seq" ? "seq" : token.start.source === "{" ? "map" : "seq";
    if (!tagToken || !tagName || tagName === "!" || tagName === YAMLMap2.YAMLMap.tagName && expType === "map" || tagName === YAMLSeq2.YAMLSeq.tagName && expType === "seq") {
      return resolveCollection(CN, ctx, token, onError, tagName);
    }
    let tag = ctx.schema.tags.find((t) => t.tag === tagName && t.collection === expType);
    if (!tag) {
      const kt = ctx.schema.knownTags[tagName];
      if (kt?.collection === expType) {
        ctx.schema.tags.push(Object.assign({}, kt, { default: false }));
        tag = kt;
      } else {
        if (kt) {
          onError(tagToken, "BAD_COLLECTION_TYPE", `${kt.tag} used for ${expType} collection, but expects ${kt.collection ?? "scalar"}`, true);
        } else {
          onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, true);
        }
        return resolveCollection(CN, ctx, token, onError, tagName);
      }
    }
    const coll = resolveCollection(CN, ctx, token, onError, tagName, tag);
    const res = tag.resolve?.(coll, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg), ctx.options) ?? coll;
    const node2 = identity2.isNode(res) ? res : new Scalar2.Scalar(res);
    node2.range = coll.range;
    node2.tag = tagName;
    if (tag?.format)
      node2.format = tag.format;
    return node2;
  }
  composeCollection.composeCollection = composeCollection$1;
  return composeCollection;
}
var composeScalar = {};
var resolveBlockScalar = {};
var hasRequiredResolveBlockScalar;
function requireResolveBlockScalar() {
  if (hasRequiredResolveBlockScalar) return resolveBlockScalar;
  hasRequiredResolveBlockScalar = 1;
  var Scalar2 = requireScalar();
  function resolveBlockScalar$1(ctx, scalar, onError) {
    const start = scalar.offset;
    const header = parseBlockScalarHeader(scalar, ctx.options.strict, onError);
    if (!header)
      return { value: "", type: null, comment: "", range: [start, start, start] };
    const type = header.mode === ">" ? Scalar2.Scalar.BLOCK_FOLDED : Scalar2.Scalar.BLOCK_LITERAL;
    const lines = scalar.source ? splitLines(scalar.source) : [];
    let chompStart = lines.length;
    for (let i = lines.length - 1; i >= 0; --i) {
      const content = lines[i][1];
      if (content === "" || content === "\r")
        chompStart = i;
      else
        break;
    }
    if (chompStart === 0) {
      const value2 = header.chomp === "+" && lines.length > 0 ? "\n".repeat(Math.max(1, lines.length - 1)) : "";
      let end2 = start + header.length;
      if (scalar.source)
        end2 += scalar.source.length;
      return { value: value2, type, comment: header.comment, range: [start, end2, end2] };
    }
    let trimIndent = scalar.indent + header.indent;
    let offset = scalar.offset + header.length;
    let contentStart = 0;
    for (let i = 0; i < chompStart; ++i) {
      const [indent, content] = lines[i];
      if (content === "" || content === "\r") {
        if (header.indent === 0 && indent.length > trimIndent)
          trimIndent = indent.length;
      } else {
        if (indent.length < trimIndent) {
          const message = "Block scalars with more-indented leading empty lines must use an explicit indentation indicator";
          onError(offset + indent.length, "MISSING_CHAR", message);
        }
        if (header.indent === 0)
          trimIndent = indent.length;
        contentStart = i;
        if (trimIndent === 0 && !ctx.atRoot) {
          const message = "Block scalar values in collections must be indented";
          onError(offset, "BAD_INDENT", message);
        }
        break;
      }
      offset += indent.length + content.length + 1;
    }
    for (let i = lines.length - 1; i >= chompStart; --i) {
      if (lines[i][0].length > trimIndent)
        chompStart = i + 1;
    }
    let value = "";
    let sep = "";
    let prevMoreIndented = false;
    for (let i = 0; i < contentStart; ++i)
      value += lines[i][0].slice(trimIndent) + "\n";
    for (let i = contentStart; i < chompStart; ++i) {
      let [indent, content] = lines[i];
      offset += indent.length + content.length + 1;
      const crlf = content[content.length - 1] === "\r";
      if (crlf)
        content = content.slice(0, -1);
      if (content && indent.length < trimIndent) {
        const src = header.indent ? "explicit indentation indicator" : "first line";
        const message = `Block scalar lines must not be less indented than their ${src}`;
        onError(offset - content.length - (crlf ? 2 : 1), "BAD_INDENT", message);
        indent = "";
      }
      if (type === Scalar2.Scalar.BLOCK_LITERAL) {
        value += sep + indent.slice(trimIndent) + content;
        sep = "\n";
      } else if (indent.length > trimIndent || content[0] === "	") {
        if (sep === " ")
          sep = "\n";
        else if (!prevMoreIndented && sep === "\n")
          sep = "\n\n";
        value += sep + indent.slice(trimIndent) + content;
        sep = "\n";
        prevMoreIndented = true;
      } else if (content === "") {
        if (sep === "\n")
          value += "\n";
        else
          sep = "\n";
      } else {
        value += sep + content;
        sep = " ";
        prevMoreIndented = false;
      }
    }
    switch (header.chomp) {
      case "-":
        break;
      case "+":
        for (let i = chompStart; i < lines.length; ++i)
          value += "\n" + lines[i][0].slice(trimIndent);
        if (value[value.length - 1] !== "\n")
          value += "\n";
        break;
      default:
        value += "\n";
    }
    const end = start + header.length + scalar.source.length;
    return { value, type, comment: header.comment, range: [start, end, end] };
  }
  function parseBlockScalarHeader({ offset, props }, strict, onError) {
    if (props[0].type !== "block-scalar-header") {
      onError(props[0], "IMPOSSIBLE", "Block scalar header not found");
      return null;
    }
    const { source } = props[0];
    const mode = source[0];
    let indent = 0;
    let chomp = "";
    let error = -1;
    for (let i = 1; i < source.length; ++i) {
      const ch = source[i];
      if (!chomp && (ch === "-" || ch === "+"))
        chomp = ch;
      else {
        const n = Number(ch);
        if (!indent && n)
          indent = n;
        else if (error === -1)
          error = offset + i;
      }
    }
    if (error !== -1)
      onError(error, "UNEXPECTED_TOKEN", `Block scalar header includes extra characters: ${source}`);
    let hasSpace = false;
    let comment = "";
    let length = source.length;
    for (let i = 1; i < props.length; ++i) {
      const token = props[i];
      switch (token.type) {
        case "space":
          hasSpace = true;
        // fallthrough
        case "newline":
          length += token.source.length;
          break;
        case "comment":
          if (strict && !hasSpace) {
            const message = "Comments must be separated from other tokens by white space characters";
            onError(token, "MISSING_CHAR", message);
          }
          length += token.source.length;
          comment = token.source.substring(1);
          break;
        case "error":
          onError(token, "UNEXPECTED_TOKEN", token.message);
          length += token.source.length;
          break;
        /* istanbul ignore next should not happen */
        default: {
          const message = `Unexpected token in block scalar header: ${token.type}`;
          onError(token, "UNEXPECTED_TOKEN", message);
          const ts = token.source;
          if (ts && typeof ts === "string")
            length += ts.length;
        }
      }
    }
    return { mode, indent, chomp, comment, length };
  }
  function splitLines(source) {
    const split = source.split(/\n( *)/);
    const first = split[0];
    const m = first.match(/^( *)/);
    const line0 = m?.[1] ? [m[1], first.slice(m[1].length)] : ["", first];
    const lines = [line0];
    for (let i = 1; i < split.length; i += 2)
      lines.push([split[i], split[i + 1]]);
    return lines;
  }
  resolveBlockScalar.resolveBlockScalar = resolveBlockScalar$1;
  return resolveBlockScalar;
}
var resolveFlowScalar = {};
var hasRequiredResolveFlowScalar;
function requireResolveFlowScalar() {
  if (hasRequiredResolveFlowScalar) return resolveFlowScalar;
  hasRequiredResolveFlowScalar = 1;
  var Scalar2 = requireScalar();
  var resolveEnd2 = requireResolveEnd();
  function resolveFlowScalar$1(scalar, strict, onError) {
    const { offset, type, source, end } = scalar;
    let _type;
    let value;
    const _onError = (rel, code, msg) => onError(offset + rel, code, msg);
    switch (type) {
      case "scalar":
        _type = Scalar2.Scalar.PLAIN;
        value = plainValue(source, _onError);
        break;
      case "single-quoted-scalar":
        _type = Scalar2.Scalar.QUOTE_SINGLE;
        value = singleQuotedValue(source, _onError);
        break;
      case "double-quoted-scalar":
        _type = Scalar2.Scalar.QUOTE_DOUBLE;
        value = doubleQuotedValue(source, _onError);
        break;
      /* istanbul ignore next should not happen */
      default:
        onError(scalar, "UNEXPECTED_TOKEN", `Expected a flow scalar value, but found: ${type}`);
        return {
          value: "",
          type: null,
          comment: "",
          range: [offset, offset + source.length, offset + source.length]
        };
    }
    const valueEnd = offset + source.length;
    const re = resolveEnd2.resolveEnd(end, valueEnd, strict, onError);
    return {
      value,
      type: _type,
      comment: re.comment,
      range: [offset, valueEnd, re.offset]
    };
  }
  function plainValue(source, onError) {
    let badChar = "";
    switch (source[0]) {
      /* istanbul ignore next should not happen */
      case "	":
        badChar = "a tab character";
        break;
      case ",":
        badChar = "flow indicator character ,";
        break;
      case "%":
        badChar = "directive indicator character %";
        break;
      case "|":
      case ">": {
        badChar = `block scalar indicator ${source[0]}`;
        break;
      }
      case "@":
      case "`": {
        badChar = `reserved character ${source[0]}`;
        break;
      }
    }
    if (badChar)
      onError(0, "BAD_SCALAR_START", `Plain value cannot start with ${badChar}`);
    return unfoldLines(source);
  }
  function singleQuotedValue(source, onError) {
    if (source[source.length - 1] !== "'" || source.length === 1)
      onError(source.length, "MISSING_CHAR", "Missing closing 'quote");
    return unfoldLines(source.slice(1, -1)).replace(/''/g, "'");
  }
  function unfoldLines(source) {
    const line = /(.*?)\r?\n/sy;
    let match = line.exec(source);
    if (!match)
      return source;
    let trimEnd, trimBoth;
    try {
      trimEnd = new RegExp("(?<![ 	])[ 	]+$");
      trimBoth = new RegExp("^[ 	]+|(?<![ 	])[ 	]+$", "g");
    } catch {
      trimEnd = /[ \t]+$/;
      trimBoth = /^[ \t]+|[ \t]+$/g;
    }
    let res = match[1].replace(trimEnd, "");
    let sep = " ";
    let pos = line.lastIndex;
    while (match = line.exec(source)) {
      const lm = match[1].replace(trimBoth, "");
      if (lm === "") {
        if (sep === "\n")
          res += sep;
        else
          sep = "\n";
      } else {
        res += sep + lm;
        sep = " ";
      }
      pos = line.lastIndex;
    }
    const last = /[ \t]*(.*)/sy;
    last.lastIndex = pos;
    match = last.exec(source);
    return res + sep + (match?.[1] ?? "");
  }
  function doubleQuotedValue(source, onError) {
    let res = "";
    for (let i = 1; i < source.length - 1; ++i) {
      const ch = source[i];
      if (ch === "\r" && source[i + 1] === "\n")
        continue;
      if (ch === "\n") {
        const { fold, offset } = foldNewline(source, i);
        res += fold;
        i = offset;
      } else if (ch === "\\") {
        let next = source[++i];
        const cc = escapeCodes[next];
        if (cc)
          res += cc;
        else if (next === "\n") {
          next = source[i + 1];
          while (next === " " || next === "	")
            next = source[++i + 1];
        } else if (next === "\r" && source[i + 1] === "\n") {
          next = source[++i + 1];
          while (next === " " || next === "	")
            next = source[++i + 1];
        } else if (next === "x" || next === "u" || next === "U") {
          const length = next === "x" ? 2 : next === "u" ? 4 : 8;
          res += parseCharCode(source, i + 1, length, onError);
          i += length;
        } else {
          const raw = source.substr(i - 1, 2);
          onError(i - 1, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
          res += raw;
        }
      } else if (ch === " " || ch === "	") {
        const wsStart = i;
        let next = source[i + 1];
        while (next === " " || next === "	")
          next = source[++i + 1];
        if (next !== "\n" && !(next === "\r" && source[i + 2] === "\n"))
          res += i > wsStart ? source.slice(wsStart, i + 1) : ch;
      } else {
        res += ch;
      }
    }
    if (source[source.length - 1] !== '"' || source.length === 1)
      onError(source.length, "MISSING_CHAR", 'Missing closing "quote');
    return res;
  }
  function foldNewline(source, offset) {
    let fold = "";
    let ch = source[offset + 1];
    while (ch === " " || ch === "	" || ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[offset + 2] !== "\n")
        break;
      if (ch === "\n")
        fold += "\n";
      offset += 1;
      ch = source[offset + 1];
    }
    if (!fold)
      fold = " ";
    return { fold, offset };
  }
  const escapeCodes = {
    "0": "\0",
    // null character
    a: "\x07",
    // bell character
    b: "\b",
    // backspace
    e: "\x1B",
    // escape character
    f: "\f",
    // form feed
    n: "\n",
    // line feed
    r: "\r",
    // carriage return
    t: "	",
    // horizontal tab
    v: "\v",
    // vertical tab
    N: "",
    // Unicode next line
    _: " ",
    // Unicode non-breaking space
    L: "\u2028",
    // Unicode line separator
    P: "\u2029",
    // Unicode paragraph separator
    " ": " ",
    '"': '"',
    "/": "/",
    "\\": "\\",
    "	": "	"
  };
  function parseCharCode(source, offset, length, onError) {
    const cc = source.substr(offset, length);
    const ok = cc.length === length && /^[0-9a-fA-F]+$/.test(cc);
    const code = ok ? parseInt(cc, 16) : NaN;
    try {
      return String.fromCodePoint(code);
    } catch {
      const raw = source.substr(offset - 2, length + 2);
      onError(offset - 2, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
      return raw;
    }
  }
  resolveFlowScalar.resolveFlowScalar = resolveFlowScalar$1;
  return resolveFlowScalar;
}
var hasRequiredComposeScalar;
function requireComposeScalar() {
  if (hasRequiredComposeScalar) return composeScalar;
  hasRequiredComposeScalar = 1;
  var identity2 = requireIdentity();
  var Scalar2 = requireScalar();
  var resolveBlockScalar2 = requireResolveBlockScalar();
  var resolveFlowScalar2 = requireResolveFlowScalar();
  function composeScalar$1(ctx, token, tagToken, onError) {
    const { value, type, comment, range } = token.type === "block-scalar" ? resolveBlockScalar2.resolveBlockScalar(ctx, token, onError) : resolveFlowScalar2.resolveFlowScalar(token, ctx.options.strict, onError);
    const tagName = tagToken ? ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg)) : null;
    let tag;
    if (ctx.options.stringKeys && ctx.atKey) {
      tag = ctx.schema[identity2.SCALAR];
    } else if (tagName)
      tag = findScalarTagByName(ctx.schema, value, tagName, tagToken, onError);
    else if (token.type === "scalar")
      tag = findScalarTagByTest(ctx, value, token, onError);
    else
      tag = ctx.schema[identity2.SCALAR];
    let scalar;
    try {
      const res = tag.resolve(value, (msg) => onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg), ctx.options);
      scalar = identity2.isScalar(res) ? res : new Scalar2.Scalar(res);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg);
      scalar = new Scalar2.Scalar(value);
    }
    scalar.range = range;
    scalar.source = value;
    if (type)
      scalar.type = type;
    if (tagName)
      scalar.tag = tagName;
    if (tag.format)
      scalar.format = tag.format;
    if (comment)
      scalar.comment = comment;
    return scalar;
  }
  function findScalarTagByName(schema2, value, tagName, tagToken, onError) {
    if (tagName === "!")
      return schema2[identity2.SCALAR];
    const matchWithTest = [];
    for (const tag of schema2.tags) {
      if (!tag.collection && tag.tag === tagName) {
        if (tag.default && tag.test)
          matchWithTest.push(tag);
        else
          return tag;
      }
    }
    for (const tag of matchWithTest)
      if (tag.test?.test(value))
        return tag;
    const kt = schema2.knownTags[tagName];
    if (kt && !kt.collection) {
      schema2.tags.push(Object.assign({}, kt, { default: false, test: void 0 }));
      return kt;
    }
    onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, tagName !== "tag:yaml.org,2002:str");
    return schema2[identity2.SCALAR];
  }
  function findScalarTagByTest({ atKey, directives: directives2, schema: schema2 }, value, token, onError) {
    const tag = schema2.tags.find((tag2) => (tag2.default === true || atKey && tag2.default === "key") && tag2.test?.test(value)) || schema2[identity2.SCALAR];
    if (schema2.compat) {
      const compat = schema2.compat.find((tag2) => tag2.default && tag2.test?.test(value)) ?? schema2[identity2.SCALAR];
      if (tag.tag !== compat.tag) {
        const ts = directives2.tagString(tag.tag);
        const cs = directives2.tagString(compat.tag);
        const msg = `Value may be parsed as either ${ts} or ${cs}`;
        onError(token, "TAG_RESOLVE_FAILED", msg, true);
      }
    }
    return tag;
  }
  composeScalar.composeScalar = composeScalar$1;
  return composeScalar;
}
var utilEmptyScalarPosition = {};
var hasRequiredUtilEmptyScalarPosition;
function requireUtilEmptyScalarPosition() {
  if (hasRequiredUtilEmptyScalarPosition) return utilEmptyScalarPosition;
  hasRequiredUtilEmptyScalarPosition = 1;
  function emptyScalarPosition(offset, before, pos) {
    if (before) {
      pos ?? (pos = before.length);
      for (let i = pos - 1; i >= 0; --i) {
        let st = before[i];
        switch (st.type) {
          case "space":
          case "comment":
          case "newline":
            offset -= st.source.length;
            continue;
        }
        st = before[++i];
        while (st?.type === "space") {
          offset += st.source.length;
          st = before[++i];
        }
        break;
      }
    }
    return offset;
  }
  utilEmptyScalarPosition.emptyScalarPosition = emptyScalarPosition;
  return utilEmptyScalarPosition;
}
var hasRequiredComposeNode;
function requireComposeNode() {
  if (hasRequiredComposeNode) return composeNode;
  hasRequiredComposeNode = 1;
  var Alias2 = requireAlias();
  var identity2 = requireIdentity();
  var composeCollection2 = requireComposeCollection();
  var composeScalar2 = requireComposeScalar();
  var resolveEnd2 = requireResolveEnd();
  var utilEmptyScalarPosition2 = requireUtilEmptyScalarPosition();
  const CN = { composeNode: composeNode$1, composeEmptyNode };
  function composeNode$1(ctx, token, props, onError) {
    const atKey = ctx.atKey;
    const { spaceBefore, comment, anchor, tag } = props;
    let node2;
    let isSrcToken = true;
    switch (token.type) {
      case "alias":
        node2 = composeAlias(ctx, token, onError);
        if (anchor || tag)
          onError(token, "ALIAS_PROPS", "An alias node must not specify any properties");
        break;
      case "scalar":
      case "single-quoted-scalar":
      case "double-quoted-scalar":
      case "block-scalar":
        node2 = composeScalar2.composeScalar(ctx, token, tag, onError);
        if (anchor)
          node2.anchor = anchor.source.substring(1);
        break;
      case "block-map":
      case "block-seq":
      case "flow-collection":
        try {
          node2 = composeCollection2.composeCollection(CN, ctx, token, props, onError);
          if (anchor)
            node2.anchor = anchor.source.substring(1);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          onError(token, "RESOURCE_EXHAUSTION", message);
        }
        break;
      default: {
        const message = token.type === "error" ? token.message : `Unsupported token (type: ${token.type})`;
        onError(token, "UNEXPECTED_TOKEN", message);
        isSrcToken = false;
      }
    }
    node2 ?? (node2 = composeEmptyNode(ctx, token.offset, void 0, null, props, onError));
    if (anchor && node2.anchor === "")
      onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
    if (atKey && ctx.options.stringKeys && (!identity2.isScalar(node2) || typeof node2.value !== "string" || node2.tag && node2.tag !== "tag:yaml.org,2002:str")) {
      const msg = "With stringKeys, all keys must be strings";
      onError(tag ?? token, "NON_STRING_KEY", msg);
    }
    if (spaceBefore)
      node2.spaceBefore = true;
    if (comment) {
      if (token.type === "scalar" && token.source === "")
        node2.comment = comment;
      else
        node2.commentBefore = comment;
    }
    if (ctx.options.keepSourceTokens && isSrcToken)
      node2.srcToken = token;
    return node2;
  }
  function composeEmptyNode(ctx, offset, before, pos, { spaceBefore, comment, anchor, tag, end }, onError) {
    const token = {
      type: "scalar",
      offset: utilEmptyScalarPosition2.emptyScalarPosition(offset, before, pos),
      indent: -1,
      source: ""
    };
    const node2 = composeScalar2.composeScalar(ctx, token, tag, onError);
    if (anchor) {
      node2.anchor = anchor.source.substring(1);
      if (node2.anchor === "")
        onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
    }
    if (spaceBefore)
      node2.spaceBefore = true;
    if (comment) {
      node2.comment = comment;
      node2.range[2] = end;
    }
    return node2;
  }
  function composeAlias({ options }, { offset, source, end }, onError) {
    const alias = new Alias2.Alias(source.substring(1));
    if (alias.source === "")
      onError(offset, "BAD_ALIAS", "Alias cannot be an empty string");
    if (alias.source.endsWith(":"))
      onError(offset + source.length - 1, "BAD_ALIAS", "Alias ending in : is ambiguous", true);
    const valueEnd = offset + source.length;
    const re = resolveEnd2.resolveEnd(end, valueEnd, options.strict, onError);
    alias.range = [offset, valueEnd, re.offset];
    if (re.comment)
      alias.comment = re.comment;
    return alias;
  }
  composeNode.composeEmptyNode = composeEmptyNode;
  composeNode.composeNode = composeNode$1;
  return composeNode;
}
var hasRequiredComposeDoc;
function requireComposeDoc() {
  if (hasRequiredComposeDoc) return composeDoc;
  hasRequiredComposeDoc = 1;
  var Document2 = requireDocument();
  var composeNode2 = requireComposeNode();
  var resolveEnd2 = requireResolveEnd();
  var resolveProps2 = requireResolveProps();
  function composeDoc$1(options, directives2, { offset, start, value, end }, onError) {
    const opts = Object.assign({ _directives: directives2 }, options);
    const doc = new Document2.Document(void 0, opts);
    const ctx = {
      atKey: false,
      atRoot: true,
      directives: doc.directives,
      options: doc.options,
      schema: doc.schema
    };
    const props = resolveProps2.resolveProps(start, {
      indicator: "doc-start",
      next: value ?? end?.[0],
      offset,
      onError,
      parentIndent: 0,
      startOnNewline: true
    });
    if (props.found) {
      doc.directives.docStart = true;
      if (value && (value.type === "block-map" || value.type === "block-seq") && !props.hasNewline)
        onError(props.end, "MISSING_CHAR", "Block collection cannot start on same line with directives-end marker");
    }
    doc.contents = value ? composeNode2.composeNode(ctx, value, props, onError) : composeNode2.composeEmptyNode(ctx, props.end, start, null, props, onError);
    const contentEnd = doc.contents.range[2];
    const re = resolveEnd2.resolveEnd(end, contentEnd, false, onError);
    if (re.comment)
      doc.comment = re.comment;
    doc.range = [offset, contentEnd, re.offset];
    return doc;
  }
  composeDoc.composeDoc = composeDoc$1;
  return composeDoc;
}
var hasRequiredComposer;
function requireComposer() {
  if (hasRequiredComposer) return composer;
  hasRequiredComposer = 1;
  var node_process = require$$0;
  var directives2 = requireDirectives();
  var Document2 = requireDocument();
  var errors2 = requireErrors();
  var identity2 = requireIdentity();
  var composeDoc2 = requireComposeDoc();
  var resolveEnd2 = requireResolveEnd();
  function getErrorPos(src) {
    if (typeof src === "number")
      return [src, src + 1];
    if (Array.isArray(src))
      return src.length === 2 ? src : [src[0], src[1]];
    const { offset, source } = src;
    return [offset, offset + (typeof source === "string" ? source.length : 1)];
  }
  function parsePrelude(prelude) {
    let comment = "";
    let atComment = false;
    let afterEmptyLine = false;
    for (let i = 0; i < prelude.length; ++i) {
      const source = prelude[i];
      switch (source[0]) {
        case "#":
          comment += (comment === "" ? "" : afterEmptyLine ? "\n\n" : "\n") + (source.substring(1) || " ");
          atComment = true;
          afterEmptyLine = false;
          break;
        case "%":
          if (prelude[i + 1]?.[0] !== "#")
            i += 1;
          atComment = false;
          break;
        default:
          if (!atComment)
            afterEmptyLine = true;
          atComment = false;
      }
    }
    return { comment, afterEmptyLine };
  }
  class Composer {
    constructor(options = {}) {
      this.doc = null;
      this.atDirectives = false;
      this.prelude = [];
      this.errors = [];
      this.warnings = [];
      this.onError = (source, code, message, warning) => {
        const pos = getErrorPos(source);
        if (warning)
          this.warnings.push(new errors2.YAMLWarning(pos, code, message));
        else
          this.errors.push(new errors2.YAMLParseError(pos, code, message));
      };
      this.directives = new directives2.Directives({ version: options.version || "1.2" });
      this.options = options;
    }
    decorate(doc, afterDoc) {
      const { comment, afterEmptyLine } = parsePrelude(this.prelude);
      if (comment) {
        const dc = doc.contents;
        if (afterDoc) {
          doc.comment = doc.comment ? `${doc.comment}
${comment}` : comment;
        } else if (afterEmptyLine || doc.directives.docStart || !dc) {
          doc.commentBefore = comment;
        } else if (identity2.isCollection(dc) && !dc.flow && dc.items.length > 0) {
          let it = dc.items[0];
          if (identity2.isPair(it))
            it = it.key;
          const cb = it.commentBefore;
          it.commentBefore = cb ? `${comment}
${cb}` : comment;
        } else {
          const cb = dc.commentBefore;
          dc.commentBefore = cb ? `${comment}
${cb}` : comment;
        }
      }
      if (afterDoc) {
        for (let i = 0; i < this.errors.length; ++i)
          doc.errors.push(this.errors[i]);
        for (let i = 0; i < this.warnings.length; ++i)
          doc.warnings.push(this.warnings[i]);
      } else {
        doc.errors = this.errors;
        doc.warnings = this.warnings;
      }
      this.prelude = [];
      this.errors = [];
      this.warnings = [];
    }
    /**
     * Current stream status information.
     *
     * Mostly useful at the end of input for an empty stream.
     */
    streamInfo() {
      return {
        comment: parsePrelude(this.prelude).comment,
        directives: this.directives,
        errors: this.errors,
        warnings: this.warnings
      };
    }
    /**
     * Compose tokens into documents.
     *
     * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
     * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
     */
    *compose(tokens, forceDoc = false, endOffset = -1) {
      for (const token of tokens)
        yield* this.next(token);
      yield* this.end(forceDoc, endOffset);
    }
    /** Advance the composer by one CST token. */
    *next(token) {
      if (node_process.env.LOG_STREAM)
        console.dir(token, { depth: null });
      switch (token.type) {
        case "directive":
          this.directives.add(token.source, (offset, message, warning) => {
            const pos = getErrorPos(token);
            pos[0] += offset;
            this.onError(pos, "BAD_DIRECTIVE", message, warning);
          });
          this.prelude.push(token.source);
          this.atDirectives = true;
          break;
        case "document": {
          const doc = composeDoc2.composeDoc(this.options, this.directives, token, this.onError);
          if (this.atDirectives && !doc.directives.docStart)
            this.onError(token, "MISSING_CHAR", "Missing directives-end/doc-start indicator line");
          this.decorate(doc, false);
          if (this.doc)
            yield this.doc;
          this.doc = doc;
          this.atDirectives = false;
          break;
        }
        case "byte-order-mark":
        case "space":
          break;
        case "comment":
        case "newline":
          this.prelude.push(token.source);
          break;
        case "error": {
          const msg = token.source ? `${token.message}: ${JSON.stringify(token.source)}` : token.message;
          const error = new errors2.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg);
          if (this.atDirectives || !this.doc)
            this.errors.push(error);
          else
            this.doc.errors.push(error);
          break;
        }
        case "doc-end": {
          if (!this.doc) {
            const msg = "Unexpected doc-end without preceding document";
            this.errors.push(new errors2.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg));
            break;
          }
          this.doc.directives.docEnd = true;
          const end = resolveEnd2.resolveEnd(token.end, token.offset + token.source.length, this.doc.options.strict, this.onError);
          this.decorate(this.doc, true);
          if (end.comment) {
            const dc = this.doc.comment;
            this.doc.comment = dc ? `${dc}
${end.comment}` : end.comment;
          }
          this.doc.range[2] = end.offset;
          break;
        }
        default:
          this.errors.push(new errors2.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", `Unsupported token ${token.type}`));
      }
    }
    /**
     * Call at end of input to yield any remaining document.
     *
     * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
     * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
     */
    *end(forceDoc = false, endOffset = -1) {
      if (this.doc) {
        this.decorate(this.doc, true);
        yield this.doc;
        this.doc = null;
      } else if (forceDoc) {
        const opts = Object.assign({ _directives: this.directives }, this.options);
        const doc = new Document2.Document(void 0, opts);
        if (this.atDirectives)
          this.onError(endOffset, "MISSING_CHAR", "Missing directives-end indicator line");
        doc.range = [0, endOffset, endOffset];
        this.decorate(doc, false);
        yield doc;
      }
    }
  }
  composer.Composer = Composer;
  return composer;
}
var cst = {};
var cstScalar = {};
var hasRequiredCstScalar;
function requireCstScalar() {
  if (hasRequiredCstScalar) return cstScalar;
  hasRequiredCstScalar = 1;
  var resolveBlockScalar2 = requireResolveBlockScalar();
  var resolveFlowScalar2 = requireResolveFlowScalar();
  var errors2 = requireErrors();
  var stringifyString2 = requireStringifyString();
  function resolveAsScalar(token, strict = true, onError) {
    if (token) {
      const _onError = (pos, code, message) => {
        const offset = typeof pos === "number" ? pos : Array.isArray(pos) ? pos[0] : pos.offset;
        if (onError)
          onError(offset, code, message);
        else
          throw new errors2.YAMLParseError([offset, offset + 1], code, message);
      };
      switch (token.type) {
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
          return resolveFlowScalar2.resolveFlowScalar(token, strict, _onError);
        case "block-scalar":
          return resolveBlockScalar2.resolveBlockScalar({ options: { strict } }, token, _onError);
      }
    }
    return null;
  }
  function createScalarToken(value, context) {
    const { implicitKey = false, indent, inFlow = false, offset = -1, type = "PLAIN" } = context;
    const source = stringifyString2.stringifyString({ type, value }, {
      implicitKey,
      indent: indent > 0 ? " ".repeat(indent) : "",
      inFlow,
      options: { blockQuote: true, lineWidth: -1 }
    });
    const end = context.end ?? [
      { type: "newline", offset: -1, indent, source: "\n" }
    ];
    switch (source[0]) {
      case "|":
      case ">": {
        const he = source.indexOf("\n");
        const head = source.substring(0, he);
        const body = source.substring(he + 1) + "\n";
        const props = [
          { type: "block-scalar-header", offset, indent, source: head }
        ];
        if (!addEndtoBlockProps(props, end))
          props.push({ type: "newline", offset: -1, indent, source: "\n" });
        return { type: "block-scalar", offset, indent, props, source: body };
      }
      case '"':
        return { type: "double-quoted-scalar", offset, indent, source, end };
      case "'":
        return { type: "single-quoted-scalar", offset, indent, source, end };
      default:
        return { type: "scalar", offset, indent, source, end };
    }
  }
  function setScalarValue(token, value, context = {}) {
    let { afterKey = false, implicitKey = false, inFlow = false, type } = context;
    let indent = "indent" in token ? token.indent : null;
    if (afterKey && typeof indent === "number")
      indent += 2;
    if (!type)
      switch (token.type) {
        case "single-quoted-scalar":
          type = "QUOTE_SINGLE";
          break;
        case "double-quoted-scalar":
          type = "QUOTE_DOUBLE";
          break;
        case "block-scalar": {
          const header = token.props[0];
          if (header.type !== "block-scalar-header")
            throw new Error("Invalid block scalar header");
          type = header.source[0] === ">" ? "BLOCK_FOLDED" : "BLOCK_LITERAL";
          break;
        }
        default:
          type = "PLAIN";
      }
    const source = stringifyString2.stringifyString({ type, value }, {
      implicitKey: implicitKey || indent === null,
      indent: indent !== null && indent > 0 ? " ".repeat(indent) : "",
      inFlow,
      options: { blockQuote: true, lineWidth: -1 }
    });
    switch (source[0]) {
      case "|":
      case ">":
        setBlockScalarValue(token, source);
        break;
      case '"':
        setFlowScalarValue(token, source, "double-quoted-scalar");
        break;
      case "'":
        setFlowScalarValue(token, source, "single-quoted-scalar");
        break;
      default:
        setFlowScalarValue(token, source, "scalar");
    }
  }
  function setBlockScalarValue(token, source) {
    const he = source.indexOf("\n");
    const head = source.substring(0, he);
    const body = source.substring(he + 1) + "\n";
    if (token.type === "block-scalar") {
      const header = token.props[0];
      if (header.type !== "block-scalar-header")
        throw new Error("Invalid block scalar header");
      header.source = head;
      token.source = body;
    } else {
      const { offset } = token;
      const indent = "indent" in token ? token.indent : -1;
      const props = [
        { type: "block-scalar-header", offset, indent, source: head }
      ];
      if (!addEndtoBlockProps(props, "end" in token ? token.end : void 0))
        props.push({ type: "newline", offset: -1, indent, source: "\n" });
      for (const key of Object.keys(token))
        if (key !== "type" && key !== "offset")
          delete token[key];
      Object.assign(token, { type: "block-scalar", indent, props, source: body });
    }
  }
  function addEndtoBlockProps(props, end) {
    if (end)
      for (const st of end)
        switch (st.type) {
          case "space":
          case "comment":
            props.push(st);
            break;
          case "newline":
            props.push(st);
            return true;
        }
    return false;
  }
  function setFlowScalarValue(token, source, type) {
    switch (token.type) {
      case "scalar":
      case "double-quoted-scalar":
      case "single-quoted-scalar":
        token.type = type;
        token.source = source;
        break;
      case "block-scalar": {
        const end = token.props.slice(1);
        let oa = source.length;
        if (token.props[0].type === "block-scalar-header")
          oa -= token.props[0].source.length;
        for (const tok of end)
          tok.offset += oa;
        delete token.props;
        Object.assign(token, { type, source, end });
        break;
      }
      case "block-map":
      case "block-seq": {
        const offset = token.offset + source.length;
        const nl = { type: "newline", offset, indent: token.indent, source: "\n" };
        delete token.items;
        Object.assign(token, { type, source, end: [nl] });
        break;
      }
      default: {
        const indent = "indent" in token ? token.indent : -1;
        const end = "end" in token && Array.isArray(token.end) ? token.end.filter((st) => st.type === "space" || st.type === "comment" || st.type === "newline") : [];
        for (const key of Object.keys(token))
          if (key !== "type" && key !== "offset")
            delete token[key];
        Object.assign(token, { type, indent, source, end });
      }
    }
  }
  cstScalar.createScalarToken = createScalarToken;
  cstScalar.resolveAsScalar = resolveAsScalar;
  cstScalar.setScalarValue = setScalarValue;
  return cstScalar;
}
var cstStringify = {};
var hasRequiredCstStringify;
function requireCstStringify() {
  if (hasRequiredCstStringify) return cstStringify;
  hasRequiredCstStringify = 1;
  const stringify2 = (cst2) => "type" in cst2 ? stringifyToken(cst2) : stringifyItem(cst2);
  function stringifyToken(token) {
    switch (token.type) {
      case "block-scalar": {
        let res = "";
        for (const tok of token.props)
          res += stringifyToken(tok);
        return res + token.source;
      }
      case "block-map":
      case "block-seq": {
        let res = "";
        for (const item of token.items)
          res += stringifyItem(item);
        return res;
      }
      case "flow-collection": {
        let res = token.start.source;
        for (const item of token.items)
          res += stringifyItem(item);
        for (const st of token.end)
          res += st.source;
        return res;
      }
      case "document": {
        let res = stringifyItem(token);
        if (token.end)
          for (const st of token.end)
            res += st.source;
        return res;
      }
      default: {
        let res = token.source;
        if ("end" in token && token.end)
          for (const st of token.end)
            res += st.source;
        return res;
      }
    }
  }
  function stringifyItem({ start, key, sep, value }) {
    let res = "";
    for (const st of start)
      res += st.source;
    if (key)
      res += stringifyToken(key);
    if (sep)
      for (const st of sep)
        res += st.source;
    if (value)
      res += stringifyToken(value);
    return res;
  }
  cstStringify.stringify = stringify2;
  return cstStringify;
}
var cstVisit = {};
var hasRequiredCstVisit;
function requireCstVisit() {
  if (hasRequiredCstVisit) return cstVisit;
  hasRequiredCstVisit = 1;
  const BREAK = /* @__PURE__ */ Symbol("break visit");
  const SKIP = /* @__PURE__ */ Symbol("skip children");
  const REMOVE = /* @__PURE__ */ Symbol("remove item");
  function visit2(cst2, visitor) {
    if ("type" in cst2 && cst2.type === "document")
      cst2 = { start: cst2.start, value: cst2.value };
    _visit(Object.freeze([]), cst2, visitor);
  }
  visit2.BREAK = BREAK;
  visit2.SKIP = SKIP;
  visit2.REMOVE = REMOVE;
  visit2.itemAtPath = (cst2, path) => {
    let item = cst2;
    for (const [field, index] of path) {
      const tok = item?.[field];
      if (tok && "items" in tok) {
        item = tok.items[index];
      } else
        return void 0;
    }
    return item;
  };
  visit2.parentCollection = (cst2, path) => {
    const parent = visit2.itemAtPath(cst2, path.slice(0, -1));
    const field = path[path.length - 1][0];
    const coll = parent?.[field];
    if (coll && "items" in coll)
      return coll;
    throw new Error("Parent collection not found");
  };
  function _visit(path, item, visitor) {
    let ctrl = visitor(item, path);
    if (typeof ctrl === "symbol")
      return ctrl;
    for (const field of ["key", "value"]) {
      const token = item[field];
      if (token && "items" in token) {
        for (let i = 0; i < token.items.length; ++i) {
          const ci = _visit(Object.freeze(path.concat([[field, i]])), token.items[i], visitor);
          if (typeof ci === "number")
            i = ci - 1;
          else if (ci === BREAK)
            return BREAK;
          else if (ci === REMOVE) {
            token.items.splice(i, 1);
            i -= 1;
          }
        }
        if (typeof ctrl === "function" && field === "key")
          ctrl = ctrl(item, path);
      }
    }
    return typeof ctrl === "function" ? ctrl(item, path) : ctrl;
  }
  cstVisit.visit = visit2;
  return cstVisit;
}
var hasRequiredCst;
function requireCst() {
  if (hasRequiredCst) return cst;
  hasRequiredCst = 1;
  var cstScalar2 = requireCstScalar();
  var cstStringify2 = requireCstStringify();
  var cstVisit2 = requireCstVisit();
  const BOM = "\uFEFF";
  const DOCUMENT = "";
  const FLOW_END = "";
  const SCALAR = "";
  const isCollection = (token) => !!token && "items" in token;
  const isScalar = (token) => !!token && (token.type === "scalar" || token.type === "single-quoted-scalar" || token.type === "double-quoted-scalar" || token.type === "block-scalar");
  function prettyToken(token) {
    switch (token) {
      case BOM:
        return "<BOM>";
      case DOCUMENT:
        return "<DOC>";
      case FLOW_END:
        return "<FLOW_END>";
      case SCALAR:
        return "<SCALAR>";
      default:
        return JSON.stringify(token);
    }
  }
  function tokenType(source) {
    switch (source) {
      case BOM:
        return "byte-order-mark";
      case DOCUMENT:
        return "doc-mode";
      case FLOW_END:
        return "flow-error-end";
      case SCALAR:
        return "scalar";
      case "---":
        return "doc-start";
      case "...":
        return "doc-end";
      case "":
      case "\n":
      case "\r\n":
        return "newline";
      case "-":
        return "seq-item-ind";
      case "?":
        return "explicit-key-ind";
      case ":":
        return "map-value-ind";
      case "{":
        return "flow-map-start";
      case "}":
        return "flow-map-end";
      case "[":
        return "flow-seq-start";
      case "]":
        return "flow-seq-end";
      case ",":
        return "comma";
    }
    switch (source[0]) {
      case " ":
      case "	":
        return "space";
      case "#":
        return "comment";
      case "%":
        return "directive-line";
      case "*":
        return "alias";
      case "&":
        return "anchor";
      case "!":
        return "tag";
      case "'":
        return "single-quoted-scalar";
      case '"':
        return "double-quoted-scalar";
      case "|":
      case ">":
        return "block-scalar-header";
    }
    return null;
  }
  cst.createScalarToken = cstScalar2.createScalarToken;
  cst.resolveAsScalar = cstScalar2.resolveAsScalar;
  cst.setScalarValue = cstScalar2.setScalarValue;
  cst.stringify = cstStringify2.stringify;
  cst.visit = cstVisit2.visit;
  cst.BOM = BOM;
  cst.DOCUMENT = DOCUMENT;
  cst.FLOW_END = FLOW_END;
  cst.SCALAR = SCALAR;
  cst.isCollection = isCollection;
  cst.isScalar = isScalar;
  cst.prettyToken = prettyToken;
  cst.tokenType = tokenType;
  return cst;
}
var lexer = {};
var hasRequiredLexer;
function requireLexer() {
  if (hasRequiredLexer) return lexer;
  hasRequiredLexer = 1;
  var cst2 = requireCst();
  function isEmpty(ch) {
    switch (ch) {
      case void 0:
      case " ":
      case "\n":
      case "\r":
      case "	":
        return true;
      default:
        return false;
    }
  }
  const hexDigits = new Set("0123456789ABCDEFabcdef");
  const tagChars = new Set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-#;/?:@&=+$_.!~*'()");
  const flowIndicatorChars = new Set(",[]{}");
  const invalidAnchorChars = new Set(" ,[]{}\n\r	");
  const isNotAnchorChar = (ch) => !ch || invalidAnchorChars.has(ch);
  class Lexer {
    constructor() {
      this.atEnd = false;
      this.blockScalarIndent = -1;
      this.blockScalarKeep = false;
      this.buffer = "";
      this.flowKey = false;
      this.flowLevel = 0;
      this.indentNext = 0;
      this.indentValue = 0;
      this.lineEndPos = null;
      this.next = null;
      this.pos = 0;
    }
    /**
     * Generate YAML tokens from the `source` string. If `incomplete`,
     * a part of the last line may be left as a buffer for the next call.
     *
     * @returns A generator of lexical tokens
     */
    *lex(source, incomplete = false) {
      if (source) {
        if (typeof source !== "string")
          throw TypeError("source is not a string");
        this.buffer = this.buffer ? this.buffer + source : source;
        this.lineEndPos = null;
      }
      this.atEnd = !incomplete;
      let next = this.next ?? "stream";
      while (next && (incomplete || this.hasChars(1)))
        next = yield* this.parseNext(next);
    }
    atLineEnd() {
      let i = this.pos;
      let ch = this.buffer[i];
      while (ch === " " || ch === "	")
        ch = this.buffer[++i];
      if (!ch || ch === "#" || ch === "\n")
        return true;
      if (ch === "\r")
        return this.buffer[i + 1] === "\n";
      return false;
    }
    charAt(n) {
      return this.buffer[this.pos + n];
    }
    continueScalar(offset) {
      let ch = this.buffer[offset];
      if (this.indentNext > 0) {
        let indent = 0;
        while (ch === " ")
          ch = this.buffer[++indent + offset];
        if (ch === "\r") {
          const next = this.buffer[indent + offset + 1];
          if (next === "\n" || !next && !this.atEnd)
            return offset + indent + 1;
        }
        return ch === "\n" || indent >= this.indentNext || !ch && !this.atEnd ? offset + indent : -1;
      }
      if (ch === "-" || ch === ".") {
        const dt = this.buffer.substr(offset, 3);
        if ((dt === "---" || dt === "...") && isEmpty(this.buffer[offset + 3]))
          return -1;
      }
      return offset;
    }
    getLine() {
      let end = this.lineEndPos;
      if (typeof end !== "number" || end !== -1 && end < this.pos) {
        end = this.buffer.indexOf("\n", this.pos);
        this.lineEndPos = end;
      }
      if (end === -1)
        return this.atEnd ? this.buffer.substring(this.pos) : null;
      if (this.buffer[end - 1] === "\r")
        end -= 1;
      return this.buffer.substring(this.pos, end);
    }
    hasChars(n) {
      return this.pos + n <= this.buffer.length;
    }
    setNext(state2) {
      this.buffer = this.buffer.substring(this.pos);
      this.pos = 0;
      this.lineEndPos = null;
      this.next = state2;
      return null;
    }
    peek(n) {
      return this.buffer.substr(this.pos, n);
    }
    *parseNext(next) {
      switch (next) {
        case "stream":
          return yield* this.parseStream();
        case "line-start":
          return yield* this.parseLineStart();
        case "block-start":
          return yield* this.parseBlockStart();
        case "doc":
          return yield* this.parseDocument();
        case "flow":
          return yield* this.parseFlowCollection();
        case "quoted-scalar":
          return yield* this.parseQuotedScalar();
        case "block-scalar":
          return yield* this.parseBlockScalar();
        case "plain-scalar":
          return yield* this.parsePlainScalar();
      }
    }
    *parseStream() {
      let line = this.getLine();
      if (line === null)
        return this.setNext("stream");
      if (line[0] === cst2.BOM) {
        yield* this.pushCount(1);
        line = line.substring(1);
      }
      if (line[0] === "%") {
        let dirEnd = line.length;
        let cs = line.indexOf("#");
        while (cs !== -1) {
          const ch = line[cs - 1];
          if (ch === " " || ch === "	") {
            dirEnd = cs - 1;
            break;
          } else {
            cs = line.indexOf("#", cs + 1);
          }
        }
        while (true) {
          const ch = line[dirEnd - 1];
          if (ch === " " || ch === "	")
            dirEnd -= 1;
          else
            break;
        }
        const n = (yield* this.pushCount(dirEnd)) + (yield* this.pushSpaces(true));
        yield* this.pushCount(line.length - n);
        this.pushNewline();
        return "stream";
      }
      if (this.atLineEnd()) {
        const sp = yield* this.pushSpaces(true);
        yield* this.pushCount(line.length - sp);
        yield* this.pushNewline();
        return "stream";
      }
      yield cst2.DOCUMENT;
      return yield* this.parseLineStart();
    }
    *parseLineStart() {
      const ch = this.charAt(0);
      if (!ch && !this.atEnd)
        return this.setNext("line-start");
      if (ch === "-" || ch === ".") {
        if (!this.atEnd && !this.hasChars(4))
          return this.setNext("line-start");
        const s = this.peek(3);
        if ((s === "---" || s === "...") && isEmpty(this.charAt(3))) {
          yield* this.pushCount(3);
          this.indentValue = 0;
          this.indentNext = 0;
          return s === "---" ? "doc" : "stream";
        }
      }
      this.indentValue = yield* this.pushSpaces(false);
      if (this.indentNext > this.indentValue && !isEmpty(this.charAt(1)))
        this.indentNext = this.indentValue;
      return yield* this.parseBlockStart();
    }
    *parseBlockStart() {
      const [ch0, ch1] = this.peek(2);
      if (!ch1 && !this.atEnd)
        return this.setNext("block-start");
      if ((ch0 === "-" || ch0 === "?" || ch0 === ":") && isEmpty(ch1)) {
        const n = (yield* this.pushCount(1)) + (yield* this.pushSpaces(true));
        this.indentNext = this.indentValue + 1;
        this.indentValue += n;
        return "block-start";
      }
      return "doc";
    }
    *parseDocument() {
      yield* this.pushSpaces(true);
      const line = this.getLine();
      if (line === null)
        return this.setNext("doc");
      let n = yield* this.pushIndicators();
      switch (line[n]) {
        case "#":
          yield* this.pushCount(line.length - n);
        // fallthrough
        case void 0:
          yield* this.pushNewline();
          return yield* this.parseLineStart();
        case "{":
        case "[":
          yield* this.pushCount(1);
          this.flowKey = false;
          this.flowLevel = 1;
          return "flow";
        case "}":
        case "]":
          yield* this.pushCount(1);
          return "doc";
        case "*":
          yield* this.pushUntil(isNotAnchorChar);
          return "doc";
        case '"':
        case "'":
          return yield* this.parseQuotedScalar();
        case "|":
        case ">":
          n += yield* this.parseBlockScalarHeader();
          n += yield* this.pushSpaces(true);
          yield* this.pushCount(line.length - n);
          yield* this.pushNewline();
          return yield* this.parseBlockScalar();
        default:
          return yield* this.parsePlainScalar();
      }
    }
    *parseFlowCollection() {
      let nl, sp;
      let indent = -1;
      do {
        nl = yield* this.pushNewline();
        if (nl > 0) {
          sp = yield* this.pushSpaces(false);
          this.indentValue = indent = sp;
        } else {
          sp = 0;
        }
        sp += yield* this.pushSpaces(true);
      } while (nl + sp > 0);
      const line = this.getLine();
      if (line === null)
        return this.setNext("flow");
      if (indent !== -1 && indent < this.indentNext && line[0] !== "#" || indent === 0 && (line.startsWith("---") || line.startsWith("...")) && isEmpty(line[3])) {
        const atFlowEndMarker = indent === this.indentNext - 1 && this.flowLevel === 1 && (line[0] === "]" || line[0] === "}");
        if (!atFlowEndMarker) {
          this.flowLevel = 0;
          yield cst2.FLOW_END;
          return yield* this.parseLineStart();
        }
      }
      let n = 0;
      while (line[n] === ",") {
        n += yield* this.pushCount(1);
        n += yield* this.pushSpaces(true);
        this.flowKey = false;
      }
      n += yield* this.pushIndicators();
      switch (line[n]) {
        case void 0:
          return "flow";
        case "#":
          yield* this.pushCount(line.length - n);
          return "flow";
        case "{":
        case "[":
          yield* this.pushCount(1);
          this.flowKey = false;
          this.flowLevel += 1;
          return "flow";
        case "}":
        case "]":
          yield* this.pushCount(1);
          this.flowKey = true;
          this.flowLevel -= 1;
          return this.flowLevel ? "flow" : "doc";
        case "*":
          yield* this.pushUntil(isNotAnchorChar);
          return "flow";
        case '"':
        case "'":
          this.flowKey = true;
          return yield* this.parseQuotedScalar();
        case ":": {
          const next = this.charAt(1);
          if (this.flowKey || isEmpty(next) || next === ",") {
            this.flowKey = false;
            yield* this.pushCount(1);
            yield* this.pushSpaces(true);
            return "flow";
          }
        }
        // fallthrough
        default:
          this.flowKey = false;
          return yield* this.parsePlainScalar();
      }
    }
    *parseQuotedScalar() {
      const quote = this.charAt(0);
      let end = this.buffer.indexOf(quote, this.pos + 1);
      if (quote === "'") {
        while (end !== -1 && this.buffer[end + 1] === "'")
          end = this.buffer.indexOf("'", end + 2);
      } else {
        while (end !== -1) {
          let n = 0;
          while (this.buffer[end - 1 - n] === "\\")
            n += 1;
          if (n % 2 === 0)
            break;
          end = this.buffer.indexOf('"', end + 1);
        }
      }
      const qb = this.buffer.substring(0, end);
      let nl = qb.indexOf("\n", this.pos);
      if (nl !== -1) {
        while (nl !== -1) {
          const cs = this.continueScalar(nl + 1);
          if (cs === -1)
            break;
          nl = qb.indexOf("\n", cs);
        }
        if (nl !== -1) {
          end = nl - (qb[nl - 1] === "\r" ? 2 : 1);
        }
      }
      if (end === -1) {
        if (!this.atEnd)
          return this.setNext("quoted-scalar");
        end = this.buffer.length;
      }
      yield* this.pushToIndex(end + 1, false);
      return this.flowLevel ? "flow" : "doc";
    }
    *parseBlockScalarHeader() {
      this.blockScalarIndent = -1;
      this.blockScalarKeep = false;
      let i = this.pos;
      while (true) {
        const ch = this.buffer[++i];
        if (ch === "+")
          this.blockScalarKeep = true;
        else if (ch > "0" && ch <= "9")
          this.blockScalarIndent = Number(ch) - 1;
        else if (ch !== "-")
          break;
      }
      return yield* this.pushUntil((ch) => isEmpty(ch) || ch === "#");
    }
    *parseBlockScalar() {
      let nl = this.pos - 1;
      let indent = 0;
      let ch;
      loop: for (let i2 = this.pos; ch = this.buffer[i2]; ++i2) {
        switch (ch) {
          case " ":
            indent += 1;
            break;
          case "\n":
            nl = i2;
            indent = 0;
            break;
          case "\r": {
            const next = this.buffer[i2 + 1];
            if (!next && !this.atEnd)
              return this.setNext("block-scalar");
            if (next === "\n")
              break;
          }
          // fallthrough
          default:
            break loop;
        }
      }
      if (!ch && !this.atEnd)
        return this.setNext("block-scalar");
      if (indent >= this.indentNext) {
        if (this.blockScalarIndent === -1)
          this.indentNext = indent;
        else {
          this.indentNext = this.blockScalarIndent + (this.indentNext === 0 ? 1 : this.indentNext);
        }
        do {
          const cs = this.continueScalar(nl + 1);
          if (cs === -1)
            break;
          nl = this.buffer.indexOf("\n", cs);
        } while (nl !== -1);
        if (nl === -1) {
          if (!this.atEnd)
            return this.setNext("block-scalar");
          nl = this.buffer.length;
        }
      }
      let i = nl + 1;
      ch = this.buffer[i];
      while (ch === " ")
        ch = this.buffer[++i];
      if (ch === "	") {
        while (ch === "	" || ch === " " || ch === "\r" || ch === "\n")
          ch = this.buffer[++i];
        nl = i - 1;
      } else if (!this.blockScalarKeep) {
        do {
          let i2 = nl - 1;
          let ch2 = this.buffer[i2];
          if (ch2 === "\r")
            ch2 = this.buffer[--i2];
          const lastChar = i2;
          while (ch2 === " ")
            ch2 = this.buffer[--i2];
          if (ch2 === "\n" && i2 >= this.pos && i2 + 1 + indent > lastChar)
            nl = i2;
          else
            break;
        } while (true);
      }
      yield cst2.SCALAR;
      yield* this.pushToIndex(nl + 1, true);
      return yield* this.parseLineStart();
    }
    *parsePlainScalar() {
      const inFlow = this.flowLevel > 0;
      let end = this.pos - 1;
      let i = this.pos - 1;
      let ch;
      while (ch = this.buffer[++i]) {
        if (ch === ":") {
          const next = this.buffer[i + 1];
          if (isEmpty(next) || inFlow && flowIndicatorChars.has(next))
            break;
          end = i;
        } else if (isEmpty(ch)) {
          let next = this.buffer[i + 1];
          if (ch === "\r") {
            if (next === "\n") {
              i += 1;
              ch = "\n";
              next = this.buffer[i + 1];
            } else
              end = i;
          }
          if (next === "#" || inFlow && flowIndicatorChars.has(next))
            break;
          if (ch === "\n") {
            const cs = this.continueScalar(i + 1);
            if (cs === -1)
              break;
            i = Math.max(i, cs - 2);
          }
        } else {
          if (inFlow && flowIndicatorChars.has(ch))
            break;
          end = i;
        }
      }
      if (!ch && !this.atEnd)
        return this.setNext("plain-scalar");
      yield cst2.SCALAR;
      yield* this.pushToIndex(end + 1, true);
      return inFlow ? "flow" : "doc";
    }
    *pushCount(n) {
      if (n > 0) {
        yield this.buffer.substr(this.pos, n);
        this.pos += n;
        return n;
      }
      return 0;
    }
    *pushToIndex(i, allowEmpty) {
      const s = this.buffer.slice(this.pos, i);
      if (s) {
        yield s;
        this.pos += s.length;
        return s.length;
      } else if (allowEmpty)
        yield "";
      return 0;
    }
    *pushIndicators() {
      let n = 0;
      loop: while (true) {
        switch (this.charAt(0)) {
          case "!":
            n += yield* this.pushTag();
            n += yield* this.pushSpaces(true);
            continue loop;
          case "&":
            n += yield* this.pushUntil(isNotAnchorChar);
            n += yield* this.pushSpaces(true);
            continue loop;
          case "-":
          // this is an error
          case "?":
          // this is an error outside flow collections
          case ":": {
            const inFlow = this.flowLevel > 0;
            const ch1 = this.charAt(1);
            if (isEmpty(ch1) || inFlow && flowIndicatorChars.has(ch1)) {
              if (!inFlow)
                this.indentNext = this.indentValue + 1;
              else if (this.flowKey)
                this.flowKey = false;
              n += yield* this.pushCount(1);
              n += yield* this.pushSpaces(true);
              continue loop;
            }
          }
        }
        break loop;
      }
      return n;
    }
    *pushTag() {
      if (this.charAt(1) === "<") {
        let i = this.pos + 2;
        let ch = this.buffer[i];
        while (!isEmpty(ch) && ch !== ">")
          ch = this.buffer[++i];
        return yield* this.pushToIndex(ch === ">" ? i + 1 : i, false);
      } else {
        let i = this.pos + 1;
        let ch = this.buffer[i];
        while (ch) {
          if (tagChars.has(ch))
            ch = this.buffer[++i];
          else if (ch === "%" && hexDigits.has(this.buffer[i + 1]) && hexDigits.has(this.buffer[i + 2])) {
            ch = this.buffer[i += 3];
          } else
            break;
        }
        return yield* this.pushToIndex(i, false);
      }
    }
    *pushNewline() {
      const ch = this.buffer[this.pos];
      if (ch === "\n")
        return yield* this.pushCount(1);
      else if (ch === "\r" && this.charAt(1) === "\n")
        return yield* this.pushCount(2);
      else
        return 0;
    }
    *pushSpaces(allowTabs) {
      let i = this.pos - 1;
      let ch;
      do {
        ch = this.buffer[++i];
      } while (ch === " " || allowTabs && ch === "	");
      const n = i - this.pos;
      if (n > 0) {
        yield this.buffer.substr(this.pos, n);
        this.pos = i;
      }
      return n;
    }
    *pushUntil(test) {
      let i = this.pos;
      let ch = this.buffer[i];
      while (!test(ch))
        ch = this.buffer[++i];
      return yield* this.pushToIndex(i, false);
    }
  }
  lexer.Lexer = Lexer;
  return lexer;
}
var lineCounter = {};
var hasRequiredLineCounter;
function requireLineCounter() {
  if (hasRequiredLineCounter) return lineCounter;
  hasRequiredLineCounter = 1;
  class LineCounter {
    constructor() {
      this.lineStarts = [];
      this.addNewLine = (offset) => this.lineStarts.push(offset);
      this.linePos = (offset) => {
        let low = 0;
        let high = this.lineStarts.length;
        while (low < high) {
          const mid = low + high >> 1;
          if (this.lineStarts[mid] < offset)
            low = mid + 1;
          else
            high = mid;
        }
        if (this.lineStarts[low] === offset)
          return { line: low + 1, col: 1 };
        if (low === 0)
          return { line: 0, col: offset };
        const start = this.lineStarts[low - 1];
        return { line: low, col: offset - start + 1 };
      };
    }
  }
  lineCounter.LineCounter = LineCounter;
  return lineCounter;
}
var parser = {};
var hasRequiredParser;
function requireParser() {
  if (hasRequiredParser) return parser;
  hasRequiredParser = 1;
  var node_process = require$$0;
  var cst2 = requireCst();
  var lexer2 = requireLexer();
  function includesToken(list2, type) {
    for (let i = 0; i < list2.length; ++i)
      if (list2[i].type === type)
        return true;
    return false;
  }
  function findNonEmptyIndex(list2) {
    for (let i = 0; i < list2.length; ++i) {
      switch (list2[i].type) {
        case "space":
        case "comment":
        case "newline":
          break;
        default:
          return i;
      }
    }
    return -1;
  }
  function isFlowToken(token) {
    switch (token?.type) {
      case "alias":
      case "scalar":
      case "single-quoted-scalar":
      case "double-quoted-scalar":
      case "flow-collection":
        return true;
      default:
        return false;
    }
  }
  function getPrevProps(parent) {
    switch (parent.type) {
      case "document":
        return parent.start;
      case "block-map": {
        const it = parent.items[parent.items.length - 1];
        return it.sep ?? it.start;
      }
      case "block-seq":
        return parent.items[parent.items.length - 1].start;
      /* istanbul ignore next should not happen */
      default:
        return [];
    }
  }
  function getFirstKeyStartProps(prev) {
    if (prev.length === 0)
      return [];
    let i = prev.length;
    loop: while (--i >= 0) {
      switch (prev[i].type) {
        case "doc-start":
        case "explicit-key-ind":
        case "map-value-ind":
        case "seq-item-ind":
        case "newline":
          break loop;
      }
    }
    while (prev[++i]?.type === "space") {
    }
    return prev.splice(i, prev.length);
  }
  function arrayPushArray(target, source) {
    if (source.length < 1e5)
      Array.prototype.push.apply(target, source);
    else
      for (let i = 0; i < source.length; ++i)
        target.push(source[i]);
  }
  function fixFlowSeqItems(fc) {
    if (fc.start.type === "flow-seq-start") {
      for (const it of fc.items) {
        if (it.sep && !it.value && !includesToken(it.start, "explicit-key-ind") && !includesToken(it.sep, "map-value-ind")) {
          if (it.key)
            it.value = it.key;
          delete it.key;
          if (isFlowToken(it.value)) {
            if (it.value.end)
              arrayPushArray(it.value.end, it.sep);
            else
              it.value.end = it.sep;
          } else
            arrayPushArray(it.start, it.sep);
          delete it.sep;
        }
      }
    }
  }
  class Parser {
    /**
     * @param onNewLine - If defined, called separately with the start position of
     *   each new line (in `parse()`, including the start of input).
     */
    constructor(onNewLine) {
      this.atNewLine = true;
      this.atScalar = false;
      this.indent = 0;
      this.offset = 0;
      this.onKeyLine = false;
      this.stack = [];
      this.source = "";
      this.type = "";
      this.lexer = new lexer2.Lexer();
      this.onNewLine = onNewLine;
    }
    /**
     * Parse `source` as a YAML stream.
     * If `incomplete`, a part of the last line may be left as a buffer for the next call.
     *
     * Errors are not thrown, but yielded as `{ type: 'error', message }` tokens.
     *
     * @returns A generator of tokens representing each directive, document, and other structure.
     */
    *parse(source, incomplete = false) {
      if (this.onNewLine && this.offset === 0)
        this.onNewLine(0);
      for (const lexeme of this.lexer.lex(source, incomplete))
        yield* this.next(lexeme);
      if (!incomplete)
        yield* this.end();
    }
    /**
     * Advance the parser by the `source` of one lexical token.
     */
    *next(source) {
      this.source = source;
      if (node_process.env.LOG_TOKENS)
        console.log("|", cst2.prettyToken(source));
      if (this.atScalar) {
        this.atScalar = false;
        yield* this.step();
        this.offset += source.length;
        return;
      }
      const type = cst2.tokenType(source);
      if (!type) {
        const message = `Not a YAML token: ${source}`;
        yield* this.pop({ type: "error", offset: this.offset, message, source });
        this.offset += source.length;
      } else if (type === "scalar") {
        this.atNewLine = false;
        this.atScalar = true;
        this.type = "scalar";
      } else {
        this.type = type;
        yield* this.step();
        switch (type) {
          case "newline":
            this.atNewLine = true;
            this.indent = 0;
            if (this.onNewLine)
              this.onNewLine(this.offset + source.length);
            break;
          case "space":
            if (this.atNewLine && source[0] === " ")
              this.indent += source.length;
            break;
          case "explicit-key-ind":
          case "map-value-ind":
          case "seq-item-ind":
            if (this.atNewLine)
              this.indent += source.length;
            break;
          case "doc-mode":
          case "flow-error-end":
            return;
          default:
            this.atNewLine = false;
        }
        this.offset += source.length;
      }
    }
    /** Call at end of input to push out any remaining constructions */
    *end() {
      while (this.stack.length > 0)
        yield* this.pop();
    }
    get sourceToken() {
      const st = {
        type: this.type,
        offset: this.offset,
        indent: this.indent,
        source: this.source
      };
      return st;
    }
    *step() {
      const top = this.peek(1);
      if (this.type === "doc-end" && top?.type !== "doc-end") {
        while (this.stack.length > 0)
          yield* this.pop();
        this.stack.push({
          type: "doc-end",
          offset: this.offset,
          source: this.source
        });
        return;
      }
      if (!top)
        return yield* this.stream();
      switch (top.type) {
        case "document":
          return yield* this.document(top);
        case "alias":
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
          return yield* this.scalar(top);
        case "block-scalar":
          return yield* this.blockScalar(top);
        case "block-map":
          return yield* this.blockMap(top);
        case "block-seq":
          return yield* this.blockSequence(top);
        case "flow-collection":
          return yield* this.flowCollection(top);
        case "doc-end":
          return yield* this.documentEnd(top);
      }
      yield* this.pop();
    }
    peek(n) {
      return this.stack[this.stack.length - n];
    }
    *pop(error) {
      const token = error ?? this.stack.pop();
      if (!token) {
        const message = "Tried to pop an empty stack";
        yield { type: "error", offset: this.offset, source: "", message };
      } else if (this.stack.length === 0) {
        yield token;
      } else {
        const top = this.peek(1);
        if (token.type === "block-scalar") {
          token.indent = "indent" in top ? top.indent : 0;
        } else if (token.type === "flow-collection" && top.type === "document") {
          token.indent = 0;
        }
        if (token.type === "flow-collection")
          fixFlowSeqItems(token);
        switch (top.type) {
          case "document":
            top.value = token;
            break;
          case "block-scalar":
            top.props.push(token);
            break;
          case "block-map": {
            const it = top.items[top.items.length - 1];
            if (it.value) {
              top.items.push({ start: [], key: token, sep: [] });
              this.onKeyLine = true;
              return;
            } else if (it.sep) {
              it.value = token;
            } else {
              Object.assign(it, { key: token, sep: [] });
              this.onKeyLine = !it.explicitKey;
              return;
            }
            break;
          }
          case "block-seq": {
            const it = top.items[top.items.length - 1];
            if (it.value)
              top.items.push({ start: [], value: token });
            else
              it.value = token;
            break;
          }
          case "flow-collection": {
            const it = top.items[top.items.length - 1];
            if (!it || it.value)
              top.items.push({ start: [], key: token, sep: [] });
            else if (it.sep)
              it.value = token;
            else
              Object.assign(it, { key: token, sep: [] });
            return;
          }
          /* istanbul ignore next should not happen */
          default:
            yield* this.pop();
            yield* this.pop(token);
        }
        if ((top.type === "document" || top.type === "block-map" || top.type === "block-seq") && (token.type === "block-map" || token.type === "block-seq")) {
          const last = token.items[token.items.length - 1];
          if (last && !last.sep && !last.value && last.start.length > 0 && findNonEmptyIndex(last.start) === -1 && (token.indent === 0 || last.start.every((st) => st.type !== "comment" || st.indent < token.indent))) {
            if (top.type === "document")
              top.end = last.start;
            else
              top.items.push({ start: last.start });
            token.items.splice(-1, 1);
          }
        }
      }
    }
    *stream() {
      switch (this.type) {
        case "directive-line":
          yield { type: "directive", offset: this.offset, source: this.source };
          return;
        case "byte-order-mark":
        case "space":
        case "comment":
        case "newline":
          yield this.sourceToken;
          return;
        case "doc-mode":
        case "doc-start": {
          const doc = {
            type: "document",
            offset: this.offset,
            start: []
          };
          if (this.type === "doc-start")
            doc.start.push(this.sourceToken);
          this.stack.push(doc);
          return;
        }
      }
      yield {
        type: "error",
        offset: this.offset,
        message: `Unexpected ${this.type} token in YAML stream`,
        source: this.source
      };
    }
    *document(doc) {
      if (doc.value)
        return yield* this.lineEnd(doc);
      switch (this.type) {
        case "doc-start": {
          if (findNonEmptyIndex(doc.start) !== -1) {
            yield* this.pop();
            yield* this.step();
          } else
            doc.start.push(this.sourceToken);
          return;
        }
        case "anchor":
        case "tag":
        case "space":
        case "comment":
        case "newline":
          doc.start.push(this.sourceToken);
          return;
      }
      const bv = this.startBlockValue(doc);
      if (bv)
        this.stack.push(bv);
      else {
        yield {
          type: "error",
          offset: this.offset,
          message: `Unexpected ${this.type} token in YAML document`,
          source: this.source
        };
      }
    }
    *scalar(scalar) {
      if (this.type === "map-value-ind") {
        const prev = getPrevProps(this.peek(2));
        const start = getFirstKeyStartProps(prev);
        let sep;
        if (scalar.end) {
          sep = scalar.end;
          sep.push(this.sourceToken);
          delete scalar.end;
        } else
          sep = [this.sourceToken];
        const map2 = {
          type: "block-map",
          offset: scalar.offset,
          indent: scalar.indent,
          items: [{ start, key: scalar, sep }]
        };
        this.onKeyLine = true;
        this.stack[this.stack.length - 1] = map2;
      } else
        yield* this.lineEnd(scalar);
    }
    *blockScalar(scalar) {
      switch (this.type) {
        case "space":
        case "comment":
        case "newline":
          scalar.props.push(this.sourceToken);
          return;
        case "scalar":
          scalar.source = this.source;
          this.atNewLine = true;
          this.indent = 0;
          if (this.onNewLine) {
            let nl = this.source.indexOf("\n") + 1;
            while (nl !== 0) {
              this.onNewLine(this.offset + nl);
              nl = this.source.indexOf("\n", nl) + 1;
            }
          }
          yield* this.pop();
          break;
        /* istanbul ignore next should not happen */
        default:
          yield* this.pop();
          yield* this.step();
      }
    }
    *blockMap(map2) {
      const it = map2.items[map2.items.length - 1];
      switch (this.type) {
        case "newline":
          this.onKeyLine = false;
          if (it.value) {
            const end = "end" in it.value ? it.value.end : void 0;
            const last = Array.isArray(end) ? end[end.length - 1] : void 0;
            if (last?.type === "comment")
              end?.push(this.sourceToken);
            else
              map2.items.push({ start: [this.sourceToken] });
          } else if (it.sep) {
            it.sep.push(this.sourceToken);
          } else {
            it.start.push(this.sourceToken);
          }
          return;
        case "space":
        case "comment":
          if (it.value) {
            map2.items.push({ start: [this.sourceToken] });
          } else if (it.sep) {
            it.sep.push(this.sourceToken);
          } else {
            if (this.atIndentedComment(it.start, map2.indent)) {
              const prev = map2.items[map2.items.length - 2];
              const end = prev?.value?.end;
              if (Array.isArray(end)) {
                arrayPushArray(end, it.start);
                end.push(this.sourceToken);
                map2.items.pop();
                return;
              }
            }
            it.start.push(this.sourceToken);
          }
          return;
      }
      if (this.indent >= map2.indent) {
        const atMapIndent = !this.onKeyLine && this.indent === map2.indent;
        const atNextItem = atMapIndent && (it.sep || it.explicitKey) && this.type !== "seq-item-ind";
        let start = [];
        if (atNextItem && it.sep && !it.value) {
          const nl = [];
          for (let i = 0; i < it.sep.length; ++i) {
            const st = it.sep[i];
            switch (st.type) {
              case "newline":
                nl.push(i);
                break;
              case "space":
                break;
              case "comment":
                if (st.indent > map2.indent)
                  nl.length = 0;
                break;
              default:
                nl.length = 0;
            }
          }
          if (nl.length >= 2)
            start = it.sep.splice(nl[1]);
        }
        switch (this.type) {
          case "anchor":
          case "tag":
            if (atNextItem || it.value) {
              start.push(this.sourceToken);
              map2.items.push({ start });
              this.onKeyLine = true;
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              it.start.push(this.sourceToken);
            }
            return;
          case "explicit-key-ind":
            if (!it.sep && !it.explicitKey) {
              it.start.push(this.sourceToken);
              it.explicitKey = true;
            } else if (atNextItem || it.value) {
              start.push(this.sourceToken);
              map2.items.push({ start, explicitKey: true });
            } else {
              this.stack.push({
                type: "block-map",
                offset: this.offset,
                indent: this.indent,
                items: [{ start: [this.sourceToken], explicitKey: true }]
              });
            }
            this.onKeyLine = true;
            return;
          case "map-value-ind":
            if (it.explicitKey) {
              if (!it.sep) {
                if (includesToken(it.start, "newline")) {
                  Object.assign(it, { key: null, sep: [this.sourceToken] });
                } else {
                  const start2 = getFirstKeyStartProps(it.start);
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: start2, key: null, sep: [this.sourceToken] }]
                  });
                }
              } else if (it.value) {
                map2.items.push({ start: [], key: null, sep: [this.sourceToken] });
              } else if (includesToken(it.sep, "map-value-ind")) {
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start, key: null, sep: [this.sourceToken] }]
                });
              } else if (isFlowToken(it.key) && !includesToken(it.sep, "newline")) {
                const start2 = getFirstKeyStartProps(it.start);
                const key = it.key;
                const sep = it.sep;
                sep.push(this.sourceToken);
                delete it.key;
                delete it.sep;
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start: start2, key, sep }]
                });
              } else if (start.length > 0) {
                it.sep = it.sep.concat(start, this.sourceToken);
              } else {
                it.sep.push(this.sourceToken);
              }
            } else {
              if (!it.sep) {
                Object.assign(it, { key: null, sep: [this.sourceToken] });
              } else if (it.value || atNextItem) {
                map2.items.push({ start, key: null, sep: [this.sourceToken] });
              } else if (includesToken(it.sep, "map-value-ind")) {
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start: [], key: null, sep: [this.sourceToken] }]
                });
              } else {
                it.sep.push(this.sourceToken);
              }
            }
            this.onKeyLine = true;
            return;
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar": {
            const fs = this.flowScalar(this.type);
            if (atNextItem || it.value) {
              map2.items.push({ start, key: fs, sep: [] });
              this.onKeyLine = true;
            } else if (it.sep) {
              this.stack.push(fs);
            } else {
              Object.assign(it, { key: fs, sep: [] });
              this.onKeyLine = true;
            }
            return;
          }
          default: {
            const bv = this.startBlockValue(map2);
            if (bv) {
              if (bv.type === "block-seq") {
                if (!it.explicitKey && it.sep && !includesToken(it.sep, "newline")) {
                  yield* this.pop({
                    type: "error",
                    offset: this.offset,
                    message: "Unexpected block-seq-ind on same line with key",
                    source: this.source
                  });
                  return;
                }
              } else if (atMapIndent) {
                map2.items.push({ start });
              }
              this.stack.push(bv);
              return;
            }
          }
        }
      }
      yield* this.pop();
      yield* this.step();
    }
    *blockSequence(seq2) {
      const it = seq2.items[seq2.items.length - 1];
      switch (this.type) {
        case "newline":
          if (it.value) {
            const end = "end" in it.value ? it.value.end : void 0;
            const last = Array.isArray(end) ? end[end.length - 1] : void 0;
            if (last?.type === "comment")
              end?.push(this.sourceToken);
            else
              seq2.items.push({ start: [this.sourceToken] });
          } else
            it.start.push(this.sourceToken);
          return;
        case "space":
        case "comment":
          if (it.value)
            seq2.items.push({ start: [this.sourceToken] });
          else {
            if (this.atIndentedComment(it.start, seq2.indent)) {
              const prev = seq2.items[seq2.items.length - 2];
              const end = prev?.value?.end;
              if (Array.isArray(end)) {
                arrayPushArray(end, it.start);
                end.push(this.sourceToken);
                seq2.items.pop();
                return;
              }
            }
            it.start.push(this.sourceToken);
          }
          return;
        case "anchor":
        case "tag":
          if (it.value || this.indent <= seq2.indent)
            break;
          it.start.push(this.sourceToken);
          return;
        case "seq-item-ind":
          if (this.indent !== seq2.indent)
            break;
          if (it.value || includesToken(it.start, "seq-item-ind"))
            seq2.items.push({ start: [this.sourceToken] });
          else
            it.start.push(this.sourceToken);
          return;
      }
      if (this.indent > seq2.indent) {
        const bv = this.startBlockValue(seq2);
        if (bv) {
          this.stack.push(bv);
          return;
        }
      }
      yield* this.pop();
      yield* this.step();
    }
    *flowCollection(fc) {
      const it = fc.items[fc.items.length - 1];
      if (this.type === "flow-error-end") {
        let top;
        do {
          yield* this.pop();
          top = this.peek(1);
        } while (top?.type === "flow-collection");
      } else if (fc.end.length === 0) {
        switch (this.type) {
          case "comma":
          case "explicit-key-ind":
            if (!it || it.sep)
              fc.items.push({ start: [this.sourceToken] });
            else
              it.start.push(this.sourceToken);
            return;
          case "map-value-ind":
            if (!it || it.value)
              fc.items.push({ start: [], key: null, sep: [this.sourceToken] });
            else if (it.sep)
              it.sep.push(this.sourceToken);
            else
              Object.assign(it, { key: null, sep: [this.sourceToken] });
            return;
          case "space":
          case "comment":
          case "newline":
          case "anchor":
          case "tag":
            if (!it || it.value)
              fc.items.push({ start: [this.sourceToken] });
            else if (it.sep)
              it.sep.push(this.sourceToken);
            else
              it.start.push(this.sourceToken);
            return;
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar": {
            const fs = this.flowScalar(this.type);
            if (!it || it.value)
              fc.items.push({ start: [], key: fs, sep: [] });
            else if (it.sep)
              this.stack.push(fs);
            else
              Object.assign(it, { key: fs, sep: [] });
            return;
          }
          case "flow-map-end":
          case "flow-seq-end":
            fc.end.push(this.sourceToken);
            return;
        }
        const bv = this.startBlockValue(fc);
        if (bv)
          this.stack.push(bv);
        else {
          yield* this.pop();
          yield* this.step();
        }
      } else {
        const parent = this.peek(2);
        if (parent.type === "block-map" && (this.type === "map-value-ind" && parent.indent === fc.indent || this.type === "newline" && !parent.items[parent.items.length - 1].sep)) {
          yield* this.pop();
          yield* this.step();
        } else if (this.type === "map-value-ind" && parent.type !== "flow-collection") {
          const prev = getPrevProps(parent);
          const start = getFirstKeyStartProps(prev);
          fixFlowSeqItems(fc);
          const sep = fc.end.splice(1, fc.end.length);
          sep.push(this.sourceToken);
          const map2 = {
            type: "block-map",
            offset: fc.offset,
            indent: fc.indent,
            items: [{ start, key: fc, sep }]
          };
          this.onKeyLine = true;
          this.stack[this.stack.length - 1] = map2;
        } else {
          yield* this.lineEnd(fc);
        }
      }
    }
    flowScalar(type) {
      if (this.onNewLine) {
        let nl = this.source.indexOf("\n") + 1;
        while (nl !== 0) {
          this.onNewLine(this.offset + nl);
          nl = this.source.indexOf("\n", nl) + 1;
        }
      }
      return {
        type,
        offset: this.offset,
        indent: this.indent,
        source: this.source
      };
    }
    startBlockValue(parent) {
      switch (this.type) {
        case "alias":
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
          return this.flowScalar(this.type);
        case "block-scalar-header":
          return {
            type: "block-scalar",
            offset: this.offset,
            indent: this.indent,
            props: [this.sourceToken],
            source: ""
          };
        case "flow-map-start":
        case "flow-seq-start":
          return {
            type: "flow-collection",
            offset: this.offset,
            indent: this.indent,
            start: this.sourceToken,
            items: [],
            end: []
          };
        case "seq-item-ind":
          return {
            type: "block-seq",
            offset: this.offset,
            indent: this.indent,
            items: [{ start: [this.sourceToken] }]
          };
        case "explicit-key-ind": {
          this.onKeyLine = true;
          const prev = getPrevProps(parent);
          const start = getFirstKeyStartProps(prev);
          start.push(this.sourceToken);
          return {
            type: "block-map",
            offset: this.offset,
            indent: this.indent,
            items: [{ start, explicitKey: true }]
          };
        }
        case "map-value-ind": {
          this.onKeyLine = true;
          const prev = getPrevProps(parent);
          const start = getFirstKeyStartProps(prev);
          return {
            type: "block-map",
            offset: this.offset,
            indent: this.indent,
            items: [{ start, key: null, sep: [this.sourceToken] }]
          };
        }
      }
      return null;
    }
    atIndentedComment(start, indent) {
      if (this.type !== "comment")
        return false;
      if (this.indent <= indent)
        return false;
      return start.every((st) => st.type === "newline" || st.type === "space");
    }
    *documentEnd(docEnd) {
      if (this.type !== "doc-mode") {
        if (docEnd.end)
          docEnd.end.push(this.sourceToken);
        else
          docEnd.end = [this.sourceToken];
        if (this.type === "newline")
          yield* this.pop();
      }
    }
    *lineEnd(token) {
      switch (this.type) {
        case "comma":
        case "doc-start":
        case "doc-end":
        case "flow-seq-end":
        case "flow-map-end":
        case "map-value-ind":
          yield* this.pop();
          yield* this.step();
          break;
        case "newline":
          this.onKeyLine = false;
        // fallthrough
        case "space":
        case "comment":
        default:
          if (token.end)
            token.end.push(this.sourceToken);
          else
            token.end = [this.sourceToken];
          if (this.type === "newline")
            yield* this.pop();
      }
    }
  }
  parser.Parser = Parser;
  return parser;
}
var publicApi = {};
var hasRequiredPublicApi;
function requirePublicApi() {
  if (hasRequiredPublicApi) return publicApi;
  hasRequiredPublicApi = 1;
  var composer2 = requireComposer();
  var Document2 = requireDocument();
  var errors2 = requireErrors();
  var log2 = requireLog();
  var identity2 = requireIdentity();
  var lineCounter2 = requireLineCounter();
  var parser2 = requireParser();
  function parseOptions(options) {
    const prettyErrors = options.prettyErrors !== false;
    const lineCounter$1 = options.lineCounter || prettyErrors && new lineCounter2.LineCounter() || null;
    return { lineCounter: lineCounter$1, prettyErrors };
  }
  function parseAllDocuments(source, options = {}) {
    const { lineCounter: lineCounter3, prettyErrors } = parseOptions(options);
    const parser$1 = new parser2.Parser(lineCounter3?.addNewLine);
    const composer$1 = new composer2.Composer(options);
    const docs = Array.from(composer$1.compose(parser$1.parse(source)));
    if (prettyErrors && lineCounter3)
      for (const doc of docs) {
        doc.errors.forEach(errors2.prettifyError(source, lineCounter3));
        doc.warnings.forEach(errors2.prettifyError(source, lineCounter3));
      }
    if (docs.length > 0)
      return docs;
    return Object.assign([], { empty: true }, composer$1.streamInfo());
  }
  function parseDocument(source, options = {}) {
    const { lineCounter: lineCounter3, prettyErrors } = parseOptions(options);
    const parser$1 = new parser2.Parser(lineCounter3?.addNewLine);
    const composer$1 = new composer2.Composer(options);
    let doc = null;
    for (const _doc of composer$1.compose(parser$1.parse(source), true, source.length)) {
      if (!doc)
        doc = _doc;
      else if (doc.options.logLevel !== "silent") {
        doc.errors.push(new errors2.YAMLParseError(_doc.range.slice(0, 2), "MULTIPLE_DOCS", "Source contains multiple documents; please use YAML.parseAllDocuments()"));
        break;
      }
    }
    if (prettyErrors && lineCounter3) {
      doc.errors.forEach(errors2.prettifyError(source, lineCounter3));
      doc.warnings.forEach(errors2.prettifyError(source, lineCounter3));
    }
    return doc;
  }
  function parse(src, reviver, options) {
    let _reviver = void 0;
    if (typeof reviver === "function") {
      _reviver = reviver;
    } else if (options === void 0 && reviver && typeof reviver === "object") {
      options = reviver;
    }
    const doc = parseDocument(src, options);
    if (!doc)
      return null;
    doc.warnings.forEach((warning) => log2.warn(doc.options.logLevel, warning));
    if (doc.errors.length > 0) {
      if (doc.options.logLevel !== "silent")
        throw doc.errors[0];
      else
        doc.errors = [];
    }
    return doc.toJS(Object.assign({ reviver: _reviver }, options));
  }
  function stringify2(value, replacer, options) {
    let _replacer = null;
    if (typeof replacer === "function" || Array.isArray(replacer)) {
      _replacer = replacer;
    } else if (options === void 0 && replacer) {
      options = replacer;
    }
    if (typeof options === "string")
      options = options.length;
    if (typeof options === "number") {
      const indent = Math.round(options);
      options = indent < 1 ? void 0 : indent > 8 ? { indent: 8 } : { indent };
    }
    if (value === void 0) {
      const { keepUndefined } = options ?? replacer ?? {};
      if (!keepUndefined)
        return void 0;
    }
    if (identity2.isDocument(value) && !_replacer)
      return value.toString(options);
    return new Document2.Document(value, _replacer, options).toString(options);
  }
  publicApi.parse = parse;
  publicApi.parseAllDocuments = parseAllDocuments;
  publicApi.parseDocument = parseDocument;
  publicApi.stringify = stringify2;
  return publicApi;
}
var hasRequiredDist;
function requireDist() {
  if (hasRequiredDist) return dist;
  hasRequiredDist = 1;
  var composer2 = requireComposer();
  var Document2 = requireDocument();
  var Schema2 = requireSchema();
  var errors2 = requireErrors();
  var Alias2 = requireAlias();
  var identity2 = requireIdentity();
  var Pair2 = requirePair();
  var Scalar2 = requireScalar();
  var YAMLMap2 = requireYAMLMap();
  var YAMLSeq2 = requireYAMLSeq();
  var cst2 = requireCst();
  var lexer2 = requireLexer();
  var lineCounter2 = requireLineCounter();
  var parser2 = requireParser();
  var publicApi2 = requirePublicApi();
  var visit2 = requireVisit();
  dist.Composer = composer2.Composer;
  dist.Document = Document2.Document;
  dist.Schema = Schema2.Schema;
  dist.YAMLError = errors2.YAMLError;
  dist.YAMLParseError = errors2.YAMLParseError;
  dist.YAMLWarning = errors2.YAMLWarning;
  dist.Alias = Alias2.Alias;
  dist.isAlias = identity2.isAlias;
  dist.isCollection = identity2.isCollection;
  dist.isDocument = identity2.isDocument;
  dist.isMap = identity2.isMap;
  dist.isNode = identity2.isNode;
  dist.isPair = identity2.isPair;
  dist.isScalar = identity2.isScalar;
  dist.isSeq = identity2.isSeq;
  dist.Pair = Pair2.Pair;
  dist.Scalar = Scalar2.Scalar;
  dist.YAMLMap = YAMLMap2.YAMLMap;
  dist.YAMLSeq = YAMLSeq2.YAMLSeq;
  dist.CST = cst2;
  dist.Lexer = lexer2.Lexer;
  dist.LineCounter = lineCounter2.LineCounter;
  dist.Parser = parser2.Parser;
  dist.parse = publicApi2.parse;
  dist.parseAllDocuments = publicApi2.parseAllDocuments;
  dist.parseDocument = publicApi2.parseDocument;
  dist.stringify = publicApi2.stringify;
  dist.visit = visit2.visit;
  dist.visitAsync = visit2.visitAsync;
  return dist;
}
var distExports = requireDist();
const RESERVED_PREFIXES = ["NOTE", "SRC", "MEM", "EDG"];
const VOCABULARY = [
  "composition",
  "aggregation",
  "assignment",
  "realization",
  "serving",
  "access",
  "flow",
  "triggering",
  "influence",
  "specialization",
  "association"
];
const SCHEMA_DIR = new URL("./schema/model/", require("node:url").pathToFileURL(__filename));
function knownKeys(schemaFile) {
  const schema2 = JSON.parse(node_fs.readFileSync(new URL(schemaFile, SCHEMA_DIR), "utf8"));
  return new Set(Object.keys(schema2.items.properties));
}
const KEYS = {
  "domains.yaml": knownKeys("domains.schema.json"),
  "types.yaml": knownKeys("types.schema.json"),
  "relations.yaml": knownKeys("relations.schema.json")
};
class Collector {
  findings = [];
  error(file, item, rule, message, line) {
    this.findings.push({ severity: "error", file, item, rule, message, ...line === void 0 ? {} : { line } });
  }
  warning(file, item, rule, message, line) {
    this.findings.push({ severity: "warning", file, item, rule, message, ...line === void 0 ? {} : { line } });
  }
}
function readModelFile(modelDir, file, out) {
  const path = node_path.join(modelDir, file);
  if (!node_fs.existsSync(path)) return { entries: [], ok: true };
  const lineCounter2 = new distExports.LineCounter();
  const doc = distExports.parseDocument(node_fs.readFileSync(path, "utf8"), { lineCounter: lineCounter2, prettyErrors: false });
  if (doc.errors.length > 0) {
    for (const err of doc.errors) {
      const line = lineCounter2.linePos(err.pos[0]).line;
      out.error(file, "", "file.yaml-syntax", `YAML syntax error: ${err.message.split("\n")[0]}`, line);
    }
    return { entries: [], ok: false };
  }
  const data = doc.toJS();
  if (data === null || data === void 0) return { entries: [], ok: true };
  if (!Array.isArray(data)) {
    out.error(file, "", "file.not-a-list", "The file must hold a list of entries.");
    return { entries: [], ok: false };
  }
  const items = doc.contents?.items ?? [];
  const entries = [];
  data.forEach((value, i) => {
    const start = items[i]?.range?.[0];
    const line = start === void 0 ? void 0 : lineCounter2.linePos(start).line;
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      out.error(file, `#${i + 1}`, "entry.not-an-object", `Entry ${i + 1} must be a mapping of keys to values.`, line);
      return;
    }
    entries.push({ value, ...line === void 0 ? {} : { line } });
  });
  return { entries, ok: true };
}
const str$9 = (v) => typeof v === "string" && v.trim() !== "" ? v.trim() : void 0;
const strList = (v) => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string") ? v : typeof v === "string" ? [v] : void 0;
function checkUnknownKeys(file, item, entry, out) {
  for (const key of Object.keys(entry.value)) {
    if (!KEYS[file].has(key)) out.warning(file, item, "entry.unknown-key", `Unknown key "${key}".`, entry.line);
  }
}
function normalizeRoot(root) {
  return root.replaceAll("\\", "/").replace(/^\.\/+/, "").replace(/\/+$/, "").replace(/\/{2,}/g, "/");
}
function loadDomains(read, out) {
  const domains = [];
  const seen = /* @__PURE__ */ new Set();
  read.entries.forEach((entry, i) => {
    const v = entry.value;
    const id = str$9(v.id);
    const item = id ?? `#${i + 1}`;
    checkUnknownKeys("domains.yaml", item, entry, out);
    if (!id) {
      out.error("domains.yaml", item, "domain.id-missing", "A domain needs an id.", entry.line);
      return;
    }
    if (seen.has(id)) {
      out.error("domains.yaml", id, "domain.id-duplicate", `Domain id "${id}" is declared more than once.`, entry.line);
      return;
    }
    seen.add(id);
    const root = str$9(v.root);
    if (!root) {
      out.error("domains.yaml", id, "domain.root-missing", `Domain "${id}" needs a folder root.`, entry.line);
      return;
    }
    const domain2 = { id, root: normalizeRoot(root) };
    for (const key of ["title", "description", "hierarchy_relation", "method", "overlay"]) {
      const s = str$9(v[key]);
      if (s) domain2[key] = s;
    }
    domains.push(domain2);
  });
  for (let a = 0; a < domains.length; a++) {
    for (let b = a + 1; b < domains.length; b++) {
      const da = domains[a];
      const db = domains[b];
      const ra = da.root;
      const rb = db.root;
      const overlap = ra === rb ? "equal" : rb.startsWith(`${ra}/`) || ra.startsWith(`${rb}/`) ? "nested" : void 0;
      if (overlap) {
        const [first, second] = [da.id, db.id].sort();
        out.error(
          "domains.yaml",
          first,
          "domain.root-overlap",
          `Domains "${first}" and "${second}" have ${overlap} roots ("${ra}", "${rb}"); roots never nest or overlap.`
        );
      }
    }
  }
  return domains;
}
function loadTypes(read, domainIds, domainsOk, out) {
  const types = [];
  const names = /* @__PURE__ */ new Set();
  const prefixes = /* @__PURE__ */ new Map();
  read.entries.forEach((entry, i) => {
    const v = entry.value;
    const name = str$9(v.name);
    const item = name ?? `#${i + 1}`;
    checkUnknownKeys("types.yaml", item, entry, out);
    if (!name) {
      out.error("types.yaml", item, "type.name-missing", "A type needs a name.", entry.line);
      return;
    }
    if (names.has(name)) {
      out.error("types.yaml", name, "type.name-duplicate", `Type "${name}" is declared more than once.`, entry.line);
      return;
    }
    names.add(name);
    const domain2 = str$9(v.domain);
    if (!domain2) {
      out.error("types.yaml", name, "type.domain-missing", `Type "${name}" declares no domain; every type declares exactly one.`, entry.line);
    } else if (domainsOk && !domainIds.has(domain2)) {
      out.error("types.yaml", name, "type.domain-unknown", `Type "${name}" declares domain "${domain2}", which domains.yaml does not list.`, entry.line);
    }
    const prefix = str$9(v.prefix);
    if (!prefix) {
      out.error("types.yaml", name, "type.prefix-missing", `Type "${name}" needs an ID prefix.`, entry.line);
    } else if (RESERVED_PREFIXES.includes(prefix.toUpperCase())) {
      out.error("types.yaml", name, "type.prefix-reserved", `Type "${name}" uses prefix "${prefix}", which is reserved by the engine.`, entry.line);
    } else if (prefixes.has(prefix)) {
      out.error("types.yaml", name, "type.prefix-duplicate", `Type "${name}" uses prefix "${prefix}", already used by type "${prefixes.get(prefix)}".`, entry.line);
    } else {
      prefixes.set(prefix, name);
    }
    let label = str$9(v.label);
    if (!label) {
      out.warning("types.yaml", name, "type.label-missing", `Type "${name}" declares no label; its name is used instead.`, entry.line);
      label = name;
    }
    const type = { name, prefix: prefix ?? "", domain: domain2 ?? "", label };
    for (const key of ["description", "template", "placement"]) {
      const s = str$9(v[key]);
      if (s) type[key] = s;
    }
    for (const key of ["label_by", "properties"]) {
      const o = v[key];
      if (typeof o === "object" && o !== null && !Array.isArray(o)) type[key] = o;
    }
    types.push(type);
  });
  return types;
}
function loadRelations(read, typeNames, typesOk, out) {
  const relations = [];
  const unmapped = [];
  const seen = /* @__PURE__ */ new Set();
  read.entries.forEach((entry, i) => {
    const v = entry.value;
    const type = str$9(v.type);
    const item = type ?? `#${i + 1}`;
    checkUnknownKeys("relations.yaml", item, entry, out);
    if (!type) {
      out.error("relations.yaml", item, "relation.type-missing", "A relation needs a type name.", entry.line);
      return;
    }
    if (seen.has(type)) {
      out.error("relations.yaml", type, "relation.type-duplicate", `Relation "${type}" is declared more than once.`, entry.line);
      return;
    }
    seen.add(type);
    const ends = { from: [], to: [] };
    for (const end of ["from", "to"]) {
      const list2 = strList(v[end]);
      if (!list2) {
        out.error("relations.yaml", type, `relation.${end}-missing`, `Relation "${type}" needs a "${end}" list of types.`, entry.line);
        continue;
      }
      ends[end] = list2;
      if (!typesOk) continue;
      for (const t of list2) {
        if (!typeNames.has(t)) {
          out.error("relations.yaml", type, "relation.type-unknown", `Relation "${type}" names type "${t}" in "${end}", which types.yaml does not list.`, entry.line);
        }
      }
    }
    const cardinality = v.cardinality;
    if (cardinality !== "one" && cardinality !== "many") {
      out.error("relations.yaml", type, "relation.cardinality", `Relation "${type}" has cardinality ${JSON.stringify(cardinality ?? null)}; it must be "one" or "many".`, entry.line);
    }
    const relation2 = { type, from: ends.from, to: ends.to, cardinality: cardinality === "one" ? "one" : "many" };
    const vocabulary2 = v.vocabulary;
    if (vocabulary2 === void 0 || vocabulary2 === null) {
      unmapped.push(type);
      out.warning("relations.yaml", type, "relation.unmapped", `Relation "${type}" has no vocabulary term and is listed as unmapped.`, entry.line);
    } else if (typeof vocabulary2 !== "string" || !VOCABULARY.includes(vocabulary2)) {
      out.error("relations.yaml", type, "relation.vocabulary-unknown", `Relation "${type}" uses vocabulary term ${JSON.stringify(vocabulary2)}, which is not a standard term.`, entry.line);
    } else {
      relation2.vocabulary = vocabulary2;
    }
    if (typeof v.inverse === "boolean") relation2.inverse = v.inverse;
    relations.push(relation2);
  });
  return { relations, unmapped };
}
function checkDomainReferences(workspaceDir, domains, types, relations, relationsOk, out) {
  const typeDomain = new Map(types.map((t) => [t.name, t.domain]));
  const relationByType = new Map(relations.map((r) => [r.type, r]));
  for (const d of domains) {
    if (d.hierarchy_relation && relationsOk) {
      const rel = relationByType.get(d.hierarchy_relation);
      if (!rel) {
        out.error("domains.yaml", d.id, "domain.hierarchy-unknown", `Domain "${d.id}" names hierarchy relation "${d.hierarchy_relation}", which relations.yaml does not list.`);
      } else {
        const outside = [.../* @__PURE__ */ new Set([...rel.from, ...rel.to])].filter((t) => typeDomain.get(t) !== d.id).sort();
        if (outside.length > 0) {
          out.error(
            "domains.yaml",
            d.id,
            "domain.hierarchy-outside",
            `Hierarchy relation "${rel.type}" of domain "${d.id}" allows types outside that domain: ${outside.join(", ")}.`
          );
        }
      }
    }
    if (d.overlay && !node_fs.existsSync(node_path.join(workspaceDir, d.overlay))) {
      out.warning("domains.yaml", d.id, "domain.overlay-missing", `Domain "${d.id}" names overlay "${d.overlay}", which does not exist.`);
    }
    if (d.method && !node_fs.existsSync(new URL(`./methods/domains/${d.method}.md`, require("node:url").pathToFileURL(__filename)))) {
      out.warning("domains.yaml", d.id, "domain.method-missing", `Domain "${d.id}" names method "${d.method}", which methods/domains/ does not have.`);
    }
  }
}
const FILE_ORDER = ["domains.yaml", "types.yaml", "relations.yaml", "expectations.yaml"];
function compareFindings(a, b) {
  return FILE_ORDER.indexOf(a.file) - FILE_ORDER.indexOf(b.file) || (a.item < b.item ? -1 : a.item > b.item ? 1 : 0) || (a.rule < b.rule ? -1 : a.rule > b.rule ? 1 : 0) || (a.line ?? 0) - (b.line ?? 0) || (a.message < b.message ? -1 : a.message > b.message ? 1 : 0);
}
function loadModel(workspaceDir) {
  const out = new Collector();
  const modelDir = node_path.join(workspaceDir, "model");
  const domainsFile = readModelFile(modelDir, "domains.yaml", out);
  const typesFile = readModelFile(modelDir, "types.yaml", out);
  const relationsFile = readModelFile(modelDir, "relations.yaml", out);
  readModelFile(modelDir, "expectations.yaml", out);
  const domains = loadDomains(domainsFile, out);
  const types = loadTypes(typesFile, new Set(domains.map((d) => d.id)), domainsFile.ok, out);
  const { relations, unmapped } = loadRelations(relationsFile, new Set(types.map((t) => t.name)), typesFile.ok, out);
  checkDomainReferences(workspaceDir, domains, types, relations, relationsFile.ok && typesFile.ok, out);
  const findings = out.findings.sort(compareFindings);
  return { valid: !findings.some((f) => f.severity === "error"), domains, types, relations, unmapped, findings };
}
const PARENT_LIMIT = 8;
const DEFAULT_CAID_PORT = 7421;
const SERVICE_COMMAND = "cai.serviceActions";
const PROBLEMS_COMMAND = "workbench.action.problems.focus";
const CONTROL_STOP_PATH = "/control/stop";
const STOP_GRACE_MS = 5e3;
const STOP_KILL_WAIT_MS = 2e3;
const LOCATE_CACHE_TTL_MS = 1e4;
const locateCache = /* @__PURE__ */ new Map();
function locateWorkspace(start) {
  if (!start) return void 0;
  const resolved = node_path.resolve(start);
  const now = Date.now();
  const hit = locateCache.get(resolved);
  if (hit && now < hit.expiresAt) return hit.value;
  let dir = resolved;
  let found;
  for (let i = 0; i <= PARENT_LIMIT; i++) {
    if (node_fs.existsSync(node_path.join(dir, "workspace.yaml"))) {
      found = dir;
      break;
    }
    const parent = node_path.resolve(dir, "..");
    if (parent === dir) break;
    dir = parent;
  }
  locateCache.set(resolved, { value: found, expiresAt: now + LOCATE_CACHE_TTL_MS });
  return found;
}
function samePath(left, right) {
  const a = node_path.resolve(left);
  const b = node_path.resolve(right);
  return process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
}
function isInside(root, file) {
  const base = node_path.resolve(root);
  const target = node_path.resolve(file);
  const rel = node_path.relative(base, target);
  if (rel === "") return true;
  if (rel.startsWith("..")) return false;
  return !node_path.isAbsolute(rel);
}
function selectWorkspaceRoot(folders, activeFile) {
  const roots = [];
  for (const folder2 of folders) {
    const root = locateWorkspace(folder2);
    if (!root) continue;
    if (roots.some((item) => samePath(item, root))) continue;
    roots.push(root);
  }
  if (roots.length === 0) return void 0;
  if (activeFile) {
    const match = roots.find((root) => isInside(root, activeFile));
    if (match) return match;
  }
  return roots[0];
}
function readCaidPort(workspace) {
  try {
    const doc = distExports.parse(node_fs.readFileSync(node_path.join(workspace, "workspace.yaml"), "utf8"));
    const ports = doc?.ports;
    if (typeof ports !== "object" || ports === null || Array.isArray(ports)) return DEFAULT_CAID_PORT;
    if (!Object.prototype.hasOwnProperty.call(ports, "caid")) return DEFAULT_CAID_PORT;
    const port = ports.caid;
    if (typeof port === "number" && Number.isInteger(port) && port >= 1 && port <= 65535) return port;
    return void 0;
  } catch {
    return void 0;
  }
}
function matchForeign(ourRoot, port, serves) {
  return serves.find((item) => item.port === port && !samePath(item.workspace, ourRoot));
}
function autoStartDecision(input) {
  if (!input.autoStart || !input.workspace || input.livePid || input.foreign) return "skip";
  return "spawn";
}
function autoStartEnabled(value) {
  return value !== false;
}
function serviceActionItems(foreign) {
  const items = ["start", "stop", "restart", "problems"];
  if (foreign) items.push("use");
  return items;
}
function serviceActionLabel(action) {
  switch (action) {
    case "start":
      return "Start";
    case "stop":
      return "Stop";
    case "restart":
      return "Restart";
    case "problems":
      return "Problems";
    case "use":
      return "Use this folder";
  }
}
async function handleServiceAction(action, hooks) {
  if (action === "problems") {
    await hooks.problems();
    return;
  }
  if ((action === "start" || action === "restart" || action === "use") && !hooks.trusted) {
    hooks.warn("Trust this window before caid starts.");
    return;
  }
  if (action === "start") {
    if (!hooks.workspace || hooks.livePid || hooks.foreignWorkspace) return;
    await hooks.start(hooks.workspace);
    return;
  }
  if (action === "stop") {
    if (!hooks.workspace || !hooks.livePid) return;
    await hooks.stop(hooks.workspace);
    return;
  }
  if (action === "restart") {
    if (!hooks.workspace || hooks.foreignWorkspace && !hooks.livePid) return;
    if (hooks.livePid) {
      const gone2 = await hooks.stop(hooks.workspace);
      if (!gone2) return;
    }
    await hooks.start(hooks.workspace);
    return;
  }
  if (!hooks.workspace || !hooks.foreignWorkspace) return;
  const gone = await hooks.stop(hooks.foreignWorkspace);
  if (!gone) return;
  await hooks.start(hooks.workspace);
}
function checkoutScript(extensionPath, kind2) {
  const script = node_path.resolve(extensionPath, "..", kind2, "main.ts");
  return node_fs.existsSync(script) ? script : void 0;
}
function hostRuntime(input) {
  if (!input.electron) return input.execPath;
  return input.nodeOnPath && input.nodeOnPath.length > 0 ? input.nodeOnPath : "node";
}
let cachedNodePath = null;
function nodeOnPath() {
  if (cachedNodePath !== null) return cachedNodePath;
  try {
    const finder = process.platform === "win32" ? "where.exe" : "which";
    const out = node_child_process.execFileSync(finder, ["node"], { encoding: "utf8", windowsHide: true });
    cachedNodePath = out.split(/\r?\n/).map((line) => line.trim()).find((line) => line.length > 0);
    return cachedNodePath;
  } catch {
    cachedNodePath = void 0;
    return void 0;
  }
}
function defaultRuntime() {
  const electron = process.versions.electron !== void 0;
  return hostRuntime({ electron, execPath: process.execPath, nodeOnPath: electron ? nodeOnPath() : void 0 });
}
function serveLaunch(extensionPath, workspace, command = defaultRuntime()) {
  const script = checkoutScript(extensionPath, "cli");
  if (script) return { command, args: [script, "serve", "--workspace", workspace] };
  return { command: "cai", args: ["serve", "--workspace", workspace] };
}
function mcpLaunch(extensionPath, workspace, command = defaultRuntime()) {
  const args = workspace ? ["--workspace", workspace] : [];
  const script = checkoutScript(extensionPath, "mcp");
  if (script) return { command, args: [script, ...args] };
  return { command: "cai-mcp", args };
}
function readSessionRecord$1(workspace) {
  const file = node_path.join(workspace, ".state", "caid.json");
  try {
    const raw = JSON.parse(node_fs.readFileSync(file, "utf8"));
    if (typeof raw.pid !== "number" || typeof raw.port !== "number" || typeof raw.token !== "string") return void 0;
    if (!Number.isInteger(raw.pid) || raw.pid <= 0) return void 0;
    if (raw.token.trim() === "" || /\s/.test(raw.token)) return void 0;
    if (!Number.isInteger(raw.port) || raw.port < 1 || raw.port > 65535) return void 0;
    return { pid: raw.pid, port: raw.port, token: raw.token, file };
  } catch {
    return void 0;
  }
}
async function stopManagedCaid(workspace, hooks = {}) {
  const record2 = (hooks.readRecord ?? readSessionRecord$1)(workspace);
  if (!record2) return "absent";
  const alive2 = hooks.alive ?? processAlive;
  const kill = hooks.kill ?? defaultKill;
  const exists = hooks.sessionExists ?? node_fs.existsSync;
  const remove = hooks.removeSession ?? ((file) => node_fs.rmSync(file, { force: true }));
  const graceMs = hooks.graceMs ?? STOP_GRACE_MS;
  const killWaitMs = hooks.killWaitMs ?? STOP_KILL_WAIT_MS;
  const dropIfDead = () => {
    if (alive2(record2.pid)) return false;
    if (exists(record2.file)) remove(record2.file);
    return true;
  };
  if (dropIfDead()) return "stopped";
  const clock = hooks.now ?? Date.now;
  const started = clock();
  await gracefulStop(record2, hooks.platform ?? process.platform, kill, hooks.requestStop ?? defaultRequestStop);
  const remain = Math.max(0, graceMs - (clock() - started));
  if (await waitUntilDead(record2.pid, remain, alive2, hooks)) {
    dropIfDead();
    return "stopped";
  }
  try {
    kill(record2.pid, "SIGKILL");
  } catch {
  }
  if (await waitUntilDead(record2.pid, killWaitMs, alive2, hooks)) {
    dropIfDead();
    return "killed";
  }
  return "alive";
}
async function gracefulStop(record2, platform, kill, requestStop) {
  if (platform === "win32") {
    try {
      await requestStop(record2);
    } catch {
    }
    return;
  }
  try {
    kill(record2.pid, "SIGTERM");
  } catch {
  }
}
async function waitUntilDead(pid, budgetMs, alive2, hooks) {
  if (!alive2(pid)) return true;
  if (budgetMs <= 0) return false;
  const now = hooks.now ?? Date.now;
  const sleep = hooks.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms)));
  const start = now();
  while (alive2(pid)) {
    if (now() - start >= budgetMs) return false;
    await sleep(20);
  }
  return true;
}
function processAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}
function defaultKill(pid, signal) {
  process.kill(pid, signal);
}
async function defaultRequestStop(record2) {
  await fetch(`http://127.0.0.1:${record2.port}${CONTROL_STOP_PATH}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${record2.token}`,
      "cai-api-version": "1"
    },
    signal: AbortSignal.timeout(STOP_GRACE_MS)
  });
}
const LIST_MS = 2500;
const CACHE_TTL_MS = 2e4;
let listing;
let cached;
function clearProcessCommandsCache() {
  cached = void 0;
  listing = void 0;
}
function workspaceFromServeCommand(command) {
  if (!hasServeWord(command)) return void 0;
  const flagged = readFlag(command);
  if (flagged) return flagged;
  return readPositional(command);
}
function listProcessCommands() {
  if (cached && Date.now() < cached.expiresAt) {
    return Promise.resolve(cached.commands);
  }
  if (listing) return listing;
  const run = readCommands().then((commands) => {
    cached = { commands, expiresAt: Date.now() + CACHE_TTL_MS };
    return commands;
  }).finally(() => {
    if (listing === run) listing = void 0;
  });
  listing = run;
  return run;
}
function hasServeWord(command) {
  return /(?:^|\s)serve(?:\s|$)/.test(command);
}
function readFlag(command) {
  const flagged = /(?:^|\s)--workspace(?:=|\s+)(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(command);
  return cleanPath(flagged?.[1] ?? flagged?.[2] ?? flagged?.[3]);
}
function readPositional(command) {
  const positional = /(?:^|\s)serve\s+(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(command);
  return cleanPath(positional?.[1] ?? positional?.[2] ?? positional?.[3]);
}
function cleanPath(value) {
  if (!value || value.startsWith("-")) return void 0;
  return value;
}
async function readCommands() {
  try {
    const output = process.platform === "win32" ? await execText("powershell.exe", [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Select-Object -ExpandProperty CommandLine`
    ]) : await execText("ps", ["-ax", "-o", "command="]);
    return output.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
  } catch {
    return [];
  }
}
function execText(file, args) {
  return new Promise((resolve, reject) => {
    node_child_process.execFile(
      file,
      args,
      { encoding: "utf8", windowsHide: true, timeout: LIST_MS, maxBuffer: 4e6 },
      (error, stdout) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(String(stdout));
      }
    );
  });
}
const PROBE_MS$1 = 2e3;
const POLL_MS = 5e3;
const FOREIGN_POLL_MS = 3e4;
const slots = /* @__PURE__ */ new WeakMap();
async function inspectOpenFolders(starts, activeFile, options = {}) {
  const root = selectWorkspaceRoot(starts, activeFile);
  if (root) return inspectKnown(root, options);
  if (options.scanServed === false) return emptyReport();
  const served = await findServedWorkspace();
  if (served) return inspectKnown(served, options);
  return emptyReport();
}
async function inspectKnown(root, options = {}) {
  try {
    return await inspectRoot(root, options);
  } catch {
    return {
      text: `CAI: ${statusName(node_path.basename(root))} · caid unreachable`,
      tooltip: "The status check failed.",
      caidState: "unreachable",
      diagnostics: [],
      workspace: root
    };
  }
}
async function foreignWorkspace(ourRoot, port) {
  const commands = await listProcessCommands();
  const serves = [];
  const seen = /* @__PURE__ */ new Set();
  for (const command of commands) {
    const start = workspaceFromServeCommand(command);
    if (!start) continue;
    const root = locateWorkspace(start);
    if (!root || seen.has(root.toLowerCase())) continue;
    seen.add(root.toLowerCase());
    const session = readSession$1(root);
    if (!session) continue;
    serves.push({ workspace: root, port: session.port, name: workspaceLabel(root) });
  }
  const match = matchForeign(ourRoot, port, serves);
  return match ? { path: match.workspace, name: match.name } : void 0;
}
function refreshHost(context) {
  slot(context).refresh?.();
}
function latestHostReport(context) {
  return slot(context).latest;
}
async function findServedWorkspace() {
  const commands = await listProcessCommands();
  const seen = /* @__PURE__ */ new Set();
  for (const command of commands) {
    const start = workspaceFromServeCommand(command);
    if (!start) continue;
    const root = locateWorkspace(start);
    if (!root || seen.has(root)) continue;
    seen.add(root);
    if (readSession$1(root)) return root;
  }
  return void 0;
}
function registerDiagnostics(context) {
  const current = slot(context);
  if (current.diagnostics) return;
  current.diagnostics = true;
  const collection = vscode__namespace.languages.createDiagnosticCollection("CAI");
  context.subscriptions.push(collection);
  bindHost(context, (report) => applyDiagnostics(collection, report));
}
function bindHost(context, listener) {
  const current = slot(context);
  current.listeners.add(listener);
  if (current.started) return;
  current.started = true;
  let ticket = 0;
  const refresh = (full = true) => {
    const mine = ++ticket;
    const now = Date.now();
    const allowForeignScan = full || now - current.lastForeignScanAt >= FOREIGN_POLL_MS;
    const starts = (vscode__namespace.workspace.workspaceFolders ?? []).map((folder2) => folder2.uri.fsPath);
    const options = {
      validateModel: full,
      scanServed: full,
      modelCache: current.modelCache,
      cachedForeign: current.lastForeign,
      allowForeignScan
    };
    void inspectOpenFolders(starts, activeEditorPath(), options).then(
      (report) => {
        if (mine !== ticket) return;
        current.latest = report;
        if (options.modelCache) current.modelCache = options.modelCache;
        if (allowForeignScan) {
          current.lastForeignScanAt = Date.now();
          current.lastForeign = options.cachedForeign;
        }
        for (const listen of [...current.listeners]) {
          try {
            listen(report);
          } catch {
          }
        }
      },
      () => {
      }
    );
  };
  context.subscriptions.push({ dispose: () => current.listeners.clear() });
  context.subscriptions.push(vscode__namespace.workspace.onDidChangeWorkspaceFolders(() => refresh(true)));
  context.subscriptions.push(
    vscode__namespace.workspace.onDidSaveTextDocument((document) => {
      if (watchedPath(document.uri.fsPath)) refresh(true);
    })
  );
  const timer = setInterval(() => refresh(false), POLL_MS);
  if (typeof timer === "object" && timer !== null && "unref" in timer) timer.unref();
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
  current.refresh = () => refresh(true);
  const initial = setTimeout(() => refresh(true), 0);
  if (typeof initial === "object" && initial !== null && "unref" in initial) initial.unref();
  context.subscriptions.push({ dispose: () => clearTimeout(initial) });
}
function slot(context) {
  let current = slots.get(context);
  if (!current) {
    current = { listeners: /* @__PURE__ */ new Set(), started: false, diagnostics: false, lastForeignScanAt: 0 };
    slots.set(context, current);
  }
  return current;
}
function watchedPath(fsPath) {
  const path = fsPath.replaceAll("\\", "/");
  return path.endsWith("/workspace.yaml") || /\/model\/[^/]+\.yaml$/.test(path);
}
function applyDiagnostics(collection, report) {
  collection.clear();
  const groups = /* @__PURE__ */ new Map();
  for (const entry of report.diagnostics) {
    const list2 = groups.get(entry.file) ?? [];
    list2.push(toVscode(entry));
    groups.set(entry.file, list2);
  }
  for (const [file, list2] of groups) collection.set(vscode__namespace.Uri.file(file), list2);
}
function toVscode(entry) {
  const line = Math.max(0, entry.line - 1);
  const range = new vscode__namespace.Range(new vscode__namespace.Position(line, 0), new vscode__namespace.Position(line, 1));
  const severity = entry.severity === "error" ? vscode__namespace.DiagnosticSeverity.Error : vscode__namespace.DiagnosticSeverity.Warning;
  const diagnostic = new vscode__namespace.Diagnostic(range, entry.message, severity);
  diagnostic.code = entry.rule;
  diagnostic.source = "CAI";
  return diagnostic;
}
function emptyReport() {
  return {
    text: "CAI: no workspace",
    tooltip: "Open a folder with a workspace.yaml file.",
    caidState: "no_workspace",
    diagnostics: []
  };
}
async function inspectRoot(root, options = {}) {
  const reuseModel = options.validateModel === false && options.modelCache?.root === root;
  const workspace = reuseModel ? options.modelCache.workspace : readWorkspaceFile(root, node_path.join(root, "workspace.yaml"));
  const findings = reuseModel ? options.modelCache.findings : loadModel(root).findings.map((finding) => toDiagnostic(root, finding));
  if (!reuseModel) {
    options.modelCache = { root, workspace, findings };
  }
  const reachable = await caidReachable(root);
  const port = workspace.port;
  let foreign;
  if (!reachable && port !== void 0) {
    if (options.allowForeignScan !== false) {
      foreign = await foreignWorkspace(root, port);
      options.cachedForeign = foreign;
    } else {
      foreign = options.cachedForeign;
    }
  } else {
    options.cachedForeign = void 0;
  }
  const caidState = reachable ? "running" : foreign ? "foreign" : "unreachable";
  const state2 = reachable ? "caid running" : foreign ? `caid serves ${foreign.name}` : "caid unreachable";
  const hostedText = workspace.hosted ? " · hosted provider" : "";
  const name = statusName(workspace.name ?? node_path.basename(root));
  return {
    text: `CAI: ${name} · ${state2}${hostedText}`,
    tooltip: tooltip(reachable, workspace.hosted, findings.some((item) => item.severity === "error"), foreign, port),
    caidState,
    diagnostics: [...workspace.problems, ...findings],
    workspace: root,
    foreignWorkspace: foreign?.path
  };
}
function tooltip(reachable, hosted, modelErrors, foreign, port) {
  const head = foreign ? `caid on port ${port} serves ${foreign.name}. Select Use this folder to stop that caid and start this workspace.` : reachable ? "caid is running." : "caid is unreachable.";
  const provider = hosted ? " This workspace uses a hosted provider." : "";
  const model = modelErrors ? " The model has errors." : "";
  return head + provider + model;
}
function workspaceLabel(root) {
  try {
    const doc = distExports.parse(node_fs.readFileSync(node_path.join(root, "workspace.yaml"), "utf8"));
    if (typeof doc?.name === "string" && doc.name.trim() !== "") return statusName(doc.name);
  } catch {
  }
  return statusName(node_path.basename(root));
}
function toDiagnostic(root, finding) {
  return {
    file: node_path.join(root, "model", finding.file),
    line: finding.line ?? 1,
    severity: finding.severity,
    message: `${finding.message} Rule: ${finding.rule}.`,
    rule: finding.rule
  };
}
function statusName(name) {
  const clean = name.replace(/[\r\n\t]/g, " ").replace(/\s+/g, " ").trim();
  if (clean === "") return "workspace";
  return clean.length > 60 ? `${clean.slice(0, 57)}...` : clean;
}
function readWorkspaceFile(root, file) {
  const lineCounter2 = new distExports.LineCounter();
  const parsed = distExports.parseDocument(node_fs.readFileSync(file, "utf8"), { lineCounter: lineCounter2, prettyErrors: false });
  if (parsed.errors.length > 0) {
    return {
      name: node_path.basename(root),
      hosted: false,
      port: void 0,
      problems: parsed.errors.slice(0, 20).map((err) => ({
        file,
        line: linePos(lineCounter2, err.pos[0]),
        severity: "error",
        message: "workspace.yaml cannot be parsed.",
        rule: "workspace.yaml-syntax"
      }))
    };
  }
  const doc = parsed.toJS();
  if (typeof doc !== "object" || doc === null || Array.isArray(doc)) {
    return {
      name: node_path.basename(root),
      hosted: false,
      port: void 0,
      problems: [
        {
          file,
          line: 1,
          severity: "error",
          message: "workspace.yaml must contain a mapping.",
          rule: "workspace.not-a-mapping"
        }
      ]
    };
  }
  const cfg = doc;
  const problems = [];
  const hostedEmbedding = providerProblem(cfg.embedding, "embedding.provider", file, problems);
  const hostedAgent = providerProblem(cfg.agent, "agent.provider", file, problems);
  const port = portProblem(cfg.ports, file, problems);
  const name = typeof cfg.name === "string" && cfg.name.trim() !== "" ? cfg.name : node_path.basename(root);
  return { name, hosted: hostedEmbedding || hostedAgent, port, problems };
}
function providerProblem(section, key, file, problems) {
  if (typeof section !== "object" || section === null || Array.isArray(section)) return false;
  const record2 = section;
  if (!Object.prototype.hasOwnProperty.call(record2, "provider")) return false;
  const value = record2.provider;
  if (value === "local" || value === "none") return false;
  const hosted = typeof value === "string";
  const message = hosted && key === "agent.provider" ? "agent.provider names a hosted model provider." : key === "embedding.provider" ? "embedding.provider must be local or none." : "agent.provider must be none or local.";
  problems.push({
    file,
    line: 1,
    severity: key === "embedding.provider" ? "error" : "warning",
    message,
    rule: key
  });
  return hosted;
}
function portProblem(section, file, problems) {
  if (typeof section !== "object" || section === null || Array.isArray(section)) return DEFAULT_CAID_PORT;
  const record2 = section;
  if (!Object.prototype.hasOwnProperty.call(record2, "caid")) return DEFAULT_CAID_PORT;
  const port = record2.caid;
  if (typeof port === "number" && Number.isInteger(port) && port >= 1 && port <= 65535) return port;
  problems.push({
    file,
    line: 1,
    severity: "error",
    message: "ports.caid must be a whole number from 1 to 65535.",
    rule: "ports.caid"
  });
  return void 0;
}
function linePos(counter, index) {
  if (index === void 0) return 1;
  try {
    return counter.linePos(index).line;
  } catch {
    return 1;
  }
}
function alive$1(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}
function readSession$1(workspace) {
  try {
    const raw = JSON.parse(node_fs.readFileSync(node_path.join(workspace, ".state", "caid.json"), "utf8"));
    if (typeof raw.pid !== "number" || typeof raw.port !== "number" || typeof raw.token !== "string") return void 0;
    if (raw.token.trim() === "" || /\s/.test(raw.token)) return void 0;
    if (!Number.isInteger(raw.port) || raw.port < 1 || raw.port > 65535) return void 0;
    return alive$1(raw.pid) ? { pid: raw.pid, port: raw.port, token: raw.token } : void 0;
  } catch {
    return void 0;
  }
}
async function caidReachable(workspace) {
  const session = readSession$1(workspace);
  if (!session) return false;
  try {
    const response = await fetch(`http://127.0.0.1:${session.port}/workspace`, {
      method: "GET",
      headers: {
        authorization: `Bearer ${session.token}`,
        "cai-api-version": "1"
      },
      signal: AbortSignal.timeout(PROBE_MS$1)
    });
    await response.body?.cancel();
    return response.status === 200;
  } catch {
    return false;
  }
}
const PROBE_MS = 2e3;
const SESSION_CACHE_TTL_MS = 2e3;
const sessionCache = /* @__PURE__ */ new Map();
const inFlightProbes = /* @__PURE__ */ new Map();
const clearListeners = /* @__PURE__ */ new Set();
function onLiveWorkspaceCacheClear(listener) {
  clearListeners.add(listener);
  return () => {
    clearListeners.delete(listener);
  };
}
function clearLiveWorkspaceCache() {
  sessionCache.clear();
  inFlightProbes.clear();
  for (const listener of clearListeners) {
    try {
      listener();
    } catch {
    }
  }
}
function locateOpenWorkspace(starts, activeFile) {
  return selectWorkspaceRoot(starts, activeFile);
}
async function connectedWorkspace(starts, activeFile) {
  const live = await connectedCaid(starts, activeFile);
  if (!live) return void 0;
  return { name: live.name, path: live.path };
}
async function connectedCaid(starts, activeFile) {
  const key = `${starts.join("\0")}|${activeFile ?? ""}`;
  const hit = sessionCache.get(key);
  if (hit && Date.now() < hit.expiresAt) return hit.value;
  const existing = inFlightProbes.get(key);
  if (existing) return existing;
  const probe = probeConnectedCaid(starts, activeFile).then((result) => {
    if (result.live !== void 0 || !result.timedOut) {
      sessionCache.set(key, { value: result.live, expiresAt: Date.now() + SESSION_CACHE_TTL_MS });
    }
    return result.live;
  }).finally(() => {
    if (inFlightProbes.get(key) === probe) inFlightProbes.delete(key);
  });
  inFlightProbes.set(key, probe);
  return probe;
}
async function probeConnectedCaid(starts, activeFile) {
  const open = locateOpenWorkspace(starts, activeFile);
  const seen = /* @__PURE__ */ new Set();
  let timedOut = false;
  if (open) {
    seen.add(open);
    const probe = await sessionThatAnswers(open);
    if (probe.live) return probe;
    if (probe.timedOut) timedOut = true;
  }
  const commands = await listProcessCommands();
  const candidates = [];
  for (const command of commands) {
    const start = workspaceFromServeCommand(command);
    if (!start) continue;
    const root = locateWorkspace(start);
    if (!root || seen.has(root)) continue;
    seen.add(root);
    candidates.push(root);
  }
  if (candidates.length === 0) return { live: void 0, timedOut };
  const results = await Promise.all(candidates.map(sessionThatAnswers));
  const found = results.find((entry) => entry.live !== void 0);
  if (found) return found;
  return { live: void 0, timedOut: timedOut || results.some((entry) => entry.timedOut) };
}
async function sessionThatAnswers(root) {
  const session = readSession$1(root);
  if (!session) return { live: void 0, timedOut: false };
  const baseUrl = `http://127.0.0.1:${session.port}`;
  const outcome = await caidAnswers(baseUrl, session.token);
  if (outcome === "ok") {
    return { live: { name: node_path.basename(root), path: root, baseUrl, token: session.token }, timedOut: false };
  }
  return { live: void 0, timedOut: outcome === "timeout" };
}
function isTimeoutError$1(error) {
  if (typeof error !== "object" || error === null) return false;
  const name = error.name;
  return name === "TimeoutError" || name === "AbortError";
}
async function caidAnswers(baseUrl, token) {
  try {
    const response = await fetch(`${baseUrl}/workspace`, {
      method: "GET",
      headers: {
        authorization: `Bearer ${token}`,
        "cai-api-version": "1"
      },
      signal: AbortSignal.timeout(PROBE_MS)
    });
    await response.body?.cancel();
    return response.status === 200 ? "ok" : "unreachable";
  } catch (error) {
    return isTimeoutError$1(error) ? "timeout" : "unreachable";
  }
}
function filled$1(value) {
  return typeof value === "string" && value !== "";
}
function isOpenNote(value) {
  if (typeof value !== "object" || value === null) return false;
  const message = value;
  return message.type === "cai-open-note" && filled$1(message.path) !== filled$1(message.node);
}
function isOpenView(value) {
  if (typeof value !== "object" || value === null) return false;
  const message = value;
  return message.type === "cai-open-view" && filled$1(message.view) && (message.filter === void 0 || filled$1(message.filter));
}
function isShowProblems(value) {
  if (typeof value !== "object" || value === null) return false;
  const message = value;
  return message.type === "cai-show-problems" && filled$1(message.check);
}
function isCaidCall(value) {
  if (typeof value !== "object" || value === null) return false;
  const message = value;
  if (message.type !== "cai-call" || typeof message.id !== "number") return false;
  if (message.method !== "GET" && message.method !== "POST" && message.method !== "PUT" && message.method !== "DELETE") return false;
  return typeof message.path === "string";
}
const CALL_MS = 15e3;
function isTimeoutError(error) {
  if (typeof error !== "object" || error === null) return false;
  const name = error.name;
  return name === "TimeoutError" || name === "AbortError";
}
async function forwardCaidCall(session, method, path, body) {
  if (!safePath(path)) {
    return {
      kind: "blocked_path",
      down: false,
      status: 0,
      body: {},
      message: "The requested caid path is not allowed."
    };
  }
  if (!session) {
    return {
      kind: "no_session",
      down: true,
      status: 0,
      body: {},
      message: "No running caid session was found."
    };
  }
  const startedAt = Date.now();
  try {
    const response = await fetch(`${session.baseUrl}${path}`, {
      method,
      headers: {
        accept: "application/json",
        authorization: `Bearer ${session.token}`,
        "cai-api-version": "1",
        ...body === void 0 ? {} : { "content-type": "application/json" }
      },
      body: body === void 0 ? void 0 : JSON.stringify(body),
      signal: AbortSignal.timeout(CALL_MS)
    });
    const text2 = await response.text();
    let parsed = {};
    if (text2 !== "") {
      try {
        parsed = JSON.parse(text2);
      } catch {
        parsed = {};
      }
    }
    const elapsedMs = Date.now() - startedAt;
    const ok = response.status >= 200 && response.status < 300;
    return {
      kind: ok ? "ok" : "http_error",
      down: false,
      status: response.status,
      body: parsed,
      elapsedMs
    };
  } catch (error) {
    const elapsedMs = Date.now() - startedAt;
    if (isTimeoutError(error)) {
      return {
        kind: "timeout",
        down: false,
        status: 0,
        body: {},
        message: `caid did not respond to ${method} ${path} within ${Math.round(CALL_MS / 1e3)}s.`,
        elapsedMs
      };
    }
    return {
      kind: "unreachable",
      down: true,
      status: 0,
      body: {},
      message: "caid is unreachable.",
      elapsedMs
    };
  }
}
function safePath(path) {
  let decoded;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return false;
  }
  for (const text2 of [path, decoded]) {
    if (!text2.startsWith("/") || text2.startsWith("//")) return false;
    if (text2.includes("://") || text2.includes("\\") || text2.includes("..")) return false;
    if (/^\/control(?:[/?#]|$)/i.test(text2)) return false;
  }
  return true;
}
function escapeHtml(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
function contrastForeground(hex) {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const full = clean.length === 3 ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}` : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return "#ffffff";
  const r = Number.parseInt(full.slice(0, 2), 16) / 255;
  const g = Number.parseInt(full.slice(2, 4), 16) / 255;
  const b = Number.parseInt(full.slice(4, 6), 16) / 255;
  const linear = (c) => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  return luminance > 0.36 ? "#000000" : "#ffffff";
}
function safeJsonScript(data) {
  return JSON.stringify(data).replaceAll("<", "\\u003c");
}
function webviewDocument(input) {
  const accent = input.accent ? escapeHtml(input.accent) : "";
  const fg = accent ? contrastForeground(accent) : "";
  const styleAttr = accent ? ` style="--cai-highlight:${accent};--cai-highlight-strong:${accent};--cai-highlight-foreground:${fg};--cai-accent-bg:${accent};--cai-accent-fg:${fg}"` : "";
  const csp = escapeHtml(input.cspSource);
  const domain2 = input.domainId ? ` data-domain-id="${escapeHtml(input.domainId)}"` : "";
  const filter = input.filter ? ` data-filter="${escapeHtml(input.filter)}"` : "";
  const bodyClass = input.viewId === "sidebar" ? "cai-shell cai-shell--sidebar" : "cai-shell";
  const stateTag = input.initialState !== void 0 ? `
<script id="cai-initial-state" type="application/json">${safeJsonScript(input.initialState)}<\/script>` : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${csp} 'unsafe-inline'; script-src ${csp};">
<link rel="stylesheet" href="${escapeHtml(input.cssHref)}">
<title>${escapeHtml(input.title)}</title>
</head>
<body class="${bodyClass}"${styleAttr}>
<div id="cai-view" data-view-id="${escapeHtml(input.viewId)}"${domain2}${filter}>${input.body ?? ""}</div>${stateTag}
<script type="module" src="${escapeHtml(input.scriptHref)}"><\/script>
</body>
</html>`;
}
function viewErrorDocument(input) {
  const message = input.message.trim() === "" ? "The view could not open." : input.message;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${escapeHtml(input.cspSource)} 'unsafe-inline';">
<title>${escapeHtml(input.title)}</title>
</head>
<body class="cai-shell">
<section class="cai-state" aria-live="polite">
<h1>${escapeHtml(input.title)}</h1>
<p class="cai-muted">${escapeHtml(message)}</p>
</section>
</body>
</html>`;
}
const DEFAULT_VAULT_ROOT = "vault/";
class VaultError extends Error {
  constructor(message) {
    super(message);
    this.name = "VaultError";
  }
}
function record$1(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? v : {};
}
function normalizeFolder(folder2) {
  return folder2.replaceAll("\\", "/").split("/").filter((p) => p !== "" && p !== ".").join("/");
}
function readVaultConfig(workspaceDir) {
  const workspace = node_path.resolve(workspaceDir);
  const file = node_path.join(workspace, "workspace.yaml");
  let doc = {};
  if (node_fs.existsSync(file)) {
    try {
      doc = distExports.parse(node_fs.readFileSync(file, "utf8"));
    } catch (e) {
      throw new VaultError(`workspace.yaml cannot be parsed: ${e.message}`);
    }
  }
  const cfg = record$1(doc);
  const rootSetting = record$1(record$1(cfg.connectors).vault).root ?? DEFAULT_VAULT_ROOT;
  if (typeof rootSetting !== "string" || rootSetting.trim() === "") {
    throw new VaultError(`workspace.yaml: connectors.vault.root must be a folder path, not ${JSON.stringify(rootSetting)}.`);
  }
  const root = node_path.isAbsolute(rootSetting) ? node_path.resolve(rootSetting) : node_path.resolve(workspace, rootSetting);
  if (!node_fs.existsSync(root) || !node_fs.statSync(root).isDirectory()) {
    throw new VaultError(`The vault root ${root} (connectors.vault.root) is not a folder.`);
  }
  const raw = cfg.excluded_folders ?? [];
  if (!Array.isArray(raw) || raw.some((f) => typeof f !== "string")) {
    throw new VaultError("workspace.yaml: excluded_folders must be a list of folder paths relative to the vault root.");
  }
  const excluded = [];
  for (const f of raw) {
    const folder2 = normalizeFolder(f);
    if (folder2 === "" || folder2.split("/").includes("..")) {
      throw new VaultError(`workspace.yaml: excluded folder ${JSON.stringify(f)} must be a folder inside the vault.`);
    }
    excluded.push(folder2);
  }
  return { workspace, root, excluded };
}
function norm(declared) {
  return declared.replaceAll("\\", "/").replace(/^\.\/+/, "").replace(/\/+$/, "");
}
function vaultPrefix(declared) {
  const root = norm(declared);
  if (root === "vault") return "";
  if (root.startsWith("vault/")) return root.slice("vault/".length);
  if (node_path.isAbsolute(declared)) return null;
  return root;
}
function insideRoot(root, file) {
  const inside = node_path.relative(root, file);
  return inside !== "" && !inside.startsWith("..") && !node_path.isAbsolute(inside);
}
function existingFile(root, parts) {
  try {
    const real = node_fs.realpathSync.native(node_path.resolve(root, ...parts));
    if (!insideRoot(node_fs.realpathSync.native(root), real)) return void 0;
    return node_fs.statSync(real).isFile() ? real : void 0;
  } catch {
    return void 0;
  }
}
function trustedFile(workspace, path) {
  if (path.includes("\0")) return void 0;
  const inVault = vaultPrefix(path);
  if (inVault === null || inVault === "") return void 0;
  try {
    const vault = existingFile(readVaultConfig(workspace).root, inVault.split("/"));
    if (vault) return { file: vault, readOnly: false };
  } catch {
  }
  const rest = /^model\/(.+)$/.exec(path.replaceAll("\\", "/"))?.[1];
  const model = rest ? existingFile(node_path.join(workspace, "model"), rest.split("/")) : void 0;
  return model ? { file: model, readOnly: true } : void 0;
}
function record(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value : void 0;
}
function filled(value) {
  return typeof value === "string" && value !== "" ? value : void 0;
}
function notePathOf(body) {
  const answer = record(body);
  const node2 = record(answer?.node);
  if (node2?.kind === "note") return filled(record(node2.props)?.path);
  const notes = Array.isArray(answer?.notes) ? answer.notes.map(record) : [];
  const primary = notes.find((note) => note?.role === "primary" && filled(note.path));
  return filled((primary ?? notes.find((note) => filled(note?.path)))?.path);
}
function studioPanelKey(viewId, domainId) {
  if (viewId === "domains" && domainId !== void 0 && domainId !== "") return `domains:${domainId}`;
  return viewId;
}
const CAID_VIEWS = /* @__PURE__ */ new Set(["ingest", "domains", "relation-vocabulary", "review", "notifications", "working-memory"]);
const openPanels = /* @__PURE__ */ new Map();
const panelSessions = /* @__PURE__ */ new Set();
const panelActiveIds = /* @__PURE__ */ new Map();
const activeListeners = /* @__PURE__ */ new Set();
let currentActiveId;
function resetPanelSessions() {
  for (const session of panelSessions) session.reset();
}
if (typeof onLiveWorkspaceCacheClear === "function") {
  onLiveWorkspaceCacheClear(resetPanelSessions);
}
function setActivePanelId(next) {
  if (currentActiveId === next) return;
  currentActiveId = next;
  for (const listener of activeListeners) listener(next);
}
function getActivePanelId() {
  return currentActiveId;
}
function onActivePanelChange(listener) {
  activeListeners.add(listener);
  return () => {
    activeListeners.delete(listener);
  };
}
function broadcastAccent(accent) {
  for (const panel of openPanels.values()) {
    try {
      void panel.webview.postMessage({ type: "cai-accent", accent });
    } catch {
    }
  }
}
function sidebarActiveId(viewId, domainId, filter) {
  if (viewId === "domains" && domainId) return `domains:${domainId}`;
  if (viewId === "viewpoints" && filter && filter !== CREATE_VIEWPOINT_FILTER) {
    return `viewpoints:${filter}`;
  }
  return viewId;
}
const FILTER_VIEWS = /* @__PURE__ */ new Set(["completeness", "viewpoints"]);
function openStudioView(context, viewId, domainId, domainTitle, filter) {
  if (!isViewId(viewId)) {
    return;
  }
  const routedDomain = viewId === "domains" && domainId ? domainId : void 0;
  const routedFilter = FILTER_VIEWS.has(viewId) && filter ? filter : void 0;
  const key = studioPanelKey(viewId, routedDomain);
  const activeId = sidebarActiveId(viewId, routedDomain, routedFilter);
  try {
    const existing = openPanels.get(key);
    if (existing) {
      if (routedFilter) {
        panelActiveIds.set(key, activeId);
        paint(existing, context, viewId, existing.title, { filter: routedFilter });
      }
      setActivePanelId(panelActiveIds.get(key) ?? activeId);
      existing.reveal(vscode__namespace.ViewColumn.Active);
      return;
    }
    const title = studioTabTitle(viewId, routedDomain, domainTitle);
    const panel = vscode__namespace.window.createWebviewPanel("cai.view", title, vscode__namespace.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [context.extensionUri]
    });
    openPanels.set(key, panel);
    panelActiveIds.set(key, activeId);
    setActivePanelId(activeId);
    context.subscriptions.push(panel);
    const starts = (vscode__namespace.workspace.workspaceFolders ?? []).map((folder2) => folder2.uri.fsPath);
    const session = openSession(starts);
    panelSessions.add(session);
    const reads = CAID_VIEWS.has(viewId);
    if (reads) void session.get();
    const listener = panel.webview.onDidReceiveMessage((message) => {
      if (isOpenNote(message)) return openNote(session, starts, message);
      if (isOpenView(message)) return openFromView(context, message.view, message.filter);
      if (isShowProblems(message)) return showProblems();
      return answerCaid(panel, reads ? session : void 0, message);
    });
    context.subscriptions.push(listener);
    const viewStateListener = panel.onDidChangeViewState?.((event) => {
      if (event.webviewPanel.active) {
        setActivePanelId(panelActiveIds.get(key));
      }
    });
    if (viewStateListener) context.subscriptions.push(viewStateListener);
    panel.onDidDispose(() => {
      const disposedActive = panelActiveIds.get(key);
      openPanels.delete(key);
      panelSessions.delete(session);
      panelActiveIds.delete(key);
      listener.dispose();
      viewStateListener?.dispose();
      if (currentActiveId === disposedActive) {
        setActivePanelId(void 0);
      }
    });
    paint(panel, context, viewId, title, { domainId: routedDomain, filter: routedFilter });
  } catch {
  }
}
function openFromView(context, view, filter) {
  if (view === "domains") openStudioView(context, view, filter);
  else openStudioView(context, view, void 0, void 0, filter);
}
async function showProblems() {
  try {
    await vscode__namespace.commands.executeCommand(PROBLEMS_COMMAND);
  } catch {
  }
}
function studioTabTitle(viewId, domainId, domainTitle) {
  if (viewId === "domains" && domainId) {
    const label = domainTitle?.trim() ?? "";
    if (label !== "") return label;
    return domainId;
  }
  return viewTitle(viewId);
}
function openSession(starts) {
  let pending;
  return {
    get() {
      if (pending) return pending;
      let run;
      run = connectedCaid(starts, activeEditorPath()).catch(() => void 0).then((live) => {
        if (pending === run && !live) pending = void 0;
        return live;
      });
      pending = run;
      return run;
    },
    reset() {
      pending = void 0;
    }
  };
}
async function openNote(session, starts, message) {
  try {
    const live = await session.get();
    let path;
    if ("path" in message) {
      path = message.path;
    } else {
      const answer = await forwardCaidCall(live, "GET", `/node/${encodeURIComponent(message.node)}`, void 0);
      path = answer.kind === "ok" ? notePathOf(answer.body) : void 0;
      if (!path) {
        void vscode__namespace.window.showWarningMessage(
          answer.kind === "timeout" ? `caid did not respond in time. The note of ${message.node} did not open.` : answer.down ? `caid is down. The note of ${message.node} did not open.` : `${message.node} has no note in the vault.`
        );
        return;
      }
    }
    const workspace = live?.path ?? locateOpenWorkspace(starts, activeEditorPath());
    const target = workspace ? trustedFile(workspace, path) : void 0;
    if (!target) {
      void vscode__namespace.window.showWarningMessage(`The file ${path} is not in the vault or the model folder.`);
      return;
    }
    await vscode__namespace.window.showTextDocument(vscode__namespace.Uri.file(target.file), { preview: false });
    if (target.readOnly) await openReadOnly(path);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "The note did not open.";
    void vscode__namespace.window.showWarningMessage(reason);
  }
}
async function openReadOnly(path) {
  try {
    await vscode__namespace.commands.executeCommand("workbench.action.files.setActiveEditorReadonlyInSession");
  } catch {
    void vscode__namespace.window.showInformationMessage(`${path} opened for editing. This VS Code cannot lock it read-only.`);
  }
}
async function answerCaid(panel, session, message) {
  if (!isCaidCall(message)) return;
  try {
    const live = session ? await session.get() : void 0;
    let result = await forwardCaidCall(live, message.method, message.path, message.body);
    if (session && live && result.kind === "unreachable") {
      session.reset();
      const refreshed = await session.get();
      if (refreshed && refreshed.baseUrl !== live.baseUrl) {
        result = await forwardCaidCall(refreshed, message.method, message.path, message.body);
      }
    }
    await panel.webview.postMessage({
      type: "cai-result",
      id: message.id,
      kind: result.kind,
      down: result.down,
      status: result.status,
      body: result.body,
      ...result.message !== void 0 ? { message: result.message } : {},
      ...result.elapsedMs !== void 0 ? { elapsedMs: result.elapsedMs } : {}
    });
  } catch (error) {
    try {
      await panel.webview.postMessage({
        type: "cai-result",
        id: message.id,
        kind: "host_error",
        down: false,
        status: 0,
        body: {},
        message: error instanceof Error ? error.message : "The extension host failed to forward the call."
      });
    } catch {
    }
  }
}
function paint(panel, context, viewId, title, options) {
  try {
    const css = panel.webview.asWebviewUri(
      vscode__namespace.Uri.joinPath(context.extensionUri, "out", "webview", "webview.css")
    );
    const script = panel.webview.asWebviewUri(
      vscode__namespace.Uri.joinPath(context.extensionUri, "out", "webview", "webview.js")
    );
    const setting = vscode__namespace.workspace.getConfiguration().get("studio.highlight_color");
    panel.webview.html = webviewDocument({
      title,
      viewId,
      domainId: options?.domainId,
      filter: options?.filter,
      body: "",
      cssHref: css.toString(),
      scriptHref: script.toString(),
      cspSource: panel.webview.cspSource,
      accent: accentColor(setting)
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The view could not open.";
    panel.webview.html = viewErrorDocument({
      title,
      message,
      cspSource: panel.webview.cspSource
    });
  }
}
const EXTENSION_SETTINGS_QUERY = "@ext:cai.cai-studio";
async function switchWorkspace() {
  const starts = (vscode__namespace.workspace.workspaceFolders ?? []).map((folder2) => folder2.uri.fsPath);
  const activeFile = activeEditorPath();
  let openRoot;
  try {
    openRoot = locateOpenWorkspace(starts, activeFile);
  } catch {
    openRoot = void 0;
  }
  let live;
  try {
    live = await connectedWorkspace(starts, activeFile);
  } catch {
    live = void 0;
  }
  const items = [];
  const seen = /* @__PURE__ */ new Set();
  const addWorkspace = (name, path, active) => {
    if (seen.has(path)) return;
    seen.add(path);
    items.push({
      label: `$(folder) ${name}`,
      description: active ? "active" : void 0,
      detail: path,
      action: "workspace",
      workspacePath: path
    });
  };
  if (live) addWorkspace(live.name, live.path, true);
  if (openRoot) addWorkspace(node_path.basename(openRoot), openRoot, !live);
  for (const start of starts) {
    let root;
    try {
      root = locateOpenWorkspace([start]);
    } catch {
      root = void 0;
    }
    if (root) addWorkspace(node_path.basename(root), root, false);
  }
  const activeRoot = live?.path ?? openRoot;
  items.push({
    label: "$(folder-opened) Open folder...",
    description: "Open a workspace folder in VS Code",
    action: "openFolder"
  });
  if (activeRoot) {
    items.push({
      label: "$(file-code) Open workspace.yaml",
      description: activeRoot,
      action: "openConfig",
      workspacePath: activeRoot
    });
  }
  items.push({
    label: "$(settings-gear) Open CAI settings",
    description: "Configure CAI Studio in VS Code settings",
    action: "openSettings"
  });
  const picked = await vscode__namespace.window.showQuickPick(items, {
    placeHolder: "Switch CAI workspace or open settings",
    matchOnDescription: true,
    matchOnDetail: true
  });
  if (!picked) return;
  if (picked.action === "openFolder") {
    await vscode__namespace.commands.executeCommand("vscode.openFolder");
    return;
  }
  if (picked.action === "openConfig" && picked.workspacePath) {
    await vscode__namespace.window.showTextDocument(vscode__namespace.Uri.file(node_path.join(picked.workspacePath, "workspace.yaml")), {
      preview: false
    });
    return;
  }
  if (picked.action === "openSettings") {
    await vscode__namespace.commands.executeCommand(COMMANDS.openSettings);
    return;
  }
  if (picked.action === "workspace" && picked.workspacePath && picked.workspacePath !== openRoot) {
    await vscode__namespace.commands.executeCommand("vscode.openFolder", vscode__namespace.Uri.file(picked.workspacePath));
  }
}
function registerCommands(context, sidebar) {
  context.subscriptions.push(
    vscode__namespace.commands.registerCommand(COMMANDS.openView, (viewId, domainId, domainTitle) => {
      openStudioView(context, viewId, domainId, domainTitle);
      if (viewId === "domains") sidebar.refreshDomains();
    }),
    vscode__namespace.commands.registerCommand(COMMANDS.runCheck, () => {
      openStudioView(context, commandView(COMMANDS.runCheck) ?? "health");
    }),
    vscode__namespace.commands.registerCommand(COMMANDS.switchWorkspace, () => switchWorkspace()),
    vscode__namespace.commands.registerCommand(COMMANDS.openDomain, () => {
      openStudioView(context, commandView(COMMANDS.openDomain) ?? "domains");
      sidebar.refreshDomains();
    }),
    vscode__namespace.commands.registerCommand(
      COMMANDS.openSettings,
      () => vscode__namespace.commands.executeCommand("workbench.action.openSettings", EXTENSION_SETTINGS_QUERY)
    )
  );
}
const str$8 = { type: "string" };
const list$7 = (items) => ({ type: "array", items });
const object$8 = (properties, required = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false
});
const vocabulary = { type: "string", enum: VOCABULARY };
const domain = object$8(
  {
    action: { type: "string", enum: ["add", "keep"] },
    id: str$8,
    title: str$8,
    root: str$8,
    description: str$8,
    hierarchy_relation: str$8,
    method: str$8,
    overlay: str$8
  },
  ["action", "id", "title", "root"]
);
const entityType = object$8(
  {
    action: { type: "string", enum: ["add", "keep"] },
    name: str$8,
    prefix: str$8,
    domain: str$8,
    label: str$8,
    label_by: { type: "object" },
    description: str$8,
    properties: { type: "object" },
    template: str$8,
    placement: str$8
  },
  ["action", "name", "prefix", "domain", "label"]
);
const relation = object$8(
  {
    action: { type: "string", enum: ["add", "keep"] },
    type: str$8,
    from: list$7(str$8),
    to: list$7(str$8),
    cardinality: { type: "string", enum: ["one", "many"] },
    vocabulary,
    inverse: { type: "boolean" },
    hierarchy: { type: "boolean" },
    hierarchy_domain: str$8,
    cross_domain: { type: "boolean" }
  },
  ["action", "type", "from", "to", "cardinality", "hierarchy", "cross_domain"]
);
const expectation = object$8({ id: str$8, for: str$8, path: list$7(str$8), to: str$8, min: { type: "integer" } }, ["id", "for", "path", "to", "min"]);
const affected = object$8(
  { change: { type: "string", enum: ["remove", "retype"] }, type: str$8, nodes: list$7(str$8) },
  ["change", "type", "nodes"]
);
const held = object$8({ change: { type: "string", enum: ["remove", "retype"] }, type: str$8, name: str$8, domain: str$8 }, ["change", "type"]);
const proposalResponse = object$8(
  {
    id: str$8,
    status: { type: "string", enum: ["proposed", "applied", "held", "queued"] },
    version: { type: "integer" },
    order: { type: "array", items: { type: "string", enum: ["domains", "types", "relations", "expectations"] } },
    affected_nodes: list$7(affected),
    held_changes: list$7(held),
    domains: list$7(domain),
    types: list$7(entityType),
    relations: list$7(relation),
    expectations: list$7(expectation),
    decision: object$8({ class: str$8, level: str$8, reason: str$8 }, ["class", "level", "reason"]),
    schema: object$8({ fingerprint: str$8, statements: list$7(str$8) }, ["fingerprint", "statements"]),
    migration: {
      ...object$8(
        {
          from_fingerprint: str$8,
          to_fingerprint: str$8,
          backup: str$8,
          added_tables: list$7(str$8),
          removed_tables: list$7(str$8),
          added_columns: list$7(str$8),
          removed_columns: list$7(str$8),
          added_pairs: list$7(str$8),
          removed_pairs: list$7(str$8),
          nodes: { type: "integer" },
          edges: { type: "integer" },
          chunks: { type: "integer" }
        },
        ["from_fingerprint", "to_fingerprint", "added_tables", "removed_tables", "added_columns", "removed_columns", "added_pairs", "removed_pairs", "nodes", "edges", "chunks"]
      ),
      type: ["object", "null"],
      description: "How caid migrated the live database to the applied model; null when its schema already matched."
    }
  },
  ["status"]
);
const proposeBody = object$8({
  remove_types: list$7({ type: "string", minLength: 1 }),
  retype: list$7(object$8({ type: { type: "string", minLength: 1 }, name: str$8, domain: str$8 }, ["type"])),
  relation: object$8(
    {
      type: { type: "string", minLength: 1 },
      from: list$7({ type: "string", minLength: 1 }),
      to: list$7({ type: "string", minLength: 1 }),
      cardinality: { type: "string", enum: ["one", "many"] },
      vocabulary,
      inverse: { type: "boolean" }
    },
    ["type", "from", "to", "cardinality", "vocabulary"]
  )
});
const feat022Operations = [
  {
    id: "model.propose",
    method: "POST",
    path: "/model/propose",
    summary: "Propose a model from existing notes. The call does not write the model files.",
    body: proposeBody,
    response: proposalResponse,
    tool: {
      name: "propose_model_change",
      description: "Propose a model from the notes already in the workspace. The answer lists domains, then types, then relations, then expectations. The call does not write the model files and does not apply the proposal.",
      readOnly: false,
      destructive: false
    },
    actionClass: "proposals.queue"
  },
  {
    id: "model.apply",
    method: "POST",
    path: "/model/apply",
    summary: "Apply a stored model proposal. A person decides. The call writes the model, migrates the live database after a backup, and returns the typed schema plan. A migration that would lose data is refused and the model files stay as they were.",
    body: object$8({ id: { type: "string", minLength: 1, description: "The proposal id returned by POST /model/propose." } }, ["id"]),
    response: proposalResponse,
    actionClass: "model.change",
    agentHold: "A person applies a model change."
  }
];
const str$7 = { type: "string" };
const nullableStr$4 = { type: ["string", "null"] };
const bool$2 = { type: "boolean" };
const int$1 = { type: "integer" };
const anyValue = {};
const object$7 = (properties, required = Object.keys(properties), extra = {}) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
  ...extra
});
const list$6 = (items) => ({ type: "array", items });
const confidence$2 = { type: "number", minimum: 0, maximum: 1 };
const scored = (value) => object$7({ value, confidence: confidence$2, evidence: list$6(str$7), method: str$7 });
const counts = object$7({ linked: int$1, planned: int$1, review: int$1 });
const countMap = { type: "object", additionalProperties: counts };
const scanNote = object$7(
  {
    path: str$7,
    folder: str$7,
    parseable: bool$2,
    has_front_matter: bool$2,
    missing_keys: list$6(str$7),
    legacy_aliases: list$6(str$7),
    entity_id: nullableStr$4,
    template_tags: list$6(str$7),
    title: str$7,
    summary: str$7,
    front_matter: { type: ["object", "null"] },
    front_matter_error: str$7
  },
  ["path", "folder", "parseable", "has_front_matter", "missing_keys", "legacy_aliases", "entity_id", "template_tags", "title", "front_matter"]
);
const change = object$7({ op: { type: "string", enum: ["add", "remove"] }, key: str$7, from: anyValue, to: anyValue }, ["op", "key"]);
const link = object$7({
  role: { type: "string", enum: ["primary", "supporting"] },
  to: str$7,
  relation: { type: "string", enum: ["DESCRIBES"] },
  cross_domain: bool$2,
  confidence: confidence$2,
  evidence: list$6(str$7),
  method: str$7
});
const planNote = object$7({
  path: str$7,
  folder: str$7,
  status: { type: "string", enum: ["linked", "planned", "review", "hub", "ignored"] },
  ambiguous: bool$2,
  review_reasons: list$6(str$7),
  domain: scored(nullableStr$4),
  type: scored(nullableStr$4),
  placement: scored(str$7),
  links: list$6(link),
  diff: list$6(change),
  front_matter: { type: "object" },
  entity_id: nullableStr$4
});
const planReport = object$7({
  dry_run: { type: "boolean", enum: [true] },
  notes: list$6(planNote),
  review: list$6(str$7),
  counts: object$7({ by_folder: countMap, by_domain: countMap })
});
const batch = object$7({
  id: str$7,
  files: list$6(str$7),
  commit: { type: ["string", "null"] },
  createdAt: str$7
});
const folder = {
  type: "string",
  description: "A vault folder. The folder includes its subfolders. Omit it for the whole vault."
};
const scanBody = object$7({ folder }, []);
const planBody = object$7({ folder }, []);
const applyBody = object$7(
  {
    folder,
    dry_run: {
      type: "boolean",
      default: true,
      description: "When true, or when omitted, write nothing. False runs the ingest.apply gate."
    }
  },
  []
);
const applyResponse = object$7(
  {
    dry_run: bool$2,
    applied: bool$2,
    held: str$7,
    plan: planReport,
    batch: { type: ["object", "null"], properties: batch.properties, required: batch.required, additionalProperties: false },
    written: list$6(str$7),
    notes_created: list$6(str$7),
    entities_created: list$6(str$7),
    links_created: int$1,
    link_findings: list$6(object$7({ path: str$7, to: str$7, reason: str$7 })),
    queued: list$6(str$7)
  },
  ["dry_run", "applied", "plan", "batch", "written", "notes_created", "entities_created", "links_created", "link_findings", "queued"]
);
const feat023Operations = [
  {
    id: "ingest.scan",
    method: "POST",
    path: "/ingest/scan",
    summary: "Inventory every in-scope note. Excluded folders are skipped. The call writes nothing.",
    body: scanBody,
    response: object$7({ scan: object$7({ notes: list$6(scanNote), needs_text: list$6(str$7) }) }),
    readOnly: true
  },
  {
    id: "ingest.plan",
    method: "POST",
    path: "/ingest/plan",
    summary: "Propose a domain, type, placement, front matter and links for each note. The plan is a dry run.",
    body: planBody,
    response: object$7({ plan: planReport }),
    tool: {
      name: "ingest_plan",
      description: "Plan vault notes. Return a dry-run diff with a domain, type, placement and links. Write nothing.",
      readOnly: true
    }
  },
  {
    id: "ingest.apply",
    method: "POST",
    path: "/ingest/apply",
    summary: "Apply one folder of the plan. The default is a dry run. A write follows the ingest.apply gate.",
    body: applyBody,
    response: applyResponse,
    tool: {
      name: "ingest_apply",
      description: "Apply a folder plan. The default is a dry run. A write follows the ingest.apply gate. At auto, items at or above confidence.auto are applied and the rest are queued.",
      readOnly: false
    },
    actionClass: "ingest.apply",
    gatesItems: true
  }
];
const str$6 = { type: "string", minLength: 1 };
const list$5 = (items) => ({ type: "array", items });
const object$6 = (properties, required) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false
});
const INGEST_BATCH = object$6(
  {
    id: { ...str$6, description: "The batch id. The commit trailer is CAI-Batch: <id>." },
    files: list$5({ ...str$6, description: "A workspace path, with forward slashes." }),
    commit: {
      type: ["string", "null"],
      description: "The Git commit of that batch. Null when apply stored the batch and did not commit."
    },
    createdAt: { ...str$6, description: "When the batch was recorded, as an ISO-8601 time." },
    revertedAt: { ...str$6, description: "When the batch was reverted. Absent until then." }
  },
  ["id", "files", "commit", "createdAt"]
);
const INGEST_BATCHES_LIST = "ingest.batches";
const INGEST_BATCHES_REVERT = "ingest.revert";
const feat026Operations = [
  {
    id: INGEST_BATCHES_LIST,
    method: "GET",
    path: "/ingest/batches",
    summary: "List applied ingest batches from .state/ingest-batches.json (FEAT-026).",
    response: object$6({ batches: list$5(INGEST_BATCH) }, ["batches"])
  },
  {
    id: INGEST_BATCHES_REVERT,
    method: "POST",
    path: "/ingest/batches/{id}/revert",
    summary: "Revert one ingest batch commit when no later batch lists the same file (FEAT-026).",
    pathParams: { id: { ...str$6, description: "The batch id to revert." } },
    body: object$6({}, []),
    response: object$6(
      {
        batch: INGEST_BATCH,
        status: { type: "string", enum: ["queued"] },
        decision: object$6({ class: str$6, level: str$6, reason: str$6 }, ["class", "level", "reason"])
      },
      []
    ),
    tool: {
      name: "revert_ingest_batch",
      description: "Revert one applied ingest batch. The call reverts that commit when no later batch lists the same files. A conflict leaves the vault unchanged. A batch with more files than ingest.bulk_limit waits for a person.",
      readOnly: false
    },
    actionClass: "nodes.organize"
  }
];
const str$5 = { type: "string" };
const nullableStr$3 = { type: ["string", "null"] };
const nullableNum$1 = { type: ["number", "null"] };
const bool$1 = { type: "boolean" };
const confidence$1 = { type: "number", minimum: 0, maximum: 1 };
const kind$1 = {
  type: "string",
  enum: ["edge", "unlinked_note", "unclassified", "ambiguous", "promotion", "merge", "model_proposal", "realization"]
};
const decision = { type: "string", enum: ["confirm", "reject", "merge", "reassign"] };
const object$5 = (properties, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false
});
const REVIEW_ITEM = object$5({
  id: str$5,
  kind: kind$1,
  target_id: str$5,
  confidence: nullableNum$1,
  evidence: { type: "array", items: str$5 },
  cross_domain: bool$1,
  title: nullableStr$3,
  path: nullableStr$3,
  proposal: { type: ["object", "null"] }
});
const feat027Operations = [
  {
    id: "review.list",
    method: "GET",
    path: "/review",
    summary: "List the review queue. The list is a query over the graph (FEAT-027).",
    query: {
      kind: { ...kind$1, description: "Return only this kind of item." },
      min_confidence: { ...confidence$1, description: "Return items whose confidence is a number at or above this value." }
    },
    response: object$5({ items: { type: "array", items: REVIEW_ITEM } }),
    tool: {
      name: "list_review_items",
      description: "List items that wait for a person. The list is a query over the graph. It includes edges, unlinked notes, unclassified notes, ambiguous classifications, promotions, merges, model proposals, and realization candidates that are stored.",
      readOnly: true
    }
  },
  {
    id: "review.decide",
    method: "POST",
    path: "/review/{id}/decide",
    summary: "Confirm, reject, or merge one review item. Id bulk confirms every item at or above min_confidence (FEAT-027).",
    pathParams: {
      id: {
        type: "string",
        minLength: 1,
        description: "A queue id or bulk."
      }
    },
    body: object$5(
      {
        decision: { ...decision, description: "confirm, reject, merge, or reassign. ignore is not this endpoint." },
        min_confidence: { ...confidence$1, description: "Required when id is bulk. Confirms items at or above this confidence." },
        domain: { ...str$5, description: "Domain id. Required when decision is reassign." }
      },
      ["decision"]
    ),
    response: {
      type: "object",
      additionalProperties: false,
      required: [],
      properties: {
        id: str$5,
        // Success sends the review decision. A queued call sends {class, level, reason} instead.
        decision: { description: "confirm, reject, or merge. When status is queued, this is the autonomy decision." },
        applied: bool$1,
        results: {
          type: "array",
          items: object$5({ id: str$5, kind: kind$1, outcome: { type: "string", enum: ["confirmed", "rejected", "merged", "reassigned", "realized"] } })
        },
        status: { type: "string", enum: ["queued"] }
      }
    },
    tool: {
      name: "resolve_review_item",
      description: "Decide one review item. confirm of an edge sets its confidence to 1. reject of an edge keeps it rejected. confirm of a promotion checks working.promote and then promotes. confirm or merge of a merge proposal checks working.merge and then merges. reassign writes the domain on a note. ignore is not this tool.",
      readOnly: false
    },
    actionClass: "review.decide",
    gatesItems: true
  }
];
const str$4 = { type: "string" };
const list$4 = (items) => ({ type: "array", items });
const object$4 = (properties, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false
});
const ITEM = object$4({
  path: { ...str$4, description: "Vault path of the file, relative to the vault root." },
  domain: { ...str$4, description: "Domain the classifier proposes." },
  type: { ...str$4, description: "Type the classifier proposes." },
  folder: { ...str$4, description: "Folder the classifier proposes. The file stays where it is." },
  entity: { ...str$4, description: "Entity the classifier proposes." },
  confidence: { type: "number", minimum: 0, maximum: 1 },
  evidence: list$4({ type: "string", minLength: 1 })
});
const LIST = object$4({
  items: { ...list$4(ITEM), description: "Inbox items, highest confidence first." }
});
const feat029Operations = [
  {
    id: "ingest.items.list",
    method: "GET",
    path: "/ingest/items",
    summary: "List text files in the watched inbox folders, ranked by classifier confidence (FEAT-029).",
    response: LIST,
    tool: {
      name: "list_ingest_items",
      description: "List text files in the watched inbox folders. Each item shows domain, type, folder, entity, confidence and evidence from the classifier. The tool does not move files.",
      readOnly: true
    }
  },
  {
    id: "ingest.items.paste",
    method: "POST",
    path: "/ingest/items",
    summary: "Write pasted text as a new markdown file in the first watched folder, then list the inbox (FEAT-029).",
    body: object$4(
      {
        text: { type: "string", minLength: 1, description: "Pasted note text. The file stores this text." }
      },
      ["text"]
    ),
    response: LIST
  }
];
const str$3 = { type: "string" };
const nullableStr$2 = { type: ["string", "null"] };
const list$3 = (items) => ({ type: "array", items });
const object$3 = (properties, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false
});
const ROUTED_ITEM = object$3({
  kind: { type: "string", enum: ["decision", "entity", "action"] },
  text: str$3,
  confidence: { type: "number", minimum: 0, maximum: 1 },
  destination: { type: "string", enum: ["core-review", "target", "working"], description: "Where 01 sends this kind of item." },
  heading_path: list$3(str$3),
  route: {
    type: "string",
    enum: ["linked", "working", "review", "core"],
    description: "linked: an existing core entity. working: a working item. review: a promotion proposal in the review queue. core: promoted by autonomy."
  },
  node_id: { ...nullableStr$2, description: "The node the item is now. Null in a dry run for a new node." },
  type: { ...nullableStr$2, description: "The proposed core type." },
  state: { type: ["string", "null"], enum: ["baseline", "target", null] },
  reason: str$3
});
const SOURCE = {
  type: ["object", "null"],
  properties: { sender: str$3, date: str$3, subject: str$3 },
  additionalProperties: false
};
const feat049Operations = [
  {
    id: "ingest.extract",
    method: "POST",
    path: "/ingest/extract",
    summary: "Extract decisions, entities and actions from one vault note and route them to the core, the working layer or the review queue (FEAT-049).",
    body: object$3(
      {
        path: { type: "string", minLength: 1, description: "Vault path of the note, relative to the vault root." },
        dry_run: { type: "boolean", default: false, description: "Show the routes and write nothing." }
      },
      ["path"]
    ),
    response: object$3(
      {
        path: str$3,
        excluded: { type: "boolean" },
        source: SOURCE,
        dry_run: { type: "boolean" },
        items: list$3(ROUTED_ITEM),
        status: { type: "string", enum: ["queued"] },
        decision: object$3({ class: str$3, level: str$3, reason: str$3 })
      },
      []
    ),
    tool: {
      name: "extract_note",
      description: "Extract decisions, named entities and follow-up actions from one meeting note or saved email in the vault, and route them: actions and loose decisions become working items, a name that matches a core entity is linked, a new entity or a planned item waits in the review queue as a promotion proposal. Set dry_run to see the routes first. The note file is not changed.",
      readOnly: false,
      destructive: false
    },
    actionClass: "working.write",
    gatesItems: true
  }
];
const str$2 = { type: "string" };
const nullableStr$1 = { type: ["string", "null"] };
const int = { type: "integer" };
const score = { type: "integer", minimum: 0, maximum: 100 };
const band = { type: "string", enum: ["ok", "warn", "fail"] };
const list$2 = (items) => ({ type: "array", items });
const object$2 = (properties, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false
});
const TARGET = {
  type: ["object", "null"],
  properties: { kind: { type: "string", enum: ["node", "viewpoint"] }, id: str$2 },
  required: ["kind", "id"],
  additionalProperties: false
};
const PROBLEM = object$2({ text: str$2, target: TARGET, domain: nullableStr$1, type: nullableStr$1 });
const CHECK = object$2({
  id: str$2,
  title: str$2,
  detail: str$2,
  label: nullableStr$1,
  score,
  band,
  weight: { type: "number", minimum: 0 },
  count: { ...int, description: "Subjects with a problem." },
  total: { ...int, description: "Subjects measured. A check with none scores 100." },
  problems: { ...list$2(PROBLEM), description: "The first 50 problems; count has the full number." }
});
const ROW = object$2({ id: str$2, label: str$2, score, band });
const HEALTH_REPORT = object$2({
  checked_at: str$2,
  domain: nullableStr$1,
  score,
  band,
  counts: object$2({ core_nodes: int, confirmed_edges: int, working_items: int }),
  checks: list$2(CHECK),
  by_domain: list$2(ROW),
  by_type: list$2(ROW),
  trend: { ...list$2(object$2({ date: str$2, score })), description: "One point per day with a snapshot, oldest first, at most 30." }
});
const healthOperations = [
  {
    id: "health.get",
    method: "GET",
    path: "/health",
    summary: "Run the health checks: a score, band and problems per check, the weighted overall score, scores by domain and type, and the 30-day trend (FEAT-050).",
    query: { domain: { type: "string", minLength: 1, description: "Cut the report to one domain." } },
    response: HEALTH_REPORT,
    tool: {
      name: "get_health",
      description: "Check the quality of the knowledge graph: note coverage and placement, front matter and reference validity, expectations, orphan nodes, edges without evidence or below the trusted confidence, stale notes, broken source links and duplicates. Each check has a score from 0 to 100, a band (ok, warn, fail) and its problems with the node to open. Give domain to cut it to one domain. Use it to find what to fix or to review next.",
      readOnly: true
    }
  }
];
const str$1 = { type: "string" };
const nodeId$1 = { type: "string", minLength: 1, description: "A node ID, for example a prefixed entity ID or MEM-…" };
const list$1 = (items) => ({ type: "array", items });
const object$1 = (properties, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false
});
const node$1 = { type: "object", description: "A node, as get_node returns it." };
const WORKING_EDGE = object$1({
  id: str$1,
  from: str$1,
  from_title: str$1,
  to: str$1,
  to_title: str$1,
  relation: { ...str$1, description: "The free-text relation phrase." },
  confidence: { type: ["number", "null"] },
  evidence: list$1(str$1)
});
const viewpointId = { type: "string", minLength: 1, description: "The viewpoint id: its file name in model/viewpoints/ without .yaml." };
const VIEWPOINT = {
  type: "object",
  properties: {
    id: str$1,
    title: str$1,
    question: str$1,
    origin: { type: "string", enum: ["user", "agent"] },
    scope: {
      type: "object",
      properties: {
        domains: list$1(str$1),
        types: list$1(str$1),
        relations: list$1(str$1),
        depth: { type: "integer", minimum: 1, maximum: 5 },
        state: { type: "string", enum: ["baseline", "target", "both"] },
        layer: { type: "string", enum: ["core", "core+working"] },
        where: { type: "object" }
      }
    },
    layout: { type: "string", enum: ["tree", "list", "graph", "diagram", "matrix", "heatmap"] },
    group_by: { type: "string", enum: ["none", "parent", "type", "domain"] },
    measure: str$1,
    positions: { type: "object", description: "Diagram positions the user moved: node ID to [x, y]." }
  }
};
const studioOperations = [
  {
    id: "working.list",
    method: "GET",
    path: "/working",
    summary: "List working items by priority, with their working edges and the promotion autonomy level (FEAT-040).",
    query: {
      limit: { type: "integer", minimum: 1, maximum: 500, default: 200 },
      include_archived: { type: "boolean", default: false, description: "Also list archived items." }
    },
    response: object$1(
      {
        items: list$1(node$1),
        edges: list$1(WORKING_EDGE),
        promotion_level: { type: "string", enum: ["auto", "notify", "propose", "blocked"], description: "The configured level of working.promote." },
        truncated: { type: "boolean" }
      },
      ["items", "edges", "promotion_level"]
    ),
    tool: {
      name: "list_working",
      description: "List working memory by priority: free-form items with evidence, last seen and use count, and their free-text relations. Use it for a working-memory digest or to find items worth promoting. Archived items are left out unless include_archived is true.",
      readOnly: true
    }
  },
  {
    id: "working.archive",
    method: "POST",
    path: "/working/{id}/archive",
    summary: "Archive a working item (03 · Layers: archived by the user, never expired). Users only.",
    pathParams: { id: nodeId$1 },
    body: object$1({}, []),
    response: object$1({ id: str$1, status: { type: "string", enum: ["archived"] } })
  },
  {
    id: "nodes.create",
    method: "POST",
    path: "/nodes",
    summary: "Create a core entity of a declared type, without a note (02 · Domains).",
    body: object$1(
      {
        type: { type: "string", minLength: 1, description: "An entity type from get_model." },
        title: { type: "string", minLength: 1 },
        summary: str$1,
        state: { type: "string", enum: ["baseline", "target"], default: "baseline" },
        confidence: { type: "number", minimum: 0, maximum: 1, default: 1 },
        evidence: list$1({ type: "string", minLength: 1 }),
        props: { type: "object", description: "Typed properties of the new node." },
        created_by: str$1
      },
      ["type", "title"]
    ),
    response: object$1({ node_id: str$1, status: str$1, decision: { type: "object" } }, []),
    tool: {
      name: "create_node",
      description: "Create a typed core entity with a title, for example a stub an expectation needs. Use a type from get_model and give evidence and an honest confidence. Search first so you do not duplicate a node; free-form knowledge belongs in remember.",
      readOnly: false,
      destructive: false
    },
    actionClass: "core.write"
  },
  {
    id: "nodes.retire",
    method: "POST",
    path: "/nodes/{id}/retire",
    summary: "Retire a core entity: status deprecated or archived, current edges closed (03 · Retire versus delete).",
    pathParams: { id: nodeId$1 },
    body: object$1({ status: { type: "string", enum: ["deprecated", "archived"], default: "deprecated" } }, []),
    response: object$1({ id: str$1, status: str$1, closed_edges: list$1(str$1), decision: { type: "object" } }, []),
    tool: {
      name: "retire_node",
      description: "Retire a core entity that no longer exists or applies: its status becomes deprecated (default) or archived and its current edges are closed. Nothing is deleted. Run impact first to see what depends on it.",
      readOnly: false
    },
    actionClass: "node.retire"
  },
  {
    id: "ingest.folders.graduate",
    method: "POST",
    path: "/ingest/folders/graduate",
    summary: "Graduate a vault folder to enforced validation once its coverage meets ingest.coverage_target (FEAT-030), or undo that. A dry run by default: it answers the validation.enforced_folders diff and writes nothing. Users only.",
    body: object$1(
      {
        folder: { type: "string", minLength: 1, description: "Vault folder, relative to the vault root." },
        dry_run: { type: "boolean", default: true, description: "Answer the settings diff without writing." },
        undo: { type: "boolean", default: false, description: "Remove the folder from enforced validation instead." }
      },
      ["folder"]
    ),
    response: object$1(
      {
        folder: str$1,
        dry_run: { type: "boolean" },
        undo: { type: "boolean" },
        diff: { ...list$1(str$1), description: "Lines of the workspace.yaml change to validation.enforced_folders." },
        enforced_folders: { ...list$1(str$1), description: "The setting after the change." },
        coverage: { type: ["number", "null"] }
      },
      ["folder", "dry_run", "undo", "diff", "enforced_folders", "coverage"]
    )
  },
  {
    id: "viewpoints.list",
    method: "GET",
    path: "/viewpoints",
    summary: "List the saved viewpoints in model/viewpoints/ (03 · Viewpoint definition).",
    response: object$1({ viewpoints: list$1(VIEWPOINT) }),
    tool: {
      name: "list_viewpoints",
      description: "List saved viewpoints: each answers one stakeholder question with a scope and a layout. Look here first for a viewpoint that fits a stakeholder question before building an answer by hand.",
      readOnly: true
    }
  },
  {
    id: "viewpoints.get",
    method: "GET",
    path: "/viewpoints/{id}",
    summary: "Read one saved viewpoint.",
    pathParams: { id: viewpointId },
    response: object$1({ viewpoint: VIEWPOINT }),
    tool: { name: "get_viewpoint", description: "Read one saved viewpoint: its question, scope, layout, grouping and measure.", readOnly: true }
  },
  {
    id: "viewpoints.save",
    method: "PUT",
    path: "/viewpoints/{id}",
    summary: "Create or replace a viewpoint file after validating it against the model. Changes no node, edge or type.",
    pathParams: { id: viewpointId },
    body: object$1({ viewpoint: VIEWPOINT }),
    response: object$1({ viewpoint: VIEWPOINT, created: { type: "boolean" }, status: str$1, decision: { type: "object" } }, []),
    tool: {
      name: "save_viewpoint",
      description: "Save a viewpoint that answers a stakeholder question so the next person can reuse it: a title, the question, a scope (domains, types, relations, depth 1-5, state, layer) and a layout (tree, list, graph, diagram, matrix, heatmap). Types and relations must come from get_model. Do not draw: diagram positions are the user's.",
      readOnly: false,
      destructive: false
    },
    actionClass: "viewpoint.change"
  },
  {
    id: "viewpoints.delete",
    method: "DELETE",
    path: "/viewpoints/{id}",
    summary: "Delete a viewpoint file. Changes no node, edge or type.",
    pathParams: { id: viewpointId },
    response: object$1({ id: str$1, deleted: { type: "boolean" }, status: str$1, decision: { type: "object" } }, []),
    tool: { name: "delete_viewpoint", description: "Delete a saved viewpoint that no longer answers a question. The graph is not changed.", readOnly: false },
    actionClass: "viewpoint.change"
  },
  {
    id: "viewpoints.run",
    method: "POST",
    path: "/viewpoints/{id}/run",
    summary: "Run a viewpoint: the entities in its scope, the nodes its relations reach within depth, and the edges between them.",
    pathParams: { id: viewpointId },
    body: object$1({}, []),
    response: object$1(
      {
        nodes: list$1(object$1({ id: str$1, title: str$1, type: str$1, type_label: { type: ["string", "null"] }, domain: { type: ["string", "null"] }, state: { type: ["string", "null"] }, layer: str$1, status: { type: ["string", "null"] }, props: { type: "object" }, in_scope: { type: "boolean" } })),
        edges: list$1(object$1({ id: str$1, type: str$1, from: str$1, to: str$1, state: { type: ["string", "null"] }, layer: str$1, confidence: { type: ["number", "null"] } })),
        truncated: { type: "boolean" }
      },
      ["nodes", "edges"]
    ),
    tool: {
      name: "run_viewpoint",
      description: "Run a saved viewpoint and get the nodes and edges that answer its question. Cite the node IDs in your answer.",
      readOnly: true
    },
    readOnly: true
  }
];
const str = { type: "string" };
const nullableStr = { type: ["string", "null"] };
const nullableNum = { type: ["number", "null"] };
const bool = { type: "boolean" };
const anyObject = { type: "object" };
const kind = { type: "string", enum: ["entity", "note", "source"] };
const layer = { type: "string", enum: ["core", "working"] };
const state = { type: ["string", "null"], enum: ["baseline", "target", null] };
const nodeId = { type: "string", minLength: 1, description: "A node ID, for example a prefixed entity ID or NOTE-…" };
const includeWorking = { type: "boolean", default: false, description: "Also return working-layer items." };
const includeTarget = { type: "boolean", default: false, description: "Also return target-state nodes and edges." };
const object = (properties, required = Object.keys(properties), extra = {}) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
  ...extra
});
const list = (items) => ({ type: "array", items });
const NODE = object(
  {
    id: str,
    kind,
    layer,
    type: str,
    type_label: nullableStr,
    domain: nullableStr,
    state,
    title: str,
    summary: nullableStr,
    aliases: list(str),
    confidence: nullableNum,
    status: nullableStr,
    evidence: list(str),
    created_by: nullableStr,
    created_at: nullableStr,
    last_modified: nullableStr,
    last_seen: nullableStr,
    use_count: { type: "integer" },
    priority: nullableNum,
    props: anyObject
  },
  void 0
);
const NODE_REF = object({ id: str, kind, layer, type: str, title: str, domain: nullableStr });
const SEARCH_HIT = object(
  {
    id: str,
    kind,
    layer,
    type: str,
    type_label: nullableStr,
    domain: nullableStr,
    state,
    title: str,
    summary: nullableStr,
    confidence: nullableNum,
    flagged: bool,
    path: str,
    matched_by: list({ type: "string", enum: ["text", "vector"] }),
    fused_score: { type: "number" },
    priority: { type: "number" },
    rank: { type: "number" }
  },
  ["id", "kind", "layer", "type", "type_label", "domain", "state", "title", "summary", "confidence", "flagged", "matched_by", "fused_score", "priority", "rank"]
);
const FINDING = { type: "object", required: ["severity", "file", "item", "rule", "message"] };
const CHUNK_HIT = object(
  {
    id: str,
    node_id: str,
    path: str,
    title: str,
    heading_path: list(str),
    text_ref: str,
    entity_ids: list(str),
    matched_by: list({ type: "string", enum: ["text", "vector"] }),
    fused_score: { type: "number" },
    priority: { type: "number" },
    rank: { type: "number" }
  },
  ["id", "node_id", "title", "heading_path", "text_ref", "entity_ids", "matched_by", "fused_score", "priority", "rank"]
);
const INGEST_REPORT = {
  type: "object",
  required: ["mode", "full", "added", "updated", "renamed", "archived", "needs_text", "relinked", "unlinked", "entities_created", "edges_added", "edges_closed", "chunks", "embedded", "findings"],
  properties: {
    mode: { type: "string", enum: ["git", "hash"] },
    full: bool,
    added: list(str),
    updated: list(str),
    renamed: list(object({ from: str, to: str })),
    archived: list(str),
    needs_text: list(str),
    relinked: list(str),
    unlinked: list(str),
    entities_created: list(str),
    edges_added: { type: "integer" },
    edges_closed: { type: "integer" },
    chunks: { type: "integer" },
    embedded: bool,
    findings: list(object({ path: str, severity: { type: "string", enum: ["error", "warning"] }, rule: str, message: str }))
  }
};
const confidence = { type: "number", minimum: 0, maximum: 1 };
const evidence = { ...list({ type: "string", minLength: 1 }), description: "References that justify it: vault file paths, source locators or session IDs." };
const QUEUED_FIELDS = {
  status: { type: "string", enum: ["queued"] },
  decision: object({ class: str, level: str, reason: str })
};
const EDGE_RESULT = object(
  {
    outcome: { type: "string", enum: ["add", "update", "supersede", "ignore", "dropped", "refused"] },
    edge_id: str,
    queued: bool,
    superseded: list(str),
    pending_supersede: str,
    finding: object({ severity: { type: "string", enum: ["warning", "error"] }, rule: str, message: str }),
    reason: str,
    ...QUEUED_FIELDS
  },
  []
);
const NOTIFICATION_TARGET = object(
  {
    kind: { type: "string", enum: ["node", "note", "file"] },
    id: str,
    path: str
  },
  ["kind"]
);
const NOTIFICATION_ITEM = object({
  id: str,
  title: str,
  detail: str,
  kind: { type: "string", enum: ["notify", "result"] },
  at: str,
  targets: list(NOTIFICATION_TARGET)
});
[
  {
    id: "workspace.get",
    method: "GET",
    path: "/workspace",
    summary: "The active workspace, caid's start time, the API version and the model's counts.",
    response: object({
      name: str,
      path: str,
      started_at: str,
      api_version: { type: "integer" },
      model: object({ domains: { type: "integer" }, types: { type: "integer" }, relations: { type: "integer" }, warnings: { type: "integer" } })
    })
  },
  {
    id: "model.get",
    method: "GET",
    path: "/model",
    summary: "The loaded model: domains, entity types, relations, unmapped relations and findings.",
    response: object({
      domains: list({ type: "object", required: ["id", "root"] }),
      types: list({ type: "object", required: ["name", "prefix", "domain", "label"] }),
      relations: list({ type: "object", required: ["type", "from", "to", "cardinality"] }),
      unmapped: list(str),
      vocabulary: list({ type: "object", required: ["term", "reads_as", "impact", "relations"] }),
      findings: list(FINDING)
    }),
    tool: {
      name: "get_model",
      description: "Get the workspace model: its domains (each with a folder root and optional hierarchy relation), entity types with their domain, ID prefix and label, relations with their vocabulary term, and model findings. Read it before creating or classifying anything.",
      readOnly: true
    }
  },
  {
    id: "search",
    method: "POST",
    path: "/search",
    summary: "Hybrid search over nodes and passages, ranked by fused score, layer weight and priority (FEAT-008, FEAT-013).",
    body: object(
      {
        text: { type: "string", minLength: 1, description: "What to search for, in plain words." },
        kind,
        layer,
        type: { type: "string", description: "Only nodes of this entity type." },
        domain: { type: "string", description: "Only nodes of this domain." },
        folder: { type: "string", description: "Only notes under this vault folder." },
        min_confidence: { type: "number", minimum: 0, maximum: 1 },
        include_working: includeWorking,
        include_target: includeTarget,
        limit: { type: "integer", minimum: 1, maximum: 100, default: 10 }
      },
      ["text"]
    ),
    response: object({ nodes: list(SEARCH_HIT), chunks: list(CHUNK_HIT) }),
    tool: {
      name: "search_context",
      description: "Search the company knowledge graph. Returns the best-matching nodes (entities, notes, sources) with their IDs, type, domain and rank, and the best-matching passages (heading sections of notes) with their note's ID, vault path and line range; cite the IDs in answers. By default only typed core knowledge in its current (baseline) state is searched; set include_working for free-form working memory and include_target for planned state. Filter by domain, type, kind, layer, vault folder or minimum confidence.",
      readOnly: true
    }
  },
  {
    id: "node.get",
    method: "GET",
    path: "/node/{id}",
    summary: "One node with the notes that describe it, its sources and its other edges.",
    pathParams: { id: nodeId },
    query: { include_working: includeWorking, include_target: includeTarget },
    response: object({
      node: NODE,
      notes: list(object({ id: str, title: str, path: nullableStr, role: nullableStr })),
      sources: list(object({ id: str, title: str, source_kind: nullableStr, locator: nullableStr, direction: nullableStr })),
      edges: list(
        object({
          id: str,
          type: str,
          direction: { type: "string", enum: ["out", "in"] },
          layer,
          state,
          confidence: nullableNum,
          flagged: bool,
          status: nullableStr,
          node: NODE_REF
        })
      )
    }),
    tool: {
      name: "get_node",
      description: "Get one node by ID: its columns (type, domain, layer, state, confidence, priority, properties), the notes that describe it with their vault paths, its source links, and its edges to other nodes with the relation type and direction. Use it to follow a search hit or a cited ID.",
      readOnly: true
    }
  },
  {
    id: "graph.query",
    method: "POST",
    path: "/graph/query",
    summary: "Run a read-only named query from the catalog (FEAT-004).",
    body: object({ name: { type: "string", minLength: 1 }, params: anyObject }, ["name"]),
    response: object({ rows: list(anyObject), truncated: { ...bool, description: "True when the query had more than 500 rows; rows holds the first 500." } }, ["rows"]),
    readOnly: true
  },
  {
    id: "edges.set",
    method: "PUT",
    path: "/nodes/{id}/edges",
    summary: "Propose edges from a node; each is reconciled as add, update, supersede or ignore (FEAT-010).",
    pathParams: { id: nodeId },
    body: object({
      edges: list(
        object(
          {
            type: { type: "string", minLength: 1, description: "A catalog relation (or DESCRIBES, HAS_SOURCE) for a core edge; a free-text phrase for a working edge." },
            to: nodeId,
            confidence,
            state: { type: "string", enum: ["baseline", "target"], description: "Core edges only; default baseline." },
            layer: { ...layer, description: "Default core." },
            evidence
          },
          ["type", "to", "confidence"]
        )
      )
    }),
    response: object({ results: list(EDGE_RESULT) }),
    tool: {
      name: "set_edges",
      description: "Add typed relations from a node to other nodes. Use a catalog relation from get_model between types it allows, with a confidence from 0 to 1 and evidence. Below the trusted threshold an edge waits in the review queue; for a one-per-node relation a confident new edge supersedes the current one. Each edge answers its outcome. Free-text relations belong in remember, not here.",
      readOnly: false
    },
    actionClass: "core.write",
    gatesItems: true
  },
  {
    id: "working.remember",
    method: "POST",
    path: "/working",
    summary: "Record free-form knowledge in the working layer, resolved against the core first (FEAT-012).",
    body: object(
      {
        title: { type: "string", minLength: 1 },
        label: { type: "string", description: "A free-form label; preference for agent and user preferences." },
        summary: str,
        evidence,
        relations: list(object({ relation: { type: "string", minLength: 1 }, to: nodeId, confidence }, ["relation", "to"])),
        domain_hint: str,
        created_by: str
      },
      ["title"]
    ),
    response: object(
      {
        outcome: { type: "string", enum: ["core", "working", "created"] },
        node_id: str,
        merge_proposal: object({ into: str, similarity: { type: "number" } }),
        edges: list(EDGE_RESULT),
        ...QUEUED_FIELDS
      },
      []
    ),
    tool: {
      name: "remember",
      description: "Remember something that is not (yet) typed company knowledge: an observation, a loose fact, a preference (label preference), with evidence and optional free-text relations to other node IDs. An exact title or alias match reuses the existing node instead of creating a duplicate. Working memory stays out of default search.",
      readOnly: false,
      destructive: false
    },
    actionClass: "working.write"
  },
  {
    id: "working.promote",
    method: "POST",
    path: "/working/{id}/promote",
    summary: "Promote a working item to a new core node of a type, or merge it into a core node (FEAT-012).",
    pathParams: { id: nodeId },
    body: object(
      {
        type: { type: "string", minLength: 1, description: "The entity type the item becomes." },
        confidence,
        props: { ...anyObject, description: "Typed properties of the new node." },
        merge_into: { ...nodeId, description: "Merge into this core node instead of creating one." },
        created_by: str
      },
      []
    ),
    response: object({ node_id: str, edges: list(EDGE_RESULT), ...QUEUED_FIELDS }, []),
    tool: {
      name: "promote",
      description: "Propose that a working item is a real entity: give its type and your confidence, or merge_into an existing core node it duplicates. By default this waits for the user's review and answers queued.",
      readOnly: false
    },
    actionClass: "working.promote",
    gatesItems: true
  },
  {
    id: "graph.backup",
    method: "POST",
    path: "/graph/backup",
    summary: "Take a manual graph backup (FEAT-009).",
    body: object({}, []),
    response: object({
      backup: object({ name: str, path: str, created_at: str, trigger: { type: "string", enum: ["daily", "manual"] }, nodes: { type: "integer" }, edges: { type: "integer" }, chunks: { type: "integer" } })
    })
  },
  {
    id: "ingest.run",
    method: "POST",
    path: "/ingest/run",
    summary: "Run the vault change check and ingest what changed; full re-reads every file (FEAT-013).",
    body: object({ full: { type: "boolean", default: false, description: "Re-read every file instead of only the changes." } }, []),
    response: object({ ingest: INGEST_REPORT })
  },
  {
    id: "ingest.last",
    method: "GET",
    path: "/ingest/run",
    summary: "The last ingestion run: its report or its error, and when it finished (FEAT-013).",
    response: object({ ingest: { type: ["object", "null"], required: ["finished_at"] } })
  },
  {
    id: "ingest.decide",
    method: "POST",
    path: "/ingest/items/{id}/decide",
    summary: "Ignore one ingest item. A user call sets props.ignored on the generic note. An agent call is queued (FEAT-021).",
    pathParams: { id: nodeId },
    body: object(
      {
        decision: {
          type: "string",
          enum: ["ignore"],
          description: "Ignore this note. Confirm, reject, merge and reassign are not accepted yet."
        }
      },
      ["decision"]
    ),
    response: object({ id: str, ignored: bool, ...QUEUED_FIELDS }, []),
    tool: {
      name: "decide_ingest_item",
      description: "Ignore one note. A user call sets props.ignored to true on the generic note. An agent call is queued and leaves that mark unchanged. Confirm, reject, merge and reassign are not accepted yet.",
      readOnly: false
    },
    actionClass: "review.decide",
    agentHold: "An agent ignore waits until 01 names a class for it."
  },
  {
    id: "notifications.list",
    method: "GET",
    path: "/notifications",
    summary: "List notifications: results of work done after a decision and notify-level actions.",
    response: object({ items: list(NOTIFICATION_ITEM) })
  },
  ...feat022Operations,
  ...feat023Operations,
  ...feat026Operations,
  ...feat027Operations,
  ...feat029Operations,
  ...feat049Operations,
  ...healthOperations,
  ...studioOperations
];
require("node:path").join(__dirname, "../../cli/main.ts");
const START_TIMEOUT_MS = 6e4;
class ClientError extends Error {
  code;
  constructor(code, message) {
    super(message);
    this.name = "ClientError";
    this.code = code;
  }
}
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}
function readSessionRecord(workspace) {
  try {
    const s = JSON.parse(node_fs.readFileSync(node_path.join(workspace, ".state", "caid.json"), "utf8"));
    if (typeof s.pid !== "number" || typeof s.port !== "number" || typeof s.token !== "string") return void 0;
    if (!Number.isInteger(s.pid) || s.pid <= 0) return void 0;
    if (s.token.trim() === "" || /\s/.test(s.token)) return void 0;
    if (!Number.isInteger(s.port) || s.port < 1 || s.port > 65535) return void 0;
    return { pid: s.pid, port: s.port, token: s.token };
  } catch {
    return void 0;
  }
}
function readSession(workspace) {
  const s = readSessionRecord(workspace);
  return s && alive(s.pid) ? s : void 0;
}
function lockHolder(workspace) {
  try {
    const { pid } = JSON.parse(node_fs.readFileSync(node_path.join(workspace, ".state", "db.lock"), "utf8"));
    return typeof pid === "number" && alive(pid) ? pid : void 0;
  } catch {
    return void 0;
  }
}
async function startDetachedCaid(workspace, launch, timeoutMs = START_TIMEOUT_MS) {
  const root = node_path.resolve(workspace);
  const logDir = node_path.join(root, ".state", "logs");
  node_fs.mkdirSync(logDir, { recursive: true });
  const logFile = node_path.join(logDir, "caid.log");
  const fd = node_fs.openSync(logFile, "a");
  let exited;
  try {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = node_child_process.spawn(launch.command, launch.args, { detached: true, stdio: ["ignore", fd, fd], windowsHide: true, env });
    child.once("exit", (code) => exited = code);
    child.unref();
  } finally {
    node_fs.closeSync(fd);
  }
  const deadline = Date.now() + timeoutMs;
  for (; ; ) {
    const s = readSession(root);
    if (s) return s;
    const holder = lockHolder(root);
    if (exited !== void 0 && holder === void 0) {
      const last = node_fs.readFileSync(logFile, "utf8").trim().split(/\r?\n/).pop() ?? "";
      throw new ClientError("caid-start-failed", `caid did not start on ${root}: ${last || `exit code ${exited}`} (log: ${logFile}).`);
    }
    if (Date.now() > deadline) {
      const held2 = exited !== void 0 && holder !== void 0 ? `; process ${holder} holds the database but wrote no session file` : "";
      throw new ClientError("caid-start-failed", `caid did not start on ${root} within ${timeoutMs / 1e3} s${held2} (log: ${logFile}).`);
    }
    await new Promise((ok) => setTimeout(ok, 200));
  }
}
const STUDIO_ONLY_SETTINGS = /* @__PURE__ */ new Set(["cai.autoStart", "cai.workspace.path"]);
function snake(segment) {
  return segment.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}
function yamlPath(key) {
  if (!key.startsWith("cai.") || STUDIO_ONLY_SETTINGS.has(key)) return void 0;
  const parts = key.slice("cai.".length).split(".");
  if (parts[0] === "autonomy" && parts.length > 1) return ["autonomy", parts.slice(1).join(".")];
  return parts.map(snake);
}
function applySettingChanges(text2, changes) {
  const doc = distExports.parseDocument(text2);
  if (doc.errors.length > 0) throw new Error(`workspace.yaml cannot be parsed: ${doc.errors[0]?.message}`);
  for (const change2 of changes) {
    const path = yamlPath(change2.key);
    if (!path) continue;
    if (change2.value === void 0) {
      if (doc.hasIn(path)) doc.deleteIn(path);
      pruneEmpty(doc, path.slice(0, -1));
    } else {
      doc.setIn(path, change2.value);
    }
  }
  return doc.toString();
}
function pruneEmpty(doc, path) {
  for (let depth = path.length; depth > 0; depth--) {
    const parent = path.slice(0, depth);
    const node2 = doc.getIn(parent, true);
    if (!distExports.isMap(node2) || node2.items.length > 0) return;
    doc.deleteIn(parent);
  }
}
function configuredWorkspace(setting, firstFolder) {
  if (typeof setting !== "string" || setting.trim() === "") return void 0;
  const path = setting.trim();
  if (node_path.isAbsolute(path)) return node_path.resolve(path);
  return firstFolder ? node_path.resolve(firstFolder, path) : void 0;
}
function syncedKeys(context) {
  const configuration = context.extension?.packageJSON?.contributes?.configuration;
  const groups = Array.isArray(configuration) ? configuration : configuration ? [configuration] : [];
  return groups.flatMap((group) => Object.keys(group.properties ?? {})).filter((key) => yamlPath(key) !== void 0);
}
function studioWorkspace() {
  const folders = (vscode__namespace.workspace.workspaceFolders ?? []).map((folder2) => folder2.uri.fsPath);
  const configured = configuredWorkspace(vscode__namespace.workspace.getConfiguration("cai").get("workspace.path"), folders[0]);
  if (configured && node_fs.existsSync(node_path.join(configured, "workspace.yaml"))) return configured;
  return selectWorkspaceRoot(folders, activeEditorPath());
}
function explicitValue(key) {
  const info = vscode__namespace.workspace.getConfiguration().inspect(key);
  return info?.workspaceFolderValue ?? info?.workspaceValue ?? info?.globalValue;
}
function registerSettingsSync(context) {
  if (typeof vscode__namespace.workspace.onDidChangeConfiguration !== "function") return;
  const keys = syncedKeys(context);
  context.subscriptions.push(
    vscode__namespace.workspace.onDidChangeConfiguration((event) => {
      const changed = keys.filter((key) => event.affectsConfiguration(key));
      if (changed.length === 0) return;
      void writeSettings(changed.map((key) => ({ key, value: explicitValue(key) })));
    })
  );
}
async function writeSettings(changes) {
  if (!vscode__namespace.workspace.isTrusted) return;
  const workspace = studioWorkspace();
  if (!workspace) return;
  const file = node_path.join(workspace, "workspace.yaml");
  let before;
  let after;
  try {
    before = node_fs.readFileSync(file, "utf8");
    after = applySettingChanges(before, changes);
  } catch (error) {
    void vscode__namespace.window.showWarningMessage(`CAI could not save the setting to workspace.yaml: ${error.message}`);
    return;
  }
  if (after === before) return;
  const names = changes.map((change2) => change2.key).join(", ");
  for (; ; ) {
    const picked = await vscode__namespace.window.showInformationMessage(
      `Save ${names} to workspace.yaml?`,
      "Save",
      "Show diff"
    );
    if (picked === "Show diff") {
      await showDiff(file, after);
      continue;
    }
    if (picked !== "Save") return;
    break;
  }
  try {
    if (node_fs.readFileSync(file, "utf8") !== before) throw new Error("the file changed since the diff was made. Change the setting again.");
    node_fs.writeFileSync(file, after);
  } catch (error) {
    void vscode__namespace.window.showWarningMessage(`CAI could not save the setting to workspace.yaml: ${error.message}`);
    return;
  }
  const next = await vscode__namespace.window.showInformationMessage(
    "CAI saved workspace.yaml. Restart caid to apply it. Reset the setting to undo.",
    "Service actions"
  );
  if (next) await vscode__namespace.commands.executeCommand(SERVICE_COMMAND);
}
async function showDiff(file, proposed) {
  const dir = node_fs.mkdtempSync(node_path.join(node_os.tmpdir(), "cai-settings-"));
  const preview = node_path.join(dir, "workspace.yaml");
  node_fs.writeFileSync(preview, proposed);
  await vscode__namespace.commands.executeCommand(
    "vscode.diff",
    vscode__namespace.Uri.file(file),
    vscode__namespace.Uri.file(preview),
    "workspace.yaml ↔ proposed"
  );
}
function registerLifecycle(context, onStarted) {
  context.subscriptions.push(
    vscode__namespace.commands.registerCommand(SERVICE_COMMAND, () => {
      void openActions(context, onStarted);
    })
  );
  if (vscode__namespace.workspace.isTrusted) {
    const timer = setTimeout(() => {
      void runAutoStart(context, onStarted);
    }, 0);
    if (typeof timer === "object" && timer !== null && "unref" in timer) timer.unref();
    context.subscriptions.push({ dispose: () => clearTimeout(timer) });
    return;
  }
  const grant = vscode__namespace.workspace.onDidGrantWorkspaceTrust;
  if (grant) {
    context.subscriptions.push(
      grant(() => {
        void runAutoStart(context, onStarted);
      })
    );
  }
}
async function runAutoStart(context, onStarted) {
  try {
    if (!vscode__namespace.workspace.isTrusted) return;
    const autoStart = autoStartEnabled(vscode__namespace.workspace.getConfiguration("cai").get("autoStart"));
    if (!autoStart) return;
    const workspace = currentWorkspace(context);
    if (!workspace) return;
    const livePid = readSession$1(workspace) !== void 0;
    if (livePid) return;
    const foreign = await foreignPath(workspace);
    if (autoStartDecision({ trusted: true, autoStart, workspace, livePid, foreign: foreign !== void 0 }) === "skip") {
      return;
    }
    await startWorkspace(context, workspace);
    refreshHost(context);
    onStarted?.();
  } catch {
  }
}
async function openActions(context, onStarted) {
  const workspace = currentWorkspace(context);
  const foreign = latestHostReport(context)?.foreignWorkspace ?? (workspace ? await foreignPath(workspace) : void 0);
  const items = serviceActionItems(Boolean(foreign)).map((action) => ({
    label: serviceActionLabel(action),
    action
  }));
  const picked = await vscode__namespace.window.showQuickPick(items, { placeHolder: "CAI service actions" });
  if (!picked) return;
  try {
    await handleServiceAction(picked.action, {
      trusted: vscode__namespace.workspace.isTrusted,
      workspace,
      foreignWorkspace: foreign,
      livePid: workspace ? readSession$1(workspace) !== void 0 : false,
      stop: stopWorkspace,
      start: async (folder2) => {
        await startWorkspace(context, folder2);
        onStarted?.();
      },
      problems: async () => {
        await vscode__namespace.commands.executeCommand(PROBLEMS_COMMAND);
      },
      warn: (message) => {
        void vscode__namespace.window.showInformationMessage(message);
      }
    });
  } finally {
    refreshHost(context);
  }
}
function currentWorkspace(context) {
  const reported = latestHostReport(context)?.workspace;
  if (reported) return reported;
  return studioWorkspace();
}
async function foreignPath(workspace) {
  const port = readCaidPort(workspace);
  if (port === void 0) return void 0;
  return (await foreignWorkspace(workspace, port))?.path;
}
async function startWorkspace(context, workspace) {
  try {
    await startDetachedCaid(workspace, serveLaunch(context.extensionUri.fsPath, workspace));
    clearLiveWorkspaceCache();
    resetPanelSessions();
    clearProcessCommandsCache();
  } catch {
    void vscode__namespace.window.showInformationMessage("caid did not start. Read .state/logs/caid.log in the workspace.");
  }
}
async function stopWorkspace(workspace) {
  const result = await stopManagedCaid(workspace);
  clearLiveWorkspaceCache();
  resetPanelSessions();
  clearProcessCommandsCache();
  return result !== "alive";
}
function mcpApi(host) {
  const vendor = host;
  if (!vendor.lm || !vendor.McpStdioServerDefinition) {
    return void 0;
  }
  return { api: vendor.lm, Stdio: vendor.McpStdioServerDefinition };
}
function registerMcp(context) {
  const found = mcpApi(vscode__namespace);
  if (!found) {
    return;
  }
  if (vscode__namespace.workspace.isTrusted) {
    provide(context, found);
    return;
  }
  const grant = vscode__namespace.workspace.onDidGrantWorkspaceTrust;
  if (grant) {
    context.subscriptions.push(grant(() => provide(context, found)));
  }
}
function provide(context, { api, Stdio }) {
  context.subscriptions.push(
    api.registerMcpServerDefinitionProvider("cai", {
      provideMcpServerDefinitions() {
        if (!vscode__namespace.workspace.isTrusted) return [];
        const folders = (vscode__namespace.workspace.workspaceFolders ?? []).map((folder2) => folder2.uri.fsPath);
        const workspace = selectWorkspaceRoot(folders, activeEditorPath());
        const launch = mcpLaunch(context.extensionUri.fsPath, workspace);
        return [new Stdio("CAI", launch.command, launch.args)];
      }
    })
  );
}
const bars = /* @__PURE__ */ new WeakSet();
function registerStatusBar(context) {
  if (bars.has(context)) return;
  bars.add(context);
  const item = vscode__namespace.window.createStatusBarItem("cai.status", vscode__namespace.StatusBarAlignment.Left, 100);
  item.name = "CAI";
  item.command = SERVICE_COMMAND;
  context.subscriptions.push(item);
  item.show();
  registerDiagnostics(context);
  bindHost(context, (report) => applyStatus(item, report));
}
function applyStatus(item, report) {
  item.text = report.text;
  item.tooltip = report.tooltip;
  item.accessibilityInformation = { label: report.text };
}
const cardAcquirer = {
  title: "Card acquirer",
  note_kind: "application",
  status: "active",
  summary: "Card acquirer for checkout payments",
  entity_id: "XYZ-a1b2c3d4-e5f6",
  related_entity_ids: ["ABC-b2c3d4e5-f6a7"],
  source_refs: ["https://example.test/notes/card-acquirer"]
};
const billingEngine = {
  title: "Billing engine",
  note_kind: "application",
  status: "active",
  summary: "Ledger for card and bank-transfer payments",
  entity_id: "BIL-0233a1b2-e5f6",
  related_entity_ids: [],
  source_refs: []
};
const refundHandling = {
  title: "Refund handling",
  note_kind: "capability",
  status: "active",
  summary: "",
  entity_id: "CA-abcdef01-2345",
  related_entity_ids: [],
  source_refs: []
};
const epicNote = {
  title: "Epic 0391",
  note_kind: "epic",
  status: "active",
  summary: "Planned checkout epic",
  entity_id: "EP-c3d4e5f6-a7b8",
  related_entity_ids: [],
  source_refs: []
};
const settlement = {
  title: "Settlement run",
  note_kind: "process",
  status: "active",
  summary: "Nightly settlement run",
  entity_id: "PC-d4e5f6a7-b8c9",
  related_entity_ids: [],
  source_refs: []
};
const ledgerEntry = {
  title: "Ledger entry",
  note_kind: "note",
  status: "active",
  summary: "One ledger posting",
  entity_id: "AP-11111111-2222",
  related_entity_ids: [],
  source_refs: []
};
const fixtureReport = {
  problems: [
    {
      id: "prefix",
      level: "error",
      path: "vault/systems/billing-engine.md",
      field: "entity_id",
      rule: "prefix must match the type: BIL-0233a1b2-e5f6 is not a Record id (XYZ)",
      fixLabel: "Fix prefix",
      diff: [
        { sign: "-", text: "entity_id: BIL-0233a1b2-e5f6" },
        { sign: "+", text: "entity_id: XYZ-f6e5d4c3-b2a1" },
        { sign: "+", text: "aliases: [BIL-0233a1b2-e5f6]" }
      ],
      note: billingEngine
    },
    {
      id: "summary",
      level: "error",
      path: "vault/portfolio/refund-handling.md",
      field: "summary",
      rule: "required field missing",
      fixLabel: "Add missing field",
      diff: [{ sign: "+", text: "summary: Refunds for card and bank-transfer payments" }],
      note: refundHandling
    },
    {
      id: "duplicate",
      level: "error",
      path: "vault/strategy/epic-0391.md",
      field: "entity_id",
      rule: "duplicate id: EP-c3d4e5f6-a7b8 is also declared by vault/strategy/epic-0391-copy.md",
      note: epicNote
    },
    {
      id: "dangling",
      level: "error",
      path: "vault/processes/settlement-run.md",
      field: "entity_id",
      rule: "dangling entity_id: the id names no entity",
      note: settlement
    },
    {
      id: "legacy",
      level: "warning",
      path: "vault/data/ledger-entry.md",
      field: "graph_table",
      rule: "legacy key: the next ingest apply reads it once and removes it",
      note: ledgerEntry
    },
    {
      id: "unknown",
      level: "warning",
      path: "vault/markets/card-acquirer.md",
      field: "owner",
      rule: "unknown key: ownership is a graph relation, not a front matter field",
      note: cardAcquirer
    }
  ]
};
const node = (id) => ({ kind: "node", id });
const viewpoint = (id) => ({ kind: "viewpoint", id });
const healthFixture = {
  checks: [
    {
      id: "note-coverage",
      title: "Note coverage",
      detail: "Share of in-scope notes linked to an entity.",
      score: 88,
      band: "warn",
      count: 2,
      problems: [
        {
          text: "NOTE-c1d2e3f4-a5b1 is not linked, not queued, and not ignored.",
          target: node("NOTE-c1d2e3f4-a5b1")
        },
        {
          text: "NOTE-c1d2e3f4-a5b2 is not linked, not queued, and not ignored.",
          target: node("NOTE-c1d2e3f4-a5b2")
        }
      ]
    },
    {
      id: "front-matter-validity",
      title: "Front matter validity",
      detail: "Share of Tier 1 notes that pass validation.",
      score: 93,
      band: "warn",
      count: 2,
      problems: [
        {
          text: "NOTE-d1e2f3a4-b5c1 fails Tier 1 validation.",
          target: node("NOTE-d1e2f3a4-b5c1")
        },
        {
          text: "NOTE-d1e2f3a4-b5c2 fails Tier 1 validation.",
          target: node("NOTE-d1e2f3a4-b5c2")
        }
      ]
    },
    {
      id: "expectations",
      title: "Expectations",
      detail: "Share of nodes that satisfy one expectation.",
      score: 74,
      band: "ok",
      count: 0,
      problems: []
    },
    {
      id: "question-readiness",
      title: "Question readiness",
      detail: "Share of in-scope nodes that satisfy the covering expectations.",
      score: 62,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "capability-heatmap is below the warn line.",
          target: viewpoint("capability-heatmap")
        }
      ]
    },
    {
      id: "viewpoint-validity",
      title: "Viewpoint validity",
      detail: "Saved viewpoints that name a missing part.",
      score: 80,
      band: "warn",
      count: 2,
      problems: [
        {
          text: "orphan-processes names a missing domain.",
          target: viewpoint("orphan-processes")
        },
        {
          text: "applications-without-capability names a missing measure.",
          target: viewpoint("applications-without-capability")
        }
      ]
    },
    {
      id: "domain-placement",
      title: "Domain placement",
      detail: "Share of notes placed in the matching domain.",
      score: 91,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "NOTE-e1f2a3b4-c5d1 sits under the wrong domain root.",
          target: node("NOTE-e1f2a3b4-c5d1")
        }
      ]
    },
    {
      id: "hierarchy-drift",
      title: "Hierarchy drift",
      detail: "Folders whose nesting differs from the hierarchy.",
      score: 96,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "TM-e1f2a3b4-c5d2 has a folder that differs from the hierarchy.",
          target: node("TM-e1f2a3b4-c5d2")
        }
      ]
    },
    {
      id: "orphan-nodes",
      title: "Orphan nodes",
      detail: "Core entity nodes with no edge to another entity.",
      score: 96,
      band: "ok",
      count: 0,
      problems: []
    },
    {
      id: "dangling-references",
      title: "Dangling references",
      detail: "References that point at nothing.",
      score: 70,
      band: "fail",
      count: 4,
      problems: [
        {
          text: "AP-a1b2c3d4-e5f1 points at a missing entity.",
          target: node("AP-a1b2c3d4-e5f1")
        },
        {
          text: "AP-a1b2c3d4-e5f2 has a connector key that points at nothing.",
          target: node("AP-a1b2c3d4-e5f2")
        },
        {
          text: "NOTE-a1b2c3d4-e5f3 has a related entity that points at nothing.",
          target: node("NOTE-a1b2c3d4-e5f3")
        },
        {
          text: "AP-a1b2c3d4-e5f4 has an entity id that points at nothing.",
          target: node("AP-a1b2c3d4-e5f4")
        }
      ]
    },
    {
      id: "edges-missing-evidence",
      title: "Edges missing evidence",
      detail: "Core edges with an empty evidence list.",
      score: 62,
      band: "fail",
      count: 4,
      problems: [
        {
          text: "AP-b1c2d3e4-f5a1 has an edge with an empty evidence list.",
          target: node("AP-b1c2d3e4-f5a1")
        },
        {
          text: "AP-b1c2d3e4-f5a2 has an edge with an empty evidence list.",
          target: node("AP-b1c2d3e4-f5a2")
        },
        {
          text: "CA-b1c2d3e4-f5a3 has an edge with an empty evidence list.",
          target: node("CA-b1c2d3e4-f5a3")
        },
        {
          text: "PC-b1c2d3e4-f5a4 has an edge with an empty evidence list.",
          target: node("PC-b1c2d3e4-f5a4")
        }
      ]
    },
    {
      id: "unmapped-relations",
      title: "Unmapped relations",
      detail: "Catalog relations with no vocabulary term.",
      score: 90,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "AP-a2b3c4d5-e6f4 has a relation with no vocabulary term.",
          target: node("AP-a2b3c4d5-e6f4")
        }
      ]
    },
    {
      id: "low-confidence-edges",
      title: "Low-confidence edges",
      detail: "Share of core edges below the trusted score.",
      score: 82,
      band: "ok",
      count: 0,
      problems: []
    },
    {
      id: "cardinality-conflicts",
      title: "Cardinality conflicts",
      detail: "Nodes with two current edges where cardinality is one.",
      score: 88,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "AP-a2b3c4d5-e6f3 has two current edges of a one-cardinality relation.",
          target: node("AP-a2b3c4d5-e6f3")
        }
      ]
    },
    {
      id: "staleness",
      title: "Staleness",
      detail: "Core notes not modified within the limit.",
      score: 88,
      band: "warn",
      count: 2,
      label: "not modified",
      problems: [
        {
          text: "NOTE-f1a2b3c4-d5e1 not modified since 2026-08-01.",
          target: node("NOTE-f1a2b3c4-d5e1")
        },
        {
          text: "NOTE-f1a2b3c4-d5e2 not modified since 2026-07-12.",
          target: node("NOTE-f1a2b3c4-d5e2")
        }
      ]
    },
    {
      id: "source-freshness",
      title: "Source freshness",
      detail: "Time since the last successful sync.",
      score: 70,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "SRC-f1a2b3c4-d5e3 last synced 2 days ago.",
          target: node("SRC-f1a2b3c4-d5e3")
        }
      ]
    },
    {
      id: "source-link-integrity",
      title: "Source link integrity",
      detail: "Linked sources that disappeared.",
      score: 94,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "SRC-a2b3c4d5-e6f1 disappeared.",
          target: node("SRC-a2b3c4d5-e6f1")
        }
      ]
    },
    {
      id: "duplicate-detection",
      title: "Duplicate detection",
      detail: "Core entity pairs with high similarity.",
      score: 94,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "AP-a2b3c4d5-e6f2 matches another node of the same type.",
          target: node("AP-a2b3c4d5-e6f2")
        }
      ]
    },
    {
      id: "working-duplicates",
      title: "Working duplicates",
      detail: "Working nodes that match a core node.",
      score: 92,
      band: "ok",
      count: 0,
      problems: []
    },
    {
      id: "promotion-backlog",
      title: "Promotion backlog",
      detail: "Candidates that wait in the review queue.",
      score: 85,
      band: "ok",
      count: 0,
      problems: []
    },
    {
      id: "inbox-age",
      title: "Inbox age",
      detail: "Files in a watched folder with no decision.",
      score: 80,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "NOTE-a2b3c4d5-e6f5 has no decision and is older than 7 days.",
          target: node("NOTE-a2b3c4d5-e6f5")
        }
      ]
    },
    {
      id: "projection-in-sync",
      title: "Projection in sync",
      detail: "Generic rows that match the typed tables.",
      score: 100,
      band: "ok",
      count: 0,
      problems: []
    }
  ]
};
function overallScore(checks) {
  if (checks.length === 0) return 0;
  const sum = checks.reduce((total, check) => total + check.score, 0);
  return Math.round(sum / checks.length);
}
const CORE_ID = "XYZ-a1b2c3d4-e5f6";
const FIXTURE_FILES = [
  {
    id: "TO BE SORTED/touched-session.md",
    name: "touched-session.md",
    path: "TO BE SORTED/touched-session.md",
    sourceLabel: "Meeting note",
    domain: "systems",
    domainTitle: "Systems and applications",
    type: "Application",
    folder: "vault/systems/ledger-service/meetings/",
    link: CORE_ID,
    method: "content",
    confidence: 0.55,
    touched: true,
    noteId: null,
    frontMatter: ["title: Session note", `entity_id: ${CORE_ID}`],
    extracted: [
      {
        kind: "Decision",
        text: "Use gRPC for new ledger APIs",
        confidence: 0.78,
        destination: "review queue"
      }
    ],
    evidence: [{ ref: "line 4", text: "Agreed: all new ledger calls go over gRPC." }]
  },
  {
    id: "TO BE SORTED/payments-sync.md",
    name: "payments-sync.md",
    path: "TO BE SORTED/payments-sync.md",
    sourceLabel: "Meeting note",
    domain: "systems",
    domainTitle: "Systems and applications",
    type: "Application",
    folder: "vault/systems/applications/",
    link: "APP-b2c3d4e5-f6a7",
    method: "content",
    confidence: 0.88,
    touched: false,
    noteId: null,
    frontMatter: ["title: Payments sync", "entity_id: APP-b2c3d4e5-f6a7"],
    extracted: [
      {
        kind: "Edge",
        text: "Payments Gateway DEPENDS_ON Ledger Service",
        confidence: 0.82,
        destination: "review queue"
      }
    ],
    evidence: [{ ref: "line 9", text: "Gateway keeps the synchronous reserve call." }]
  },
  {
    id: "TO BE SORTED/acquirer-renewal.md",
    name: "acquirer-renewal.md",
    path: "TO BE SORTED/acquirer-renewal.md",
    sourceLabel: "Email",
    domain: "markets",
    domainTitle: "Customers and markets",
    type: "Customer",
    folder: "vault/markets/correspondence/",
    link: "MEM-c3d4e5f6-a7b8",
    method: "content",
    confidence: 0.7,
    touched: false,
    noteId: null,
    frontMatter: ["title: Acquirer renewal", "entity_id: MEM-c3d4e5f6-a7b8"],
    extracted: [
      {
        kind: "Update",
        text: "Renewal date moved to 15 March",
        confidence: 0.7,
        destination: "working memory"
      }
    ],
    evidence: [{ ref: "subject", text: "Acquirer contract renewal" }]
  },
  {
    id: "TO BE SORTED/q1-roadmap-ideas.md",
    name: "q1-roadmap-ideas.md",
    path: "TO BE SORTED/q1-roadmap-ideas.md",
    sourceLabel: "Idea",
    domain: "strategy",
    domainTitle: "Strategy and governance",
    type: "Goal",
    folder: "vault/TO BE SORTED/",
    link: "PRC-d4e5f6a7-b8c9",
    method: "content",
    confidence: 0.35,
    touched: false,
    noteId: null,
    frontMatter: ["title: Roadmap ideas"],
    extracted: [
      {
        kind: "Idea",
        text: "Merge the notification services",
        confidence: 0.43,
        destination: "working memory"
      }
    ],
    evidence: [{ ref: "content", text: "The note lists ideas and names no entity." }]
  }
];
const FIXTURE_NOTIFICATIONS = [
  {
    id: "NT-0142",
    title: "Inbox classification reported",
    detail: "Classification reported vault/TO BE SORTED/digital-channels-team-page.md as Team. The action ran at notify. No review item was opened.",
    kind: "notify",
    when: "today 09:41",
    at: "2026-11-25T09:41:00",
    targets: [{ kind: "file", path: "vault/TO BE SORTED/digital-channels-team-page.md" }]
  },
  {
    id: "NT-0141",
    title: "Edge written after accept",
    detail: "The graph stored DEPENDS_ON from AP-0017a1b2-c3d4 to AP-0021e5f6-a7b8. The confidence is 0.82. Note NOTE-9f0e1d2c-3b4a records the gateway. File vault/systems/payments-gateway.md was not edited.",
    kind: "result",
    when: "today 09:12",
    at: "2026-11-25T09:12:00",
    targets: [
      { kind: "node", id: "AP-0017a1b2-c3d4" },
      { kind: "node", id: "AP-0021e5f6-a7b8" },
      { kind: "note", id: "NOTE-9f0e1d2c-3b4a" }
    ]
  },
  {
    id: "NT-0138",
    title: "Session sync finished",
    detail: "Session sync updated MEM-0142c3d4-e5f6. Session sync updated MEM-0151a2b3-c4d5. The run reported the result. Revert uses the Git commit from that run.",
    kind: "notify",
    when: "yesterday 18:02",
    at: "2026-11-24T18:02:00",
    targets: [
      { kind: "node", id: "MEM-0142c3d4-e5f6" },
      { kind: "node", id: "MEM-0151a2b3-c4d5" }
    ]
  },
  {
    id: "NT-0133",
    title: "Viewpoint saved by an agent",
    detail: "An agent saved model/viewpoints/capability-heatmap.yaml. The depth changed from 1 to 2. The file is already written.",
    kind: "notify",
    when: "yesterday 17:22",
    at: "2026-11-24T17:22:00",
    targets: [{ kind: "file", path: "model/viewpoints/capability-heatmap.yaml" }]
  },
  {
    id: "NT-0128",
    title: "Batch batch-0409 applied",
    detail: "The platform applied batch batch-0409. The batch moved 4 files under vault/systems. Items that still wait stay in the review queue.",
    kind: "result",
    when: "9 Nov 08:06",
    at: "2026-11-09T08:06:00",
    targets: [{ kind: "file", path: "vault/systems" }]
  }
];
const FIXTURE_ITEMS$1 = [
  {
    id: "edge:EDG-a1b2c3d4-e5f6",
    kind: "edge",
    target_id: "EDG-a1b2c3d4-e5f6",
    confidence: 0.58,
    evidence: ["vault/systems/payments-gateway.md: The gateway calls the ledger."],
    cross_domain: true,
    title: "XYZ-a1b2c3d4-e5f6 DEPENDS_ON SRV-b2c3d4e5-f6a7",
    path: null,
    proposal: {
      type: "DEPENDS_ON",
      from: "XYZ-a1b2c3d4-e5f6",
      to: "SRV-b2c3d4e5-f6a7",
      domain: "systems"
    }
  },
  {
    id: "edge:EDG-c3d4e5f6-a7b8",
    kind: "edge",
    target_id: "EDG-c3d4e5f6-a7b8",
    confidence: 0.66,
    evidence: ["vault/systems/billing-engine.md: The host is the new cluster."],
    cross_domain: false,
    title: "Billing engine HOSTED_ON APP-c3d4e5f6-a7b8",
    path: null,
    proposal: {
      type: "HOSTED_ON",
      from: "APP-d4e5f6a7-b8c9",
      to: "APP-c3d4e5f6-a7b8",
      supersedes: "EDG-d4e5f6a7-b8c9",
      domain: "systems"
    }
  },
  {
    id: "note:NOTE-e5f6a7b8-c9d0",
    kind: "unlinked_note",
    target_id: "NOTE-e5f6a7b8-c9d0",
    confidence: null,
    evidence: ["inbox/loose-note.md: The note names no entity."],
    cross_domain: false,
    title: "Loose note",
    path: "inbox/loose-note.md",
    proposal: { domain: "systems" }
  },
  {
    id: "unclassified:NOTE-f6a7b8c9-d0e1",
    kind: "unclassified",
    target_id: "NOTE-f6a7b8c9-d0e1",
    confidence: 0.35,
    evidence: ["inbox/q1-roadmap-ideas.md: The note has no domain above the floor."],
    cross_domain: false,
    title: "Roadmap ideas",
    path: "inbox/q1-roadmap-ideas.md",
    proposal: { domain: "strategy" }
  },
  {
    id: "ambiguous:NOTE-a7b8c9d0-e1f2",
    kind: "ambiguous",
    target_id: "NOTE-a7b8c9d0-e1f2",
    confidence: 0.62,
    evidence: ["inbox/chargeback.md: The text fits a process and a capability."],
    cross_domain: false,
    title: "Chargeback workflow",
    path: "inbox/chargeback.md",
    proposal: {
      domain: "processes",
      type: "Process",
      confidence: 0.62,
      candidates: [
        { domain: "processes", confidence: 0.62 },
        { domain: "portfolio", confidence: 0.38 }
      ]
    }
  },
  {
    id: "promotion:MEM-b8c9d0e1-f2a3",
    kind: "promotion",
    target_id: "MEM-b8c9d0e1-f2a3",
    confidence: 0.71,
    evidence: ["vault/processes/settlement-run.md: Settlement runs at 02:00."],
    cross_domain: false,
    title: "Settlement runs nightly",
    path: null,
    proposal: { type: "ProcessStep", confidence: 0.71, domain: "processes", by: "session recorder" }
  },
  {
    id: "merge:MEM-c9d0e1f2-a3b4",
    kind: "merge",
    target_id: "MEM-c9d0e1f2-a3b4",
    confidence: 0.93,
    evidence: ["APP-d0e1f2a3-b4c5: Customer portal already exists."],
    cross_domain: false,
    title: "Client portal matches APP-d0e1f2a3-b4c5",
    path: null,
    proposal: { into: "APP-d0e1f2a3-b4c5", similarity: 0.93, domain: "systems", by: "resolver" }
  },
  {
    id: "model:MEM-e1f2a3b4-c5d6",
    kind: "model_proposal",
    target_id: "MEM-e1f2a3b4-c5d6",
    confidence: 0.72,
    evidence: ["vault/markets/acquirer-onboarding.md: Four notes fit no type."],
    cross_domain: false,
    title: "New type Partner",
    path: null,
    proposal: {
      id: "proposal-partner",
      domain: "markets",
      by: "classifier",
      types: [{ action: "add", name: "Partner", prefix: "PTN", domain: "markets", label: "Partner" }],
      relations: [{ action: "add", type: "WORKS_WITH", vocabulary: "association" }]
    }
  },
  {
    id: "realization:APP-f2a3b4c5-d6e7",
    kind: "realization",
    target_id: "APP-f2a3b4c5-d6e7",
    confidence: 0.9,
    evidence: ["APP-f2a3b4c5-d6e7: The target element is live."],
    cross_domain: false,
    title: "Fraud scoring APP-f2a3b4c5-d6e7 is live",
    path: null,
    proposal: { domain: "systems", type: "Application", by: "connector" }
  }
];
const heatmap = {
  id: "capability-heatmap",
  title: "Capability heatmap",
  question: "Which capabilities are thinly supported?",
  domains: ["portfolio", "systems"],
  types: ["Capability"],
  relations: ["SUPPORTED_BY"],
  depth: 2,
  state: "baseline",
  layer: "core",
  where: "status: active",
  layout: "heatmap",
  groupBy: "parent",
  measure: "count(SUPPORTED_BY)",
  origin: "user",
  draft: false,
  positions: {}
};
const apps = {
  id: "apps-without-capability",
  title: "Applications without a capability",
  question: "Which applications support no capability?",
  domains: ["systems", "portfolio"],
  types: ["Application"],
  relations: ["SUPPORTED_BY"],
  depth: 1,
  state: "baseline",
  layer: "core",
  where: "measure: 0",
  layout: "list",
  groupBy: "none",
  measure: "count(SUPPORTED_BY)",
  origin: "agent",
  draft: false,
  positions: {}
};
const payments = {
  id: "payments-dependency-graph",
  title: "Payments dependency graph",
  question: "What does the payments stack depend on, today and planned?",
  domains: ["systems"],
  types: ["Application"],
  relations: ["DEPENDS_ON"],
  depth: 1,
  state: "both",
  layer: "core",
  where: "status: active",
  layout: "diagram",
  groupBy: "none",
  measure: "count(DEPENDS_ON)",
  origin: "user",
  draft: false,
  positions: { "AP-4040": [12, 12] }
};
const dashboard = {
  id: "portfolio-dashboard",
  title: "Portfolio dashboard",
  question: "",
  domains: ["portfolio"],
  types: ["Capability"],
  relations: ["PART_OF_PORTFOLIO"],
  depth: 2,
  state: "baseline",
  layer: "core",
  where: "",
  layout: "tree",
  groupBy: "none",
  measure: "count(PART_OF_PORTFOLIO)",
  origin: "default",
  draft: false,
  positions: {}
};
const fixtureBundle = {
  viewpoints: [heatmap, apps, payments, dashboard]
};
const FIXTURE_ITEMS = [
  {
    id: "MEM-a15f0c01-e5f6",
    title: "Settlement batch fails when FX rates are stale",
    label: "fact",
    priority: 0.92,
    useCount: 9,
    lastSeen: "2026-11-23",
    evidence: ["vault/processes/settlement-run.md", "session/2026-11-09", "confluence/OPS/runbook-settlement"],
    proposed: false
  },
  {
    id: "MEM-b14a0200-e5f6",
    title: "Settlement runs nightly at 02:00",
    label: "fact",
    priority: 0.88,
    useCount: 7,
    lastSeen: "2026-11-25",
    evidence: ["session/2026-11-09", "confluence/OPS/runbook-settlement", "vault/processes/settlement-run.md"],
    proposed: false
  },
  {
    id: "MEM-c1390002-e5f6",
    title: "Ledger team prefers gRPC for new internal APIs",
    label: "preference",
    priority: 0.74,
    useCount: 5,
    lastSeen: "2026-11-19",
    evidence: ["vault/meetings/ledger-team.md", "session/2026-11-12"],
    proposed: false
  },
  {
    id: "MEM-d1330001-e5f6",
    title: "Vendor contract renewal for the card acquirer in Q2",
    label: "fact",
    priority: 0.61,
    useCount: 3,
    lastSeen: "2026-11-04",
    evidence: ["session/2026-11-12"],
    proposed: false
  },
  {
    id: "MEM-e1270003-e5f6",
    title: "Idea: merge the Notifications service and the Alerts service",
    label: "idea",
    priority: 0.43,
    useCount: 2,
    lastSeen: "2026-10-21",
    evidence: ["session/2026-10-21"],
    proposed: false
  },
  {
    id: "MEM-f1180004-e5f6",
    title: "Who owns the payments pager rotation?",
    label: "question",
    priority: 0.31,
    useCount: 1,
    lastSeen: "2026-09-23",
    evidence: [],
    proposed: false
  },
  {
    id: "MEM-010200aa-e5f6",
    title: "Old Jenkins pipeline naming scheme",
    label: "preference",
    priority: 0.14,
    useCount: 0,
    lastSeen: "2026-06-25",
    evidence: [],
    proposed: false
  }
];
function defaultWorkspace() {
  return {
    name: "payments-platform",
    path: "~/work/payments-platform",
    branch: "main"
  };
}
function defaultDomains() {
  return fixtureBundle$1().domains.map((domain2) => ({
    id: domain2.id,
    title: domain2.title
  }));
}
function defaultViewpoints() {
  return fixtureBundle.viewpoints.filter((vp) => vp.origin === "user" || vp.origin === "agent").map((vp) => {
    const tag = vp.draft ? "draft" : vp.origin === "agent" ? "agent" : vp.state === "target" ? "target" : void 0;
    return tag ? { id: vp.id, title: vp.title, tag } : { id: vp.id, title: vp.title };
  });
}
function defaultBadges() {
  return {
    ingest: FIXTURE_FILES.length,
    review: FIXTURE_ITEMS$1.length,
    notifications: FIXTURE_NOTIFICATIONS.length,
    workingMemory: FIXTURE_ITEMS.length,
    frontMatter: fixtureReport.problems.length,
    health: overallScore(healthFixture.checks)
  };
}
function defaultSidebarState() {
  return {
    workspace: defaultWorkspace(),
    domains: defaultDomains(),
    viewpoints: defaultViewpoints(),
    badges: defaultBadges()
  };
}
function isSidebarToHostMessage(value) {
  if (typeof value !== "object" || value === null) return false;
  const type = value.type;
  return type === "cai-sidebar-ready" || type === "cai-sidebar-open" || type === "cai-sidebar-switch-workspace" || type === "cai-sidebar-create-viewpoint";
}
function asRecord(value) {
  return typeof value === "object" && value !== null ? value : void 0;
}
function text(value) {
  return typeof value === "string" ? value : "";
}
function textList(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => typeof item === "string");
}
function hubPath(root) {
  const clean = root.replace(/\/$/, "");
  const segment = clean.split("/").pop() ?? "domain";
  return `${clean}/_${segment}.md`;
}
function parseBundle(value) {
  const body = asRecord(value);
  const domains = [];
  for (const raw of Array.isArray(body?.domains) ? body.domains : []) {
    const row = asRecord(raw);
    const id = text(row?.id);
    if (id === "") continue;
    const root = text(row?.root);
    const overlay = text(row?.overlay);
    domains.push({
      id,
      title: text(row?.title) || id,
      description: text(row?.description),
      root,
      hierarchy: text(row?.hierarchy_relation),
      overlay: overlay || `model/domains/${id}.md`,
      hub: root === "" ? "" : hubPath(root)
    });
  }
  const types = [];
  for (const raw of Array.isArray(body?.types) ? body.types : []) {
    const row = asRecord(raw);
    const name = text(row?.name);
    if (name === "") continue;
    types.push({
      name,
      prefix: text(row?.prefix),
      domain: text(row?.domain),
      label: text(row?.label) || name
    });
  }
  const relations = [];
  for (const raw of Array.isArray(body?.relations) ? body.relations : []) {
    const row = asRecord(raw);
    const type = text(row?.type);
    if (type === "") continue;
    relations.push({ type, from: textList(row?.from), to: textList(row?.to), term: text(row?.vocabulary), inverse: row?.inverse === true });
  }
  return { domains, types, relations, nodes: [], links: [] };
}
const REFRESH_COOLDOWN_MS = 2e3;
function readGitBranch(workspacePath) {
  try {
    const head = node_fs.readFileSync(node_path.join(workspacePath, ".git", "HEAD"), "utf8").trim();
    const prefix = "ref: refs/heads/";
    if (head.startsWith(prefix)) return head.slice(prefix.length);
    return head.length >= 7 ? head.slice(0, 7) : void 0;
  } catch {
    return void 0;
  }
}
function listCount(body) {
  if (Array.isArray(body)) return body.length;
  if (typeof body === "object" && body !== null && Array.isArray(body.items)) {
    return body.items.length;
  }
  return void 0;
}
function workspaceField(body, key) {
  if (typeof body !== "object" || body === null) return void 0;
  const value = body[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : void 0;
}
class StudioSidebarProvider {
  constructor(context, starts) {
    this.context = context;
    this.starts = starts;
    const openPath = this.findOpenWorkspace();
    this.state = {
      ...defaultSidebarState(),
      workspace: openPath ? { name: node_path.basename(openPath), path: openPath, branch: readGitBranch(openPath) } : defaultWorkspace(),
      activeId: getActivePanelId()
    };
    const timer = setTimeout(() => {
      void this.refresh();
    }, 0);
    if (typeof timer === "object" && timer !== null && "unref" in timer) timer.unref();
  }
  context;
  starts;
  view;
  state;
  generation = 0;
  inFlight;
  lastRefreshAt = 0;
  getState() {
    return this.state;
  }
  setActive(activeId) {
    if (this.state.activeId === activeId) return;
    this.state = { ...this.state, activeId };
    this.postState();
  }
  refreshDomains() {
    void this.refresh();
  }
  repaint() {
    if (this.view) this.paint(this.view);
  }
  updateAccent(accent) {
    if (!this.view) return;
    try {
      void this.view.webview.postMessage({ type: "cai-accent", accent });
    } catch {
    }
  }
  refresh() {
    if (this.inFlight) return this.inFlight;
    const run = this.runRefresh().finally(() => {
      if (this.inFlight === run) this.inFlight = void 0;
      this.lastRefreshAt = Date.now();
    });
    this.inFlight = run;
    return run;
  }
  async runRefresh() {
    const generation = ++this.generation;
    try {
      const session = await connectedCaid(this.starts, activeEditorPath());
      if (generation !== this.generation) return;
      if (!session) {
        const openPath = this.findOpenWorkspace();
        const workspace = openPath ? { name: node_path.basename(openPath), path: openPath, branch: readGitBranch(openPath) } : defaultWorkspace();
        this.state = {
          ...this.state,
          workspace,
          domains: defaultDomains(),
          badges: defaultBadges()
        };
        this.postState();
        return;
      }
      this.state = {
        ...this.state,
        workspace: {
          name: session.name,
          path: session.path,
          branch: readGitBranch(session.path)
        },
        badges: {}
      };
      this.postState();
      const updateBadge = (key, count) => {
        if (generation !== this.generation || count === void 0) return;
        this.state = {
          ...this.state,
          badges: { ...this.state.badges, [key]: count }
        };
        this.postState();
      };
      const workspaceTask = forwardCaidCall(session, "GET", "/workspace", void 0).then((res) => {
        if (generation !== this.generation || res.kind !== "ok") return;
        const wsName = workspaceField(res.body, "name") ?? session.name;
        const wsPath = workspaceField(res.body, "path") ?? session.path;
        this.state = {
          ...this.state,
          workspace: {
            name: wsName,
            path: wsPath,
            branch: readGitBranch(wsPath)
          }
        };
        this.postState();
      });
      const modelTask = forwardCaidCall(session, "GET", "/model", void 0).then((res) => {
        if (generation !== this.generation || res.kind !== "ok") return;
        const parsed = parseBundle(res.body).domains;
        const domains = parsed.map((domain2) => ({
          id: domain2.id,
          title: domain2.title || domain2.id
        }));
        this.state = { ...this.state, domains };
        this.postState();
      });
      const ingestTask = forwardCaidCall(session, "GET", "/ingest/items", void 0).then((res) => {
        if (res.kind !== "ok") return;
        updateBadge("ingest", listCount(res.body));
      });
      const notificationsTask = forwardCaidCall(session, "GET", "/notifications", void 0).then((res) => {
        if (res.kind !== "ok") return;
        updateBadge("notifications", listCount(res.body));
      });
      const reviewTask = forwardCaidCall(session, "GET", "/review", void 0).then((res) => {
        if (res.kind !== "ok") return;
        updateBadge("review", listCount(res.body));
      });
      await Promise.allSettled([workspaceTask, modelTask, ingestTask, notificationsTask, reviewTask]);
    } catch {
    }
  }
  resolveWebviewView(webviewView) {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.context.extensionUri]
    };
    this.paint(webviewView);
    const listener = webviewView.webview.onDidReceiveMessage((message) => {
      if (!isSidebarToHostMessage(message)) return;
      if (message.type === "cai-sidebar-ready") {
        this.postState();
        if (!this.inFlight && Date.now() - this.lastRefreshAt > REFRESH_COOLDOWN_MS) {
          void this.refresh();
        }
        return;
      }
      if (message.type === "cai-sidebar-switch-workspace") {
        void vscode__namespace.commands.executeCommand(COMMANDS.switchWorkspace);
        return;
      }
      if (message.type === "cai-sidebar-create-viewpoint") {
        openStudioView(this.context, "viewpoints", void 0, void 0, CREATE_VIEWPOINT_FILTER);
        return;
      }
      if (message.type === "cai-sidebar-open") {
        openStudioView(
          this.context,
          message.viewId,
          message.domainId,
          message.domainTitle,
          message.filter
        );
        if (message.viewId === "domains") this.refreshDomains();
      }
    });
    this.context.subscriptions.push(listener);
    webviewView.onDidDispose?.(() => {
      if (this.view === webviewView) this.view = void 0;
      listener.dispose();
    });
    this.postState();
  }
  findOpenWorkspace() {
    try {
      return locateOpenWorkspace(this.starts, activeEditorPath());
    } catch {
      return void 0;
    }
  }
  paint(webviewView) {
    try {
      const css = webviewView.webview.asWebviewUri(
        vscode__namespace.Uri.joinPath(this.context.extensionUri, "out", "webview", "sidebar.css")
      );
      const script = webviewView.webview.asWebviewUri(
        vscode__namespace.Uri.joinPath(this.context.extensionUri, "out", "webview", "sidebar.js")
      );
      const setting = vscode__namespace.workspace.getConfiguration().get("studio.highlight_color");
      webviewView.webview.html = webviewDocument({
        title: "Studio",
        viewId: "sidebar",
        body: "",
        cssHref: css.toString(),
        scriptHref: script.toString(),
        cspSource: webviewView.webview.cspSource,
        accent: accentColor(setting),
        initialState: this.state
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "The side panel could not load.";
      webviewView.webview.html = viewErrorDocument({
        title: "Studio",
        message,
        cspSource: webviewView.webview.cspSource
      });
    }
  }
  postState() {
    if (!this.view) return;
    try {
      void this.view.webview.postMessage({ type: "cai-sidebar-state", state: this.state });
    } catch {
    }
  }
}
function registerSidebar(context) {
  const starts = (vscode__namespace.workspace.workspaceFolders ?? []).map((folder2) => folder2.uri.fsPath);
  const provider = new StudioSidebarProvider(context, starts);
  context.subscriptions.push(
    vscode__namespace.window.registerWebviewViewProvider(TREE_VIEW_ID, provider, {
      webviewOptions: { retainContextWhenHidden: true }
    })
  );
  const stopListening = onActivePanelChange((activeId) => provider.setActive(activeId));
  context.subscriptions.push({ dispose: stopListening });
  let wasRunning = false;
  if (typeof bindHost === "function") {
    bindHost(context, (report) => {
      const running = report.caidState === "running";
      if (running && !wasRunning) {
        void provider.refresh();
      }
      wasRunning = running;
    });
  }
  return provider;
}
function activate(context) {
  const sidebar = registerSidebar(context);
  registerCommands(context, sidebar);
  if (typeof vscode__namespace.workspace.onDidChangeConfiguration === "function") {
    context.subscriptions.push(
      vscode__namespace.workspace.onDidChangeConfiguration((event) => {
        if (!event.affectsConfiguration("studio.highlight_color")) return;
        const setting = vscode__namespace.workspace.getConfiguration().get("studio.highlight_color");
        const accent = accentColor(setting);
        sidebar.updateAccent(accent);
        broadcastAccent(accent);
      })
    );
  }
  safeRegister(() => registerSettingsSync(context));
  safeRegister(() => registerStatusBar(context));
  safeRegister(() => registerMcp(context));
  safeRegister(() => registerLifecycle(context, () => void sidebar.refresh()));
}
function safeRegister(register) {
  try {
    register();
  } catch {
  }
}
function deactivate() {
}
exports.activate = activate;
exports.deactivate = deactivate;
//# sourceMappingURL=extension.cjs.map
