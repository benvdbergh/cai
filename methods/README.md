# methods/

Agent-neutral guidance: one agent guide, and `domains/` with one example method per reference domain plus a template (→ blueprint/04-architecture.md § Engine and workspace boundary).

Methods hold guidance only, never a company fact or type name. The reference domain names (→ blueprint/03-domain-data.md § Domains) are the one exception allowed here.

## Files

1. `agent-guide.md` tells an agent how to use CAI through `cai-mcp`. It is the text of the CAI agent skill: `cai sync-agents` writes it with a header from the workspace model (FEAT-031), and the Claude Code plugin carries it as `plugin/skills/cai/SKILL.md` (FEAT-076). Run `npm run gen:plugin` after you change it.
2. `domains/` holds one example method per reference domain. Read it when you model a domain.
3. `domains/template.md` is the example for a domain that the workspace invents.
