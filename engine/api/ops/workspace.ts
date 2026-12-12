// Workspace and notification operations: the active workspace (FEAT-005) and the notification list.
import { list, object, str, type JsonSchema } from "../schema.ts";
import type { Operation } from "../types.ts";

const NOTIFICATION_TARGET: JsonSchema = object(
  {
    kind: { type: "string", enum: ["node", "note", "file"] },
    id: str,
    path: str,
  },
  ["kind"],
);

const NOTIFICATION_ITEM: JsonSchema = object({
  id: str,
  title: str,
  detail: str,
  kind: { type: "string", enum: ["notify", "result"] },
  at: str,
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
    }),
  },
  {
    id: "notifications.list",
    method: "GET",
    path: "/notifications",
    summary: "List notifications: results of work done after a decision and notify-level actions.",
    response: object({ items: list(NOTIFICATION_ITEM) }),
  },
];
