---
id: FEAT-030
title: Per-folder enforcement
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-25
docs: [01, 03, 06]
source: Phase 2 task "Per-folder enforcement" (07 · Phase 2 — Model and ingest)
---

# FEAT-030 · Per-folder enforcement

## Problem & outcome

01 · Ingest graduates a folder at `ingest.coverage_target`. A graduated folder raises an error for a new unlinked note. This feature computes that coverage and stores the graduation. Graduation writes `validation.enforced_folders`. `cai check` blocks Tier 1 errors and new unlinked notes in those folders.

## Scope

**In:** Coverage per folder. Graduation when coverage reaches the target. The file `.state/enforced-folders.json`. The setting `validation.enforced_folders`. `cai check` blocks Tier 1 errors and new unlinked notes in an enforced folder. An error for a new unlinked note in a graduated folder. A warning for every other unresolved note. `blocks` false on a warning.

**Out:** A block on a Tier 1 link during ingest. An HTTP path. Company data in this repository.

## Behaviour

1. **Folder.** The folder of a note is the parent folder of its vault path. Store the name with `/`. A child folder is a separate folder. The vault root folder name is empty.
2. **In scope.** Count a note node in that folder. Do not count a hub note (`note_kind` hub). Do not count an archived note. Do not count a note in an excluded folder. Do not count a note on a dot path.
3. **Resolved.** A current DESCRIBES edge to an entity resolves the note. The mark `props.ignored` true also resolves the note (FEAT-013, FEAT-021). Count an unlinked note that is not ignored as unresolved. Count a note that is linked and ignored once. Coverage is the resolved share of the in-scope notes. A folder with no in-scope notes has coverage 1. Compare the counts, so 19 of 20 meets 0.95. Do not count a closed DESCRIBES edge as a link.
4. **Target.** The default of `ingest.coverage_target` is 0.95. Read the key from `workspace.yaml`. A missing key keeps 0.95. The value must be a number from 0 to 1. Refuse any other value.
5. **Graduate.** Do not graduate a folder during a coverage read. Do not graduate a folder below the target. Do not graduate an excluded folder. Do not graduate a dot folder. When coverage reaches the target, write one record. The record holds the folder, the time, the coverage, and the in-scope note ids. Write that folder to `validation.enforced_folders`. A second call keeps that record. Do not replace the note ids.
6. **Check.** Do not block on a warning. Do not refuse a graph write in this check. A folder that is not enforced reports a warning for an unlinked note. A graduated folder reports an error for a new unlinked note. A new note has an id that is not in the graduation record. The error sets `blocks` to true. The finding code is `note.unlinked`. A note in the graduation record stays a warning. An ignored note has no finding. A hub note has no finding. A new workspace enforces nothing.
7. **File.** The file is `.state/enforced-folders.json` in the workspace. A missing file means no folder is enforced. Do not treat a bad file as empty. The read fails when `version` is not 1 or a record is not usable. Git ignores `.state/`. Do not commit company data.
8. **Commit gate.** `cai check` reads `validation.enforced_folders`. It blocks Tier 1 errors in those folders. It blocks a new unlinked note in those folders. A warning does not block.

The file shape is:

```json
{
  "version": 1,
  "folders": [
    {
      "folder": "org",
      "graduated_at": "2026-11-24T12:00:00.000Z",
      "coverage": 1,
      "note_ids": ["NOTE-aaaaaaaa-bbbb"]
    }
  ]
}
```

`folder` is the vault-relative folder. An empty string is the vault root. `graduated_at` is UTC ISO 8601. `coverage` is the share at graduation. `note_ids` lists the in-scope note ids at that time. The file does not store note text.

## Acceptance criteria

- AC-030.1: Given linked, ignored, hub, unlinked, and closed-link notes, when coverage is read, then hubs are excluded and a closed link is unresolved. An ignored note is resolved. A child folder is a separate count.
- AC-030.2: Given no `ingest.coverage_target`, when the target is read, then the value is 0.95. A set value replaces 0.95. A value outside 0 to 1 is refused. 19 of 20 meets 0.95.
- AC-030.3: Given coverage below the target, when graduate runs, then the state file is absent. Given coverage at the target, when graduate runs, then the folder record is stored.
- AC-030.4: Given a graduated folder, when graduate runs again, then the first time and the note ids stay.
- AC-030.5: Given a folder that is not enforced, when an unlinked note is checked, then the finding is a warning and `blocks` is false.
- AC-030.6: Given a graduated folder and a new unlinked note, when the note is checked, then the finding is an error and `blocks` is true. A new linked note has no finding.
- AC-030.7: Given a graduated folder, when an unlinked note from the graduation set is checked, then the finding is a warning and `blocks` is false.
- AC-030.8: Given a graduated folder, when a new ignored note or a new hub is checked, then there is no error.
- AC-030.9: Given an excluded folder, when coverage is read, then its notes are not in scope, and graduate refuses that folder.
- AC-030.10: Given a missing state file, when enforced folders are read, then no folder is enforced. Given a file that is not version 1, when it is read, then the read fails.

## Open questions

Proposed defaults, used by this feature unless the product owner decides otherwise:

- **A queued note is not resolved here.** 01 counts a queued note as resolved. The review queue is not a store yet. This feature does not count a queued note as resolved.
- **An archived note is out of coverage.** Ingest archives a deleted note. 01 does not say to drop archived notes. This feature leaves them out because they are not in the folder.
- **An empty folder has coverage 1.** A folder with no in-scope notes can graduate. The next new unlinked note is then an error.

## Implementation notes

Built in `engine/ingest/folders/` with this proposal. Tests in `engine/ingest/folders/enforce.test.ts` name their `AC-030.n`.

- `folderOf`, `readCoverageTarget`, `meetsCoverageTarget`, `coverageByFolder`, and `folderCoverage` report coverage. They do not write the state file.
- `graduateFolder` writes `.state/enforced-folders.json` and `validation.enforced_folders` when the folder can graduate.
- `readEnforcedFolders` reads that file. `folderFindings` reports each unresolved note.
- `cai check` calls `commitGateFindings`. It blocks Tier 1 errors and new unlinked notes in `validation.enforced_folders`.
- No HTTP path is added. 05 does not name one.
