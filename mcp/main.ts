#!/usr/bin/env node
// cai-mcp entry point (FEAT-017): `cai-mcp [--workspace <folder>] [--profile <name>] [--no-start]`.
// An agent starts it as a stdio child process; stdout carries only MCP messages, logs go to stderr.
import { CaidClient, findWorkspace } from "../engine/api/index.ts";
import { McpServer, parseOptions, serveStdio } from "./server.ts";

const parsed = parseOptions(process.argv.slice(2));
if ("error" in parsed) {
  console.error(`cai-mcp: ${parsed.error}`);
  process.exit(2);
}
const workspace = findWorkspace(parsed.workspace);
if (!workspace) {
  console.error("cai-mcp: no workspace. Pass --workspace <folder>, set CAI_WORKSPACE, or start it inside a workspace folder.");
  process.exit(2);
}
const client = new CaidClient({ workspace, actor: "agent", profile: parsed.profile, startOnDemand: parsed.start });
await serveStdio(new McpServer(client), process.stdin, process.stdout);
