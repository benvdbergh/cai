/** 16x16 stroke SVG path definitions matching design/studio/CAI Studio.html. */
export const SIDEBAR_ICONS = {
  ingest: "M12 3v12m0 0l-4-4m4 4l4-4M4 17v4h16v-4",
  review: "M4 13l2-8h12l2 8M4 13v6h16v-6M4 13h5l1 2h4l1-2h5",
  notifications: "M6 16V11a6 6 0 0112 0v5l2 2H4l2-2zM10 19a2 2 0 004 0",
  working: "M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5",
  domains: "M3 4h8v6H3zM13 4h8v6h-8zM3 14h8v6H3zM13 14h8v6h-8z",
  sources:
    "M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1",
  graph:
    "M6 4a2 2 0 110 4 2 2 0 010-4zM18 6a2 2 0 110 4 2 2 0 010-4zM12 16a2 2 0 110 4 2 2 0 010-4zM7.5 7.5l3.5 8.5M16.5 9.5l-3.5 6.5M8 6l8 1",
  coverage: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  front: "M4 4h8l8 8-8 8-8-8V4zM8 8h.01",
  viewpoint: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 110 6 3 3 0 010-6z",
  plus: "M12 5v14M5 12h14",
  health: "M3 12h4l2-6 4 12 2-6h6",
  automations: "M13 3L5 14h6l-1 7 8-11h-6l1-7z",
  chevronDown: "M7 10l5 5 5-5",
} as const;

export type SidebarIconName = keyof typeof SIDEBAR_ICONS;
