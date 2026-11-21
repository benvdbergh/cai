#!/usr/bin/env node
// cai entry point (FEAT-018). Usage: cai <command> [options]; `cai help` lists the commands.
import { run } from "./commands.ts";

process.exitCode = await run(process.argv.slice(2), { out: (l) => console.log(l), err: (l) => console.error(l) });
