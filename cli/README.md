# cli/

The `cai` operational CLI (FEAT-018; → blueprint/05-interfaces.md § Operational CLI). `cai help` lists the commands; `npm run cai -- <command>` runs it from this checkout.

- `commands.ts`: the commands (`serve`, `check [--staged]`, `backup`, `restore`, `ingest run [--full]`) and the list of 05's commands still to come.
- `main.ts`: the entry point.
