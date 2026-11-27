// Fixture data for the Ingest view (FEAT-035). Core ids use the form XYZ-a1b2c3d4-e5f6.

export const TRUSTED = 0.7;
export const COVERAGE_TARGET = 0.95;
export const APPLY_LEVEL = "propose";
export const CORE_ID = "XYZ-a1b2c3d4-e5f6";

const CORE_ID_PATTERN = /^[A-Za-z][A-Za-z0-9]*-[0-9a-fA-F]{8}-[0-9a-fA-F]{4}$/;

export interface ExtractedItem {
  kind: string;
  text: string;
  confidence: number;
  destination: string;
}

export interface EvidenceItem {
  ref: string;
  text: string;
}

export interface InboxFile {
  id: string;
  name: string;
  path: string;
  sourceLabel: string;
  domain: string;
  domainTitle: string;
  type: string;
  folder: string;
  link: string;
  method: string;
  confidence: number;
  touched: boolean;
  noteId: string | null;
  frontMatter: string[];
  extracted: ExtractedItem[];
  evidence: EvidenceItem[];
}

export interface DomainOption {
  id: string;
  title: string;
  types: string[];
}

export interface FolderRow {
  name: string;
  domainId: string;
  domainTitle: string;
  notes: number;
  linked: number;
  planned: number;
  review: number;
  status: string;
}

export interface IngestBatch {
  id: string;
  files: string[];
  commit: string | null;
  createdAt: string;
  revertedAt?: string;
}

export interface PlanChange {
  op: string;
  key: string;
  to: unknown;
}

export interface PlanNote {
  path: string;
  folder: string;
  status: string;
  domain: string;
  frontMatter: string[];
  diff: PlanChange[];
}

export interface ParsedPlan {
  notes: PlanNote[];
  byFolder: Record<string, { linked: number; planned: number; review: number }>;
}

export interface Placement {
  domain: string;
  domainTitle: string;
  type: string;
  folder: string;
  link: string;
}

export const FIXTURE_DOMAINS: DomainOption[] = [
  { id: "strategy", title: "Strategy and governance", types: ["Goal", "Theme", "Epic"] },
  { id: "markets", title: "Customers and markets", types: ["Segment", "Customer", "Competitor"] },
  { id: "portfolio", title: "Portfolio", types: ["Product", "Capability"] },
  { id: "processes", title: "Processes", types: ["Process", "ProcessStep"] },
  { id: "organization", title: "Organization", types: ["OrgUnit", "Team", "Role"] },
  { id: "data", title: "Data and information", types: ["BusinessObject", "DataStore"] },
  { id: "systems", title: "Systems and applications", types: ["Application", "Platform"] },
];

export const FIXTURE_FILES: InboxFile[] = [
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
        destination: "review queue",
      },
    ],
    evidence: [{ ref: "line 4", text: "Agreed: all new ledger calls go over gRPC." }],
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
        destination: "review queue",
      },
    ],
    evidence: [{ ref: "line 9", text: "Gateway keeps the synchronous reserve call." }],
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
        destination: "working memory",
      },
    ],
    evidence: [{ ref: "subject", text: "Acquirer contract renewal" }],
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
        destination: "working memory",
      },
    ],
    evidence: [{ ref: "content", text: "The note lists ideas and names no entity." }],
  },
];

export const FIXTURE_FOLDERS: FolderRow[] = [
  {
    name: "02-Delivery/Applications",
    domainId: "systems",
    domainTitle: "Systems and applications",
    notes: 140,
    linked: 100,
    planned: 30,
    review: 8,
    status: "Adoption",
  },
  {
    name: "03-Intelligence",
    domainId: "markets",
    domainTitle: "Customers and markets",
    notes: 100,
    linked: 96,
    planned: 0,
    review: 4,
    status: "Adoption",
  },
  {
    name: "TO BE SORTED",
    domainId: "",
    domainTitle: "To classify",
    notes: 6,
    linked: 0,
    planned: 5,
    review: 1,
    status: "Inbox",
  },
];

export const FIXTURE_PLAN_NOTES: PlanNote[] = [
  {
    path: "02-Delivery/Applications/ledger.md",
    folder: "02-Delivery/Applications",
    status: "planned",
    domain: "systems",
    frontMatter: ["title: Ledger Service"],
    diff: [{ op: "add", key: "title", to: "Ledger Service" }],
  },
];

export const FIXTURE_BATCHES: IngestBatch[] = [
  {
    id: "batch-0412",
    files: ["vault/systems/ledger.md"],
    commit: "abc123",
    createdAt: "2026-11-24",
  },
  {
    id: "batch-0402",
    files: ["vault/markets/note.md"],
    commit: "def456",
    createdAt: "2026-11-02",
    revertedAt: "2026-11-03",
  },
];

export function rankInbox(files: InboxFile[]): InboxFile[] {
  return [...files].sort((a, b) => {
    if (a.touched !== b.touched) return a.touched ? -1 : 1;
    if (a.confidence !== b.confidence) return b.confidence - a.confidence;
    return a.name.localeCompare(b.name);
  });
}

export function isTrusted(confidence: number, trusted = TRUSTED): boolean {
  return confidence >= trusted;
}

export function coverageRatio(row: Pick<FolderRow, "linked" | "notes">): number {
  if (row.notes <= 0) return 0;
  return row.linked / row.notes;
}

export function canApplyFolder(row: FolderRow): boolean {
  return row.status !== "Inbox" && row.planned > 0;
}

export function canGraduateFolder(row: FolderRow): boolean {
  return row.status === "Adoption" && coverageRatio(row) >= COVERAGE_TARGET;
}

export function inboxDiffLines(file: InboxFile, placement: Placement): string[] {
  return [
    `${file.name} confidence ${file.confidence.toFixed(2)}`,
    `domain ${placement.domainTitle}`,
    `type ${placement.type}`,
    `folder ${placement.folder}`,
    `link ${placement.link}`,
    ...file.frontMatter.map((line) => `+ ${line}`),
  ];
}

export function folderDiffLines(folder: string, notes: PlanNote[]): string[] {
  const lines: string[] = [];
  for (const note of notes) {
    if (note.folder !== folder) continue;
    if (note.diff.length === 0) lines.push(`+ ${note.path}: write front matter and links`);
    for (const change of note.diff) {
      const mark = change.op === "remove" ? "-" : "+";
      const value = change.to === undefined || change.to === null ? "" : String(change.to);
      lines.push(`${mark} ${note.path}: ${change.key}: ${value}`);
    }
  }
  if (lines.length === 0) {
    lines.push(`+ ${folder}: write front matter and links`);
    lines.push("~ Notes below the confidence floor stay in the review queue.");
  }
  return lines;
}

export function pastedInboxFile(name: string, text: string): InboxFile {
  const safe = name.trim() === "" ? "pasted.md" : name.trim();
  return {
    id: `paste:${safe}`,
    name: safe,
    path: `TO BE SORTED/${safe}`,
    sourceLabel: "Pasted text",
    domain: "systems",
    domainTitle: "Systems and applications",
    type: "Note",
    folder: "vault/TO BE SORTED/",
    link: CORE_ID,
    method: "content",
    confidence: 0.48,
    touched: true,
    noteId: null,
    frontMatter: ["title: Pasted note"],
    extracted: [{ kind: "Note", text, confidence: 0.48, destination: "review queue" }],
    evidence: [{ ref: "paste", text }],
  };
}

export function parseDomains(payload: unknown): DomainOption[] {
  const root = record(payload);
  const domainRows = arrayField(root, "domains");
  const typeRows = arrayField(root, "types");
  const domains: DomainOption[] = [];
  for (const raw of domainRows) {
    if (!recordOk(raw) || typeof raw.id !== "string" || raw.id === "") continue;
    const id = raw.id;
    const title = typeof raw.title === "string" && raw.title !== "" ? raw.title : id;
    const types = typeRows
      .filter((item) => recordOk(item) && item.domain === id)
      .map((item) => {
        const row = item as Record<string, unknown>;
        if (typeof row.name === "string" && row.name !== "") return row.name;
        return typeof row.label === "string" ? row.label : "";
      })
      .filter((name) => name !== "");
    domains.push({ id, title, types });
  }
  return domains;
}

export function parsePlan(payload: unknown): ParsedPlan {
  const root = record(payload);
  const plan = recordOk(root.plan) ? root.plan : root;
  const counts = recordOk(plan.counts) ? plan.counts : {};
  const byFolder = parseCounts(counts.by_folder);
  const notes = arrayField(plan, "notes").map(parseNote).filter((note): note is PlanNote => note !== null);
  return { notes, byFolder };
}

export function parseNeedsText(payload: unknown): number {
  const root = record(payload);
  const scan = recordOk(root.scan) ? root.scan : root;
  return Array.isArray(scan.needs_text) ? scan.needs_text.length : 0;
}

export function parseBatches(payload: unknown): IngestBatch[] {
  const batches: IngestBatch[] = [];
  for (const raw of arrayField(record(payload), "batches")) {
    if (!recordOk(raw) || typeof raw.id !== "string" || raw.id === "") continue;
    const files = Array.isArray(raw.files) ? raw.files.filter((file): file is string => typeof file === "string") : [];
    const revertedAt = typeof raw.revertedAt === "string" && raw.revertedAt !== "" ? raw.revertedAt : undefined;
    batches.push({
      id: raw.id,
      files,
      commit: typeof raw.commit === "string" ? raw.commit : null,
      createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
      revertedAt,
    });
  }
  return batches;
}

export function parseItems(payload: unknown, domains: DomainOption[], notes: PlanNote[]): InboxFile[] {
  const files: InboxFile[] = [];
  for (const raw of arrayField(record(payload), "items")) {
    const file = parseItem(raw, domains);
    if (file) files.push(file);
  }
  return applyPlanFrontMatter(files, notes);
}

export function foldersFromPlan(plan: ParsedPlan, domains: DomainOption[]): FolderRow[] {
  const counts = { ...plan.byFolder };
  if (Object.keys(counts).length === 0) {
    for (const note of plan.notes) {
      const current = counts[note.folder] ?? { linked: 0, planned: 0, review: 0 };
      if (note.status === "linked") current.linked += 1;
      else if (note.status === "review") current.review += 1;
      else if (note.status !== "ignored" && note.status !== "hub") current.planned += 1;
      counts[note.folder] = current;
    }
  }
  return Object.entries(counts).map(([name, count]) => {
    const notes = count.linked + count.planned + count.review;
    const domainId = domainIdFor(name, plan.notes);
    const known = domains.find((domain) => domain.id === domainId);
    return {
      name,
      domainId,
      domainTitle: known?.title ?? (domainId === "" ? "To classify" : domainId),
      notes,
      linked: count.linked,
      planned: count.planned,
      review: count.review,
      status: name.includes("TO BE SORTED") ? "Inbox" : "Adoption",
    };
  });
}

export function applyPlanFrontMatter(files: InboxFile[], notes: PlanNote[]): InboxFile[] {
  return files.map((file) => {
    if (file.frontMatter.length > 0) return file;
    const note = notes.find((item) => item.path === file.path);
    if (!note || note.frontMatter.length === 0) return file;
    return { ...file, frontMatter: note.frontMatter };
  });
}

function parseItem(raw: unknown, domains: DomainOption[]): InboxFile | null {
  if (!recordOk(raw) || typeof raw.path !== "string" || raw.path === "") return null;
  const domain = typeof raw.domain === "string" ? raw.domain : "";
  const known = domains.find((item) => item.id === domain);
  const name = raw.path.split("/").pop() || raw.path;
  return {
    id: raw.path,
    name,
    path: raw.path,
    sourceLabel: "Inbox",
    domain,
    domainTitle: known?.title ?? (domain === "" ? "To classify" : domain),
    type: typeof raw.type === "string" ? raw.type : "",
    folder: typeof raw.folder === "string" ? raw.folder : "",
    link: typeof raw.entity === "string" && raw.entity !== "" ? raw.entity : "No match found",
    method: typeof raw.method === "string" ? raw.method : "",
    confidence: typeof raw.confidence === "number" && Number.isFinite(raw.confidence) ? raw.confidence : 0,
    touched: raw.touched === true,
    noteId: noteIdOf(raw),
    frontMatter: parseFrontMatter(raw.front_matter ?? raw.frontMatter),
    extracted: parseExtracted(raw.extracted),
    evidence: parseEvidence(raw.evidence),
  };
}

function parseNote(raw: unknown): PlanNote | null {
  if (!recordOk(raw) || typeof raw.path !== "string") return null;
  const diff: PlanChange[] = [];
  for (const entry of Array.isArray(raw.diff) ? raw.diff : []) {
    if (!recordOk(entry) || typeof entry.key !== "string") continue;
    diff.push({ op: typeof entry.op === "string" ? entry.op : "add", key: entry.key, to: entry.to });
  }
  return {
    path: raw.path,
    folder: typeof raw.folder === "string" ? raw.folder : "",
    status: typeof raw.status === "string" ? raw.status : "",
    domain: scoredString(raw.domain),
    frontMatter: recordOk(raw.front_matter) ? frontMatterLines(raw.front_matter) : [],
    diff,
  };
}

function parseCounts(value: unknown): ParsedPlan["byFolder"] {
  const out: ParsedPlan["byFolder"] = {};
  if (!recordOk(value)) return out;
  for (const [key, raw] of Object.entries(value)) {
    if (!recordOk(raw)) continue;
    out[key] = {
      linked: numberOf(raw.linked),
      planned: numberOf(raw.planned),
      review: numberOf(raw.review),
    };
  }
  return out;
}

function parseExtracted(value: unknown): ExtractedItem[] {
  if (!Array.isArray(value)) return [];
  const items: ExtractedItem[] = [];
  for (const entry of value) {
    if (!recordOk(entry) || typeof entry.text !== "string") continue;
    const destination = typeof entry.destination === "string" ? entry.destination : typeof entry.route === "string" ? entry.route : "";
    items.push({
      kind: typeof entry.kind === "string" ? entry.kind : "Item",
      text: entry.text,
      confidence: typeof entry.confidence === "number" ? entry.confidence : 0,
      destination,
    });
  }
  return items;
}

function parseEvidence(value: unknown): EvidenceItem[] {
  if (!Array.isArray(value)) return [];
  const items: EvidenceItem[] = [];
  for (const entry of value) {
    if (typeof entry === "string") {
      const split = entry.indexOf(": ");
      if (split === -1) items.push({ ref: "evidence", text: entry });
      else items.push({ ref: entry.slice(0, split), text: entry.slice(split + 2) });
      continue;
    }
    if (recordOk(entry) && typeof entry.text === "string") {
      items.push({ ref: typeof entry.ref === "string" ? entry.ref : "evidence", text: entry.text });
    }
  }
  return items;
}

function parseFrontMatter(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((line): line is string => typeof line === "string");
  if (recordOk(value)) return frontMatterLines(value);
  return [];
}

function frontMatterLines(raw: Record<string, unknown>): string[] {
  return Object.entries(raw).map(([key, value]) => `${key}: ${value === null || value === undefined ? "" : String(value)}`);
}

function noteIdOf(raw: Record<string, unknown>): string | null {
  if (typeof raw.note_id === "string" && raw.note_id !== "") return raw.note_id;
  if (typeof raw.noteId === "string" && raw.noteId !== "") return raw.noteId;
  if (typeof raw.id === "string" && CORE_ID_PATTERN.test(raw.id)) return raw.id;
  return null;
}

function domainIdFor(folder: string, notes: PlanNote[]): string {
  return notes.find((note) => note.folder === folder && note.domain !== "")?.domain ?? "";
}

function scoredString(value: unknown): string {
  if (typeof value === "string") return value;
  if (recordOk(value) && typeof value.value === "string") return value.value;
  return "";
}

function numberOf(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function arrayField(payload: Record<string, unknown> | unknown[], key: string): unknown[] {
  if (Array.isArray(payload)) return payload;
  const value = payload[key];
  return Array.isArray(value) ? value : [];
}

function record(value: unknown): Record<string, unknown> {
  return recordOk(value) ? value : {};
}

function recordOk(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
