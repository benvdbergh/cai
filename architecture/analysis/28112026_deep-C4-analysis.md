The review covered the CAI repository at `c:\Users\vandenbb\repos\cai`: the caid process, the CLI, cai-mcp, and the Studio. The running shape is sound. One loopback process writes the graph, and the other three processes call it. The improvements below are the places where two copies of a rule disagree, or a write happens after the product said it would wait.


## Blocking

These can write the wrong graph, write outside the vault, or bump the model version twice.

1. **Make cardinality-one close the same set of edges in both paths.** Below the trusted threshold, `proposeEdge` in `engine/graph/edges.ts` records only the first other current edge. `realize` in `engine/graph/state.ts` closes every current non-rejected match. Accepting the queued successor can leave two current edges for a one-to-one relation. `acceptEdge` also closes `props.supersedes` without checking type, source, or state. Realization should refuse a `rejected` edge the same way accept and supersede already do.

2. **Put the JSON-versus-string flag in the schema fingerprint.** `columnsDdl` in `engine/store/schema.ts` hashes only `` `prop` STRING ``. A property that changes from a plain string to JSON text keeps the same fingerprint, so `openStore` does not throw `model-changed`. Reads then parse a raw string as JSON, or writes stringify into a column that already holds raw strings.

3. **Keep a queued `ingest.apply` from changing what the graph already knows.** An agent apply at `propose` stores a waiting note with `props.ingest_proposal`. That note is the review-queue entry, so caid must keep that write. `storeWaitingNote` in `engine/ingest/plan/apply.ts` calls `replaceNode` for a note that is already in the graph. That call sets the title to the path and replaces the confidence, the props, `content_hash`, `note_kind` and `front_matter`. The queued notes are also written when `proposals.queue` returns `queue`. Merge `ingest_proposal` into the existing node with `updateNode`. Write the queued proposals only when `proposals.queue` executes.

4. **Make model apply idempotent in `applyProposal`.** `onApply` in `studio/src/views/review/View.tsx` posts `/model/apply` and then posts review confirm. Confirm in `engine/caid/routes-027.ts` calls `applyProposal` again. `routes-022.ts` checks `status: "applied"`, but `routes-027.ts` and `applyProposal` do not. The version therefore increases by two. Return the current version from `applyProposal` when the stored proposal is already applied (FEAT-022 behaviour 16).

5. **Refuse a watch path that is a directory junction.** `listInbox` and `pasteInbox` in `engine/ingest/inbox/inbox.ts` open `join(vaultRoot, watchFolder)` with `readdir` and `writeFile`. A junction is followed, so the paste file and the listed notes land outside the vault. A child junction found while walking a real directory is already skipped.
   *Blueprint:* FEAT-029 behaviour 9, and 05 § 9.

6. **Keep note columns on waiting notes.** `storeWaitingNote` in `engine/ingest/plan/apply.ts` writes `note: { path }`. `replaceNode` then clears `content_hash`, `note_kind` and `front_matter` on a note that is already in the graph. The vault file has not changed, so the connector cursor does not report it again, and the columns stay empty. The relink pass reads `front_matter`, so `related_entity_ids` on that note is lost. A hub note also loses `note_kind: hub`. Keep the stored columns, or write them from the file.

7. **Refuse a placement that is shared by two notes or already holds a file.** `writePlacement` in `engine/ingest/plan/apply.ts` renames onto the destination without a check. Node's `rename` replaces an existing file on both POSIX and Windows. An earlier executed note, or an unrelated vault file at that path, is overwritten. `prepare` then gives the earlier note a hash of bytes that are no longer at that path. Check every placement before the first move.
   *Blueprint:* FEAT-023 behaviour 16.

8. **Reject a cross-drive placement before it becomes a plan row.** On Windows, `placementFor` in `engine/ingest/plan/plan.ts` keeps `D:/outside/teams/a.md` when `path.relative` returns another drive. The `..` check does not catch that string. The later `mkdir` throws, so the bytes stay in the vault, and the plan row is still wrong. Reuse the `fileIsUnder` rule in `default-classify.ts` instead of a string test.

## Important

### Trust boundary and who may write

9. **Run the autonomy gate from the operation registry.** The dispatcher never reads `actionClass`. Each handler calls the gate itself. `revert_ingest_batch` is an MCP tool with no action class and no gate (`engine/caid/routes-026.ts`), so an agent revert always executes. Backup, `ingest.run` and paste are also ungated. They have no MCP tool, so no agent reaches them today. An agent on `model.apply` or `ingest.decide` is refused when blocked and queued otherwise.
   *Blueprint:* FEAT-016 behaviour 3 and FEAT-026 behaviour 10.

13. **Restrict the session file before writing the token.** On Windows, mode `0600` does not change the DACL. `engine/caid/service.ts` writes `.state/caid.json`, then runs `icacls`. A crash in that gap leaves the token with the directory’s inherited access.

14. **Wait for in-flight handlers before `store.close()`.** `stop` waits for ingest and the daily timers, then closes the store. `closeAllConnections` runs first. A handler between two store calls can lose the later write. A rejected `stop` also skips the CLI exit, so the session file can remain.

15. **Use the strict session parser in `readSession`.** Pid `0` is treated as a live caid because `process.kill(0, 0)` succeeds on Windows. Any JSON number is accepted as a port. The client can skip startup and dial `127.0.0.1` on that port with the bearer token. `readSessionRecord` already rejects a non-positive pid and a port outside `1..65535`.

16. **Reject more than one statement in `readQuery`.** With empty parameters, `LadybugStore.readQuery` sends the text through `query()`, which runs several statements. Only engine code and catalog templates call it, and `checkTemplate` already refuses `BEGIN`, `COMMIT` and `ROLLBACK`. FEAT-004 says the method runs one statement. Use `prepare` for every call, or refuse a second statement, so a later caller cannot end the read-only transaction.
    *Priority:* low. This is defense in depth.

17. **Gate MCP registration on workspace trust.** The Studio starts caid only in a trusted window (06 § Processes, AC-048.4). `studio/src/host/mcp.ts` does not check `isTrusted`, and `cai-mcp` can start caid on the first tool call. `studio/package.json` declares no `capabilities.untrustedWorkspaces`. Declare `supported: false`, and check `isTrusted` in the provider. Refuse `/control/*` in the webview bridge (`safePath` lets `POST /control/stop` through). The packaged webview calls caid only through the bridge, so remove `connect-src` from the packaged CSP.

18. **Bound the Ladybug extension download.** The first `openStore` runs `INSTALL vector` and `INSTALL fts` when `CAI_LBUG_EXTENSION_DIR` is unset. The user accepted this download (07 · A9). The call has no timeout, so a blocked network can hang caid at the store step. Add a timeout. On failure, show an error that names `extension.ladybugdb.com` and `CAI_LBUG_EXTENSION_DIR`.

### Store lock and backup

19. **Make lock reclaim exclusive, and delete only this process’s file.** `acquireLock` in `engine/store/lock.ts` treats a lock whose pid is this process as stale when the path string differs (`c:\Ws` versus `C:\ws`, or a symlink). Two processes that both read a dead pid can `rmSync` each other’s new file. The winner then holds the database with no lock. `release` always deletes the path. The same hole lets a same-process `restoreGraph` rename `db` while the store is still open.

20. **Require a bare file name in a backup manifest.** `importGraph` joins `manifest.files[].file` onto the backup folder. `../secret.parquet` is read by `COPY FROM`. Export itself writes only `tNNN.parquet`.

21. **Resolve `backup.dir` before the `.state` check.** The refusal is lexical. A junction that points at `.state` is accepted, and later deletes follow the link. Retention does not delete the live database by name.

### Ingest durability

22. **Make a failed apply leave a state that a person can retry or revert.** `applyVault` records a commit when it writes a file, through a move or a front matter change. It records nothing when it writes only the graph. `storeWaitingNote` writes before the file moves, and link writes sit outside the `atomic` block. A failure in the `writePlacement` loop leaves moved files with no commit. A failure to write the batch file runs `git reset --mixed`, which leaves file changes in the worktree and graph notes in place with no `CAI-Batch` commit. On a failed commit or record write, append a pending record (`appendPendingBatch`, `commit: null`) instead of resetting. Put the link writes in the same transaction as the notes.
    *Blueprint:* FEAT-026 behaviour 11.

23. **Stop revert from rewriting the repository.** Every Git call inherits `GIT_DIR`, `GIT_WORK_TREE` and `GIT_INDEX_FILE` from `process.env`. The `--show-toplevel` check honors `GIT_WORK_TREE`, so a split pair passes the check, and commit, revert and reset then run against another repository. Remove these variables from `GIT_ENV`. If `git revert --abort` fails, do not say "Nothing changed". If the batch-file write fails after a revert, `git reset --hard` runs with no path limit. Keep the revert commit and report the failure instead.

24. **Normalize batch paths read from the batch file.** `parseRecord` accepts any non-empty string, and `sharesFile` compares exact strings. A hand-edited record such as `vault/./ops/harbor.md`, or the directory entry `vault/ops`, does not match `vault/ops/harbor.md`. Apply itself always writes normalized paths. Run `normalizeFile` in `parseRecord`, and treat a directory entry as a prefix.

25. **Do not advance the ingest cursor when relink fails.** The catch in `engine/ingest/ingest.ts` swallows any error, including an unreadable file that is still in the vault. The cursor is saved. That note never gets its `DESCRIBES` link, and the next run does not try again.

26. **End front matter only on a column-0 closer.** `parseNote` treats any trimmed `---` or `...` line as the end. A later `entity_id` becomes body text, and the partial mapping is kept with no error. `renderNote` in `apply.ts` and `bodyLines` in `extract.ts` use the same rule, so apply writes the rest of the old front matter into the body.

27. **Do not treat a tab as a three-space fence indent.** CommonMark counts a tab as four spaces, so the line is not a closing fence. `extractCandidates` closes the fence anyway, returns the next cue inside it, and drops the cue after the real closer.

28. **Compare the classify floor to the real score.** `Math.round(floor * 100)` lets a floor of `0.401` accept a score of `0.40`. A tie whose names collate as equal (`café` in NFC and NFD under nl-BE) follows model order, so the proposed type can flip when the type list is reversed.

29. **Load expectations before a type remove or rename.** `proposeFromContent` starts from an empty expectation list. Apply merges by id, so disk rows that name the old type stay. The live YAML write is also one file at a time. A stop between `domains.yaml` and `types.yaml` can leave a mix `loadModel` still accepts. A `version.yaml` that exists and does not parse becomes version 0, and the next apply writes version 1.

30. **Confirm one review item per working node.** `listReviewItems` can emit both `promotion:<id>` and `merge:<id>`. Bulk accept runs the merge first, `promote` throws, and the shared transaction rolls back every confirm in that batch. A rejected classification also drops the note from the unlinked list, so it has no review action. `remember` resolves the title before its transaction, so two overlapping calls can each create a `MEM-` node.
    *Blueprint:* FEAT-027 behaviours 21 and 22.

31. **Graduate from a clean pair of files.** `graduateFolder` writes the JSON, then replaces `workspace.yaml`. A throw on the YAML write leaves the two gates disagreeing. The dirty YAML then blocks every later batch revert. A folder already stored as `../org` or `C:/org` is copied into `validation.enforced_folders` on the next graduation. A new value of that shape is already rejected. A successful graduation also changes the tracked `workspace.yaml`. `vaultDirty` refuses on any changed path outside `.state`, so batch revert stays blocked until the person commits that file. FEAT-026 behaviour 7 names only vault files.

### Search, embeddings, and Studio truthfulness

32. **Filter search candidates before fusion.** Fusion ranks unfiltered full-text hits, while the vector list is already filtered by layer. Discarded working and target rows still lower a baseline hit's reciprocal rank. Each returned hit also adds one to `use_count` by read-then-write, so two searches at the same time can lose a count. Rerun `npm run benchmark:caid` after the fix (Phase 1 exit gate).
    *Blueprint:* FEAT-008 behaviours 2 and 6, and 04 § 9.

33. **Give query and document embeds separate failure caches.** A 15-second query timeout in `engine/embed/provider.ts` is stored for 30 seconds. A document call in that window fails immediately and never gets the 120-second model-load budget. Ingest then turns embedding off for the rest of the run. The host stays `127.0.0.1`.
    *Blueprint:* FEAT-019 behaviour 4.

34. **Show fixture data as a sample.** Graph explorer, front matter, and notifications render built-in rows with no sample label while the shell lists them as enabled. Health shows score 85 and “4 minutes ago” from `healthFixture`. Completeness and viewpoints already say the data is a sample. On a live domain-tree error, the domains view keeps the fixture bundle and leaves `source` as `"live"`.
    *Blueprint:* FEAT-047 behaviour 32, and 02 § 8.

35. **Fix the domains and vocabulary reads before adding routes.** A `domain-tree` with two parents for one id draws two nodes with the same id. The folder column shows the domain root, then a false drift mark, and Move only reaches “no route.” `deprecated` and `archived` stay unmarked. Rejected edges are drawn as current. An inverse term such as `OWNED_BY` is shown in the stored direction, so the reading runs backwards.

36. **Make `useCaidLoad` honest on error.** In probe mode, every `TypeError` counts as caid down, so a parser throw after caid answered shows the fixture. On error, `data` holds the fixture while `source` is `"live"`. The views render the error state today, so this is a trap for later callers. `DropZone` leaves `preventDefault` to its caller, and the only caller calls it. `studio/src/ui/debug.log` is a tracked crash log.

37. **Close the working-memory and ingest wording gaps.** Working memory: no route lists the working layer (FEAT-040), but the live empty state says "No working items." Say that the list shows only items added in this session. Ingest: the view posts scan and plan on open. A failed `GET /ingest/items` says "caid is down" even when caid answered with an error. Confirm on fixture data returns with no notice. A successful live confirm leaves the button up, so a second click sends `dry_run: false` again.
    *Blueprint:* FEAT-035 behaviours 2 and 25.

38. **Fix the viewpoints screen before it is wired to caid.** The pipeline handoff drops `dry-run: true`. Applied diagram edges disappear. Graph mode computes edges and does not draw them. A property measure always scores 0. A drag that ends outside the canvas keeps going. Saves stay in React state, and the fixture label is already on screen.

### CLI

39. **Share one workspace rule, one parser, and one one-shot open.** On the non-staged path, `check` takes the writer lock when enforced folders are set and `.state/db` exists, and it omits embedding dimensions. `session` and `sync-agents` leave `run` before the shared parser, so `--help` and the workspace check differ. `--staged=true` and `--full=true` are ignored because the flag must be boolean `true`. `--workspace=/data/proj=backup/ws` keeps only `/data/proj`, and `restore` can replace that graph. `check --staged` reads the vault root from the working tree, then checks the index copy. A failed `checkout-index` is reported as “not a Git repository,” and the temp copy can remain. `cai check -staged` and `cai backup -h` run the real command.

## Lower severity

These are real, and they should ride along with the change that owns the file.

- **Reject a non-finite confidence and require a file count** (was point 10). In `engine/autonomy/gate.ts`, a `NaN` confidence is not below any threshold, so it is not held. No HTTP body can carry `NaN` today. `notes.edit` and `nodes.organize` treat a missing `files` count as zero. No route uses these classes yet. Make `decide` refuse both before a route adds them.

- cai-mcp ignores unknown command-line options, so a misspelled `--no-start` still starts caid. Tool arguments are validated. An empty caid body disappears from the tool result. A throw from `output.write` leaves `pending` rejected, so `done` never runs. Duplicate tool names raise no error, and the server keeps the last binding. `destructiveHint` is `!readOnly`, so the purely additive `propose_model_change` is advertised as destructive.

- `POST /graph/query` has no row cap. Put the cap on that response. `readQuery` is also used by ingest and backups, which need every row.
  *Blueprint:* FEAT-016 behaviour 8, and 05 § 3 (P2).

- Settings Retry and Reload clear a notice and do not reload. Illegal autonomy levels are clamped in the draft, so a later write-from-diff would leave the raw value in the file. There is no write today.

- **Run caid's batch Git commands without the workspace hooks.** caid runs `git commit` and `git revert` through `execFileSync`, which blocks the event loop. The post-commit hook documented in 05 §14 calls `cai ingest run`, which dials the blocked caid. The CLI sets no timeout, so the call can hang. `--no-verify` does not help: it skips only pre-commit and commit-msg, and `git revert` has no such option. Pass `-c core.hooksPath=<empty folder>`, or run Git asynchronously and skip a re-entrant `ingest run` with an environment marker. `checkout-index` puts every staged path on the command line and can pass the Windows length limit. Use `--stdin -z`.

- 05 and 04 say that model apply migrates the live database. FEAT-022 scopes that out, and apply only returns the schema plan. Mark that step as not built. Jira, the keychain, `GET /events` and `cai migrate` are planned and tracked in 07; D40 already limits hosted embeddings.

## What is already in good shape

caid binds `127.0.0.1`, compares the bearer token in constant time, and keeps a second process out while the recorded pid is alive and the path string matches. Callers cannot pass Cypher through the catalog. The embedding host is a constant. Company names are not in `engine/model/`, `schema/`, or `methods/`. The session log stores paths and graph-call names, not note bodies. `cai sync-agents` writes skills under the workspace. The packaged Studio webview does not receive the session token.

