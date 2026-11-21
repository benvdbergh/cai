# mcp/

The cai-mcp server (FEAT-017; → blueprint/05-interfaces.md): MCP over stdio, a stateless proxy to caid. Its tools come from the operation registry in `engine/api/operations.ts`, so a new endpoint with a `tool` entry appears here without changes to this folder.

- `server.ts`: the protocol (`initialize`, `ping`, `tools/list`, `tools/call`) and the line-delimited stdio transport.
- `main.ts`: `cai-mcp [--workspace <folder>] [--profile <name>] [--no-start]`, or `npm run cai-mcp -- …`. Starts caid on demand unless `--no-start`.

Register it with an agent as a stdio server whose command is `node <platform>/mcp/main.ts --workspace <workspace>`.
