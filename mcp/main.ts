#!/usr/bin/env node
// cai-mcp entry point (FEAT-017): `cai-mcp [--workspace <folder>] [--profile <name>] [--no-start]`.
// An agent starts it as a stdio child process; stdout carries only MCP messages, logs go to stderr.
import { CaidClient, findWorkspace } from "../engine/api/index.ts";
import { McpServer, serveStdio } from "./server.ts";

const argv = process.argv.slice(2);
const value = (flag: string) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : undefined;
};
const workspace = findWorkspace(value("--workspace"));
if (!workspace) {
  console.error("cai-mcp: no workspace. Pass --workspace <folder>, set CAI_WORKSPACE, or start it inside a workspace folder.");
  process.exit(2);
}
const client = new CaidClient({ workspace, actor: "agent", profile: value("--profile"), startOnDemand: !argv.includes("--no-start") });
await serveStdio(new McpServer(client), process.stdin, process.stdout);
