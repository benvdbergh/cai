/**
 * A jump link opens a node, an edge, a note, or a file (FEAT-039, FEAT-062).
 * `label` is the name the user knows the target by; the id is the fallback.
 */
export type JumpTarget =
  | { kind: "node"; id: string; label?: string }
  | { kind: "note"; id: string; label?: string }
  | { kind: "edge"; id: string; label?: string; from?: string }
  | { kind: "file"; path: string };

/** Notify is a notify-level action. Result is follow-on work after a decision. */
export type NotificationKind = "notify" | "result";

export interface NotificationRow {
  /** Stable id; marking seen uses it. */
  id: string;
  /** Short reference shown in the list, such as NT-0142. */
  ref: string;
  title: string;
  detail: string;
  kind: NotificationKind;
  /** Visible time label from the Studio canvas. */
  when: string;
  /** Machine time for the time element. */
  at: string;
  /** True once the user marked it seen (FEAT-062). */
  seen: boolean;
  targets: JumpTarget[];
}

/**
 * Example rows for the Notifications list when caid is offline.
 * These rows are not a queue store.
 */
export const FIXTURE_NOTIFICATIONS: NotificationRow[] = [
  {
    id: "notify:2026-11-25T09:41:00:141",
    ref: "NT-0142",
    title: "Inbox classification reported",
    detail:
      "Agent inbox: Classified vault/TO BE SORTED/digital-channels-team-page.md as Team. It ran at notify level, so no review item was opened.",
    kind: "notify",
    when: "today 09:41",
    at: "2026-11-25T09:41:00",
    seen: false,
    targets: [{ kind: "file", path: "vault/TO BE SORTED/digital-channels-team-page.md" }],
  },
  {
    id: "action:2026-11-25T09:12:00:140",
    ref: "NT-0141",
    title: "Edge confirmed",
    detail: "You confirmed this edge in the review queue.",
    kind: "result",
    when: "today 09:12",
    at: "2026-11-25T09:12:00",
    seen: false,
    targets: [
      {
        kind: "edge",
        id: "EDG-3f9a2c1d-0017",
        from: "AP-0017a1b2-c3d4",
        label: "Payments gateway DEPENDS_ON Core ledger",
      },
      { kind: "node", id: "AP-0017a1b2-c3d4", label: "Payments gateway" },
      { kind: "node", id: "AP-0021e5f6-a7b8", label: "Core ledger" },
      { kind: "note", id: "NOTE-9f0e1d2c-3b4a", label: "Payments gateway" },
    ],
  },
  {
    id: "notify:2026-11-24T18:02:00:137",
    ref: "NT-0138",
    title: "Working memory updated",
    detail:
      "Agent session-sync: Updated two working items from the session. It ran at notify level, so no review item was opened.",
    kind: "notify",
    when: "yesterday 18:02",
    at: "2026-11-24T18:02:00",
    seen: true,
    targets: [
      { kind: "node", id: "MEM-0142c3d4-e5f6", label: "Checkout retries spike on Mondays" },
      { kind: "node", id: "MEM-0151a2b3-c4d5", label: "Fraud rules owned by Risk" },
    ],
  },
  {
    id: "notify:2026-11-24T17:22:00:132",
    ref: "NT-0133",
    title: "Viewpoint changed",
    detail:
      "Agent general: Saved capability-heatmap with depth 2 instead of 1. It ran at notify level, so no review item was opened.",
    kind: "notify",
    when: "yesterday 17:22",
    at: "2026-11-24T17:22:00",
    seen: true,
    targets: [{ kind: "file", path: "model/viewpoints/capability-heatmap.yaml" }],
  },
  {
    id: "batch:applied:BATCH-0409",
    ref: "BATCH-0409",
    title: "Ingest batch BATCH-0409 applied",
    detail: "4 files (a1b2c3d)",
    kind: "result",
    when: "9 Nov 08:06",
    at: "2026-11-09T08:06:00",
    seen: true,
    targets: [
      { kind: "file", path: "vault/systems/payments-gateway.md" },
      { kind: "file", path: "vault/systems/core-ledger.md" },
      { kind: "file", path: "vault/systems/fraud-rules.md" },
      { kind: "file", path: "vault/systems/settlement-engine.md" },
    ],
  },
];
