---
id: DEV-001
title: Windows kill does not run caid's clean stop
status: open
blueprint_ref: FEAT-005 Scope and AC-005.9
review_by: Phase 2
---

## What the blueprint says

FEAT-005 (Scope and AC-005.9): the start script calls `startCaid` and stops it on SIGINT or SIGTERM. Stopping means caid stops accepting requests, closes the store, and removes `.state/caid.json` and the lock. AC-005.9: after a stop, the port is closed, `.state/caid.json` and `.state/db.lock` are gone, and a new caid can start on the workspace.

## What the code does

`cai serve` listens for SIGINT and SIGTERM, and on Windows also for SIGBREAK (Ctrl+Break). The handler calls `caid.stop()`, which closes the server and the store and deletes `.state/caid.json`.

On Linux and macOS, SIGINT and SIGTERM reach that handler, `caid.stop()` finishes, and the process exits 0.

On Windows, a kill from another process does not. `child.kill("SIGTERM")`, `child.kill("SIGINT")`, and `process.kill(pid, "SIGTERM")` end the process with TerminateProcess. Node emits no signal, `exit` handlers do not run, and `.state/caid.json` and the lock stay on disk. `readSession` still treats a dead pid as no running caid. `child.kill("SIGBREAK")` does not deliver SIGBREAK either: `child.kill` terminates the process, and `process.kill(pid, "SIGBREAK")` returns ENOSYS.

A console Ctrl+C delivers SIGINT, and a console Ctrl+Break delivers SIGBREAK. Both run `caid.stop()`. Those are the Windows stops that remove the session file.

## Why

Windows has no POSIX signals. libuv implements SIGTERM, SIGINT, and SIGKILL as TerminateProcess, which the target process cannot catch. SIGBREAK is only the console Ctrl+Break event; Node can listen for it, and nothing in `child.kill` / `process.kill` sends it.

Checked on Node 24.13.1. A process that appended to a log on SIGINT, SIGTERM, SIGBREAK, and `exit` wrote none of those lines after `child.kill("SIGTERM")`. The same listener wrote `SIGBREAK` and exited 0 when `GenerateConsoleCtrlEvent(CTRL_BREAK_EVENT)` was sent to a process started with `CREATE_NEW_PROCESS_GROUP | CREATE_NEW_CONSOLE`.

A handler inside caid cannot run after TerminateProcess. The Windows branch of `cli/cli.test.ts` expects `.state/caid.json` to remain after `child.kill("SIGTERM")`.

## Resolution plan

The Studio stop path is built (FEAT-048). A kill from another process still skips `caid.stop()`. That kill leaves `.state/caid.json` and the lock. `acquireLock` removes a dead lock. The Studio removes a leftover session file after that pid is gone. Console Ctrl+C and Ctrl+Break still run `caid.stop()`.

## Follow-up

FEAT-048 adds a loopback control.
The Studio sends `POST /control/stop` with the session token.
That call runs `caid.stop()`.
On Windows the Studio does not use SIGTERM for a graceful stop.
After the pid is gone, the Studio removes a leftover `.state/caid.json`.
It does not remove the file while the pid is alive.
`acquireLock` still removes a dead lock.
