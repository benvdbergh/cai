// FEAT-031: the agent guide and the MCP tool descriptions name only registered tools.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OPERATIONS, QUERY_TOOLS, toolInputSchema } from "../api/operations.ts";
import type { JsonSchema } from "../api/schema.ts";

const GUIDE = readFileSync(join(process.cwd(), "methods", "agent-guide.md"), "utf8");

const TOOLS = new Set([...OPERATIONS.flatMap((op) => (op.tool ? [op.tool.name] : [])), ...QUERY_TOOLS.map((tool) => tool.name)]);
const VERB = /^(get|set|list|propose|create|retire|resolve|search|run|save|delete|decide|ingest|revert|extract|edit)_[a-z0-9_]+$/;
const BARE = new Set(["remember", "promote", "impact", "gap", "neighborhood", "related", "domain_tree"]);
const FRONT_MATTER_KEYS = ["entity_id", "related_entity_ids"];

/** Every property name in the registry's request and response schemas: parameter and field names. */
function propertyNames(): Set<string> {
  const names = new Set<string>(FRONT_MATTER_KEYS);
  const visit = (schema: unknown): void => {
    if (typeof schema !== "object" || schema === null) return;
    if (Array.isArray(schema)) return schema.forEach(visit);
    const node = schema as Record<string, unknown>;
    if (typeof node.properties === "object" && node.properties !== null) {
      for (const [name, child] of Object.entries(node.properties)) {
        names.add(name);
        visit(child);
      }
    }
    visit(node.items);
  };
  for (const op of OPERATIONS) {
    for (const params of [op.pathParams, op.query]) for (const [name, child] of Object.entries(params ?? {})) (names.add(name), visit(child));
    visit(op.body);
    visit(op.response);
  }
  for (const tool of QUERY_TOOLS) visit(tool.input);
  return names;
}
const KEYS = propertyNames();

/** Backticked names in Markdown that read as a tool: snake_case, a tool verb, or a bare tool word. Returns those not registered. */
function unknownToolsInGuide(markdown: string): string[] {
  const found = new Set<string>();
  for (const match of markdown.matchAll(/`([^`\n]+)`/g)) {
    const name = match[1]!;
    const looksLikeTool = /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/.test(name) || VERB.test(name) || BARE.has(name);
    if (looksLikeTool && !TOOLS.has(name) && !KEYS.has(name)) found.add(name);
  }
  return [...found].sort();
}

/** Names in plain prose that start with a tool verb, outside dotted setting keys. Returns those not registered. */
function unknownToolsInText(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(/(?<![\w.])[a-z][a-z0-9]*(?:_[a-z0-9]+)+(?!\w|\.\w)/g)) {
    const name = match[0];
    if (VERB.test(name) && !TOOLS.has(name) && !KEYS.has(name)) found.add(name);
  }
  return [...found].sort();
}

/** The descriptions in a tool's input schema, which the agent reads with the tool. */
function inputDescriptions(tool: string, schema: JsonSchema): { tool: string; text: string }[] {
  const out: { tool: string; text: string }[] = [];
  const visit = (node: unknown): void => {
    if (typeof node !== "object" || node === null) return;
    if (Array.isArray(node)) return node.forEach(visit);
    const record = node as Record<string, unknown>;
    if (typeof record.description === "string") out.push({ tool, text: record.description });
    if (typeof record.properties === "object" && record.properties !== null) Object.values(record.properties).forEach(visit);
    visit(record.items);
  };
  visit(schema);
  return out;
}

describe("FEAT-031 tool names", () => {
  it("AC-031.11: every MCP tool the agent guide names is a registered tool", () => {
    // covers: AC-031.11
    expect(unknownToolsInGuide(GUIDE)).toEqual([]);
    for (const name of ["propose_change_set", "propose_change", "get_node", "run_ingest", "neighborhood", "related", "domain_tree", "list_review_items"]) {
      expect(GUIDE).toContain(`\`${name}\``);
    }
    expect(unknownToolsInGuide("Ask `where_does_this_belong`, then `get_nodes`, `get_node` and `entity_id`.")).toEqual(["get_nodes", "where_does_this_belong"]);
  });

  it("AC-031.12: every tool that a tool description names is a registered tool", () => {
    // covers: AC-031.12
    const descriptions = [
      ...OPERATIONS.flatMap((op) => (op.tool ? [{ tool: op.tool.name, text: op.tool.description }, ...inputDescriptions(op.tool.name, toolInputSchema(op))] : [])),
      ...QUERY_TOOLS.flatMap((tool) => [{ tool: tool.name, text: tool.description }, ...inputDescriptions(tool.name, tool.input)]),
    ];
    expect(descriptions.length).toBeGreaterThan(TOOLS.size);
    const unknown = descriptions.flatMap(({ tool, text }) => unknownToolsInText(text).map((name) => `${tool}: ${name}`));
    expect(unknown).toEqual([]);
    expect(unknownToolsInText("Use propose_changes, or set review.max_batch_size and run_ingest.")).toEqual(["propose_changes"]);
  });
});
