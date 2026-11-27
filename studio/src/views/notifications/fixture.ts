/** A jump link opens a node, a note, or a file. */
export type JumpTarget =
  | { kind: "node"; id: string }
  | { kind: "note"; id: string }
  | { kind: "file"; path: string };

/** Notify is a notify-level action. Result is follow-on work after a decision. */
export type NotificationKind = "notify" | "result";

export interface NotificationRow {
  id: string;
  title: string;
  detail: string;
  kind: NotificationKind;
  /** Visible time label from the Studio canvas. */
  when: string;
  /** Machine time for the time element. */
  at: string;
  targets: JumpTarget[];
}

/**
 * Example rows for the Notifications list.
 * `engine/api/operations.ts` has no `GET /notifications`, so the list does not call caid.
 * These rows are not a queue store.
 */
export const FIXTURE_NOTIFICATIONS: NotificationRow[] = [
  {
    id: "NT-0142",
    title: "Inbox classification reported",
    detail:
      "Classification reported vault/TO BE SORTED/digital-channels-team-page.md as Team. The action ran at notify. No review item was opened.",
    kind: "notify",
    when: "today 09:41",
    at: "2026-11-25T09:41:00",
    targets: [{ kind: "file", path: "vault/TO BE SORTED/digital-channels-team-page.md" }],
  },
  {
    id: "NT-0141",
    title: "Edge written after accept",
    detail:
      "The graph stored DEPENDS_ON from AP-0017a1b2-c3d4 to AP-0021e5f6-a7b8. The confidence is 0.82. Note NOTE-9f0e1d2c-3b4a records the gateway. File vault/systems/payments-gateway.md was not edited.",
    kind: "result",
    when: "today 09:12",
    at: "2026-11-25T09:12:00",
    targets: [
      { kind: "node", id: "AP-0017a1b2-c3d4" },
      { kind: "node", id: "AP-0021e5f6-a7b8" },
      { kind: "note", id: "NOTE-9f0e1d2c-3b4a" },
    ],
  },
  {
    id: "NT-0138",
    title: "Session sync finished",
    detail:
      "Session sync updated MEM-0142c3d4-e5f6. Session sync updated MEM-0151a2b3-c4d5. The run reported the result. Revert uses the Git commit from that run.",
    kind: "notify",
    when: "yesterday 18:02",
    at: "2026-11-24T18:02:00",
    targets: [
      { kind: "node", id: "MEM-0142c3d4-e5f6" },
      { kind: "node", id: "MEM-0151a2b3-c4d5" },
    ],
  },
  {
    id: "NT-0133",
    title: "Viewpoint saved by an agent",
    detail:
      "An agent saved model/viewpoints/capability-heatmap.yaml. The depth changed from 1 to 2. The file is already written.",
    kind: "notify",
    when: "yesterday 17:22",
    at: "2026-11-24T17:22:00",
    targets: [{ kind: "file", path: "model/viewpoints/capability-heatmap.yaml" }],
  },
  {
    id: "NT-0128",
    title: "Batch batch-0409 applied",
    detail:
      "The platform applied batch batch-0409. The batch moved 4 files under vault/systems. Items that still wait stay in the review queue.",
    kind: "result",
    when: "9 Nov 08:06",
    at: "2026-11-09T08:06:00",
    targets: [{ kind: "file", path: "vault/systems" }],
  },
];
