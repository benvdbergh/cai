// Saved viewpoint operations (FEAT-037; 03 · Viewpoint definition): list, read, save, delete and run.
import { list, object, str, type JsonSchema } from "../schema.ts";
import type { Operation } from "../types.ts";

const viewpointId: JsonSchema = { type: "string", minLength: 1, description: "The viewpoint id: its file name in model/viewpoints/ without .yaml." };
/** A viewpoint as 03 · Viewpoint definition describes it. caid validates it against the model on save. */
const VIEWPOINT: JsonSchema = {
  type: "object",
  properties: {
    id: str,
    title: str,
    question: str,
    origin: { type: "string", enum: ["user", "agent"] },
    scope: {
      type: "object",
      properties: {
        domains: list(str),
        types: list(str),
        relations: list(str),
        depth: { type: "integer", minimum: 1, maximum: 5 },
        state: { type: "string", enum: ["baseline", "target", "both"] },
        layer: { type: "string", enum: ["core", "core+working"] },
        where: { type: "object" },
        min_confidence: {
          type: ["number", "object"],
          description: "The minimum edge strength, from 0 to 1: one number for all relations, or a map of relation to number. Above 0 weak and unrated edges are left out.",
        },
      },
    },
    layout: { type: "string", enum: ["tree", "list", "graph", "diagram", "matrix", "heatmap"] },
    group_by: { type: "string", enum: ["none", "parent", "type", "domain"] },
    measure: str,
    positions: { type: "object", description: "Diagram positions the user moved: node ID to [x, y]." },
  },
};

export const viewpointOperations: Operation[] = [
  {
    id: "viewpoints.list",
    method: "GET",
    path: "/viewpoints",
    summary: "List the saved viewpoints in model/viewpoints/ (03 · Viewpoint definition).",
    response: object({ viewpoints: list(VIEWPOINT) }),
    tool: {
      name: "list_viewpoints",
      description: "List saved viewpoints: each answers one stakeholder question with a scope and a layout. Look here first for a viewpoint that fits a stakeholder question before building an answer by hand.",
      readOnly: true,
    },
  },
  {
    id: "viewpoints.get",
    method: "GET",
    path: "/viewpoints/{id}",
    summary: "Read one saved viewpoint.",
    pathParams: { id: viewpointId },
    response: object({ viewpoint: VIEWPOINT }),
    tool: { name: "get_viewpoint", description: "Read one saved viewpoint: its question, scope, layout, grouping and measure.", readOnly: true },
  },
  {
    id: "viewpoints.save",
    method: "PUT",
    path: "/viewpoints/{id}",
    summary: "Create or replace a viewpoint file after validating it against the model. Changes no node, edge or type.",
    pathParams: { id: viewpointId },
    body: object({ viewpoint: VIEWPOINT }),
    response: object({ viewpoint: VIEWPOINT, created: { type: "boolean" }, status: str, decision: { type: "object" } }, []),
    tool: {
      name: "save_viewpoint",
      description:
        "Save a viewpoint that answers a stakeholder question so the next person can reuse it: a title, the question, a scope (domains, types, relations, depth 1-5, state, layer, and an optional min_confidence for all or for each relation) and a layout (tree, list, graph, diagram, matrix, heatmap). Types and relations must come from get_model. Do not draw: diagram positions are the user's.",
      readOnly: false,
      destructive: false,
    },
    actionClass: "viewpoint.change",
  },
  {
    id: "viewpoints.delete",
    method: "DELETE",
    path: "/viewpoints/{id}",
    summary: "Delete a viewpoint file. Changes no node, edge or type.",
    pathParams: { id: viewpointId },
    response: object({ id: str, deleted: { type: "boolean" }, status: str, decision: { type: "object" } }, []),
    tool: { name: "delete_viewpoint", description: "Delete a saved viewpoint that no longer answers a question. The graph is not changed.", readOnly: false },
    actionClass: "viewpoint.change",
  },
  {
    id: "viewpoints.run",
    method: "POST",
    path: "/viewpoints/{id}/run",
    summary: "Run a viewpoint: the entities in its scope, the nodes its relations reach within depth, and the edges between them.",
    pathParams: { id: viewpointId },
    body: object({}, []),
    response: object(
      {
        nodes: list(object({ id: str, title: str, type: str, type_label: { type: ["string", "null"] }, domain: { type: ["string", "null"] }, state: { type: ["string", "null"] }, layer: str, status: { type: ["string", "null"] }, props: { type: "object" }, in_scope: { type: "boolean" } })),
        edges: list(object({ id: str, type: str, from: str, to: str, state: { type: ["string", "null"] }, layer: str, confidence: { type: ["number", "null"] } })),
        truncated: { type: "boolean" },
      },
      ["nodes", "edges"],
    ),
    tool: {
      name: "run_viewpoint",
      description: "Run a saved viewpoint and get the nodes and edges that answer its question. Cite the node IDs in your answer.",
      readOnly: true,
    },
    readOnly: true,
  },
];
