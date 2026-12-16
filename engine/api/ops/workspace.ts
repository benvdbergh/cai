// Workspace and notification operations: the active workspace (FEAT-005) and the notification list.
import { bool, int, list, object, str, type JsonSchema } from "../schema.ts";
import type { Operation } from "../types.ts";
const num: JsonSchema = { type: "number" };

const NOTIFICATION_TARGET: JsonSchema = object(
  {
    kind: { type: "string", enum: ["node", "note", "edge", "file"] },
    id: str,
    path: str,
    label: { ...str, description: "The name of the node or note, or the edge as from, relation and to (FEAT-062)." },
    from: { ...str, description: "Edges: the node the edge starts at." },
  },
  ["kind"],
);

const NOTIFICATION_ITEM: JsonSchema = object({
  id: str,
  ref: str,
  title: str,
  detail: str,
  kind: { type: "string", enum: ["notify", "result"] },
  at: str,
  seen: bool,
  targets: list(NOTIFICATION_TARGET),
});

export const workspaceOperations: Operation[] = [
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
      model: object({ domains: { type: "integer" }, types: { type: "integer" }, relations: { type: "integer" }, warnings: { type: "integer" } }),
      minimum_confidence: {
        ...object({ impact: num, search_flag: num, explorer: num, health: num, expectations: num }),
        description: "Each view's default minimum confidence (FEAT-070). Above 0 a view leaves unrated items out.",
      },
    }, ["name", "path", "started_at", "api_version", "model"]),
  },
  {
    id: "notifications.list",
    method: "GET",
    path: "/notifications",
    summary: "List notifications: results of work done after a decision and notify-level actions, newest first, with the number still unseen.",
    query: {
      limit: { ...int, minimum: 1, maximum: 500, description: "The most items to return. Default 100. unseen and total count every item." },
    },
    response: object({ items: list(NOTIFICATION_ITEM), unseen: int, total: int }),
  },
  {
    id: "notifications.seen",
    method: "POST",
    path: "/notifications/seen",
    summary: "Mark notifications seen, by id or all at once, and return the number still unseen (FEAT-062). For the user only.",
    body: object(
      {
        ids: { ...list(str), description: "Ids of the items to mark seen." },
        all: { ...bool, description: "Mark every item that exists now as seen." },
      },
      [],
    ),
    response: object({ unseen: int }),
  },
];
