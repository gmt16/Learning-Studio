---
name: next-index
description: Create or update a course's offline index.html after each completed lesson or published exam, including revisions. Connect exam results, maintain lesson navigation and preserve learner progress through course changes.
---

# Next index

Invoke `$next-index "<course directory>"`. Use the sibling next-lesson checklist parser and next-exam publication format. The first completed lesson is enough to create the index. Learner progress starts at zero and is independent of authoring status. The supplied interface follows the other course skills' en-US default.

## Establish readiness

Use the completed `[X]` checklist lessons and published exam files available now. Pending or reserved topics, draft exams and planned exam counts do not delay indexing. If an exam is mid-publication, retry once its publication transaction finishes. A completed lesson must resolve to its actual HTML before publishing.

## Prepare and reconcile

Run these commands using the absolute path to this skill's `scripts/workflow.mjs`. The course argument resolves from the Learning Studio library.

```sh
node <skill-dir>/scripts/workflow.mjs "<course directory>" plan
node <skill-dir>/scripts/workflow.mjs "<course directory>" publish
```

For a lesson with a differently named checklist, append `--checklist "<filename.md>"` to both commands. Between commands, inspect the UTF-8 candidate at `.work/next-index/plan.json`. The embedded `index-catalog` in the previous index is the published identity record. On an interrupted publication, resume **publish with the same plan**. A fresh plan replaces the working candidate. If another lesson or exam finished between planning and publication, regenerate the plan from the current files and retry.

- Resolve ambiguous lesson-to-file matches and apply the requested exam order. Publication verifies module and lesson order against the checklist. Paths in the plan are literal course-relative names with forward slashes. The renderer encodes each segment.
- Preserve each surviving course, module, lesson and exam UUID across changes. File fingerprints, prior checklist keys, module membership and embedded exam identities provide matches. Inspect simultaneous moves, edits, ID reuse, splits and ambiguous matches. Correct UUIDs, files and ordering in the candidate using the prior catalog and course evidence. Give new items fresh UUIDs. Remove deleted items. When the evidence cannot distinguish a replacement from a rename, clarify that mapping before publication.
- The scan locates published revisions throughout the course. Publication orders each exam's revisions newest first. For each `missingRevisions` entry in the plan command output, locate the file and replan. For a confirmed intentional removal, add its exact `id@revision` (e.g. `exam-001@2`) to `omittedRevisions` in the candidate. The index remembers that decision while the revision is absent. For older exams without inventory records, compare the prior catalog's files with the candidate and confirm any removal before publishing.
- For an unfamiliar exam format, inspect its actual finalization and result rendering. Adapt the result hook to receive its authoritative final percentage on manual or timed completion, and use the same receipt/export protocol as `next-exam/assets/index-result.js`. Exercise that format before publishing. For an existing unmanaged index, map its storage schema and identities and implement a one-time migration or portable import before replacing it.

Publish preflights links, coverage and supported runtimes, then writes only changed exam HTMLs and the root index. The exam adapter is reversible. The sibling publication validator checks its exact implementation and verifies the original reviewed bytes against the existing hash. Preserve the inventory, question usage and review manifests.

## Validate the result

After each publication, verify the root index exists, every catalog link resolves and the newly completed lesson or published exam revision is present at its actual path. Apply exam checks when published exams exist. For changes to the index interface or progress handling, exercise the following on an isolated course copy and browser profile via `file://` with networking disabled.

- Resolve every course and exam link on disk. Open course and module disclosures by keyboard. Open lessons in new tabs, repeat a click and reload or reopen the index. Verify counts, rounded percentages, the first green check and the final module/course checks. Compare the palette and layout against a lesson and exam at desktop and narrow widths.
- Finish a linked exam manually and by timeout. Check a zero score, a later lower score and a partial attempt. Open a standalone exam and import its exported receipt. Reopen the results from review and reimport an older receipt. Verify only the latest completed attempt counts.
- Accept and cancel each reset independently. Check unrelated lessons and exams, including after reload. Block browser storage, export progress, reopen and restore it. Test with the index tab closed or refreshed before the exam finishes.
- With saved progress, reorder, rename, move, add and remove items in the copy. Publish and reopen at the same index path. Check surviving results and deleted records, publish a second time and compare file hashes. Run next-exam's published validation when its workflow state is present.

Only the index accesses its own browser storage. Automatic synchronization uses the exam window, a per-launch random channel, receipt validation and acknowledgement. Direct launches or unavailable communication use a JSON download and import. Local-file browser storage varies. Export progress before moving the course, changing profiles or closing a session with storage disabled. [MDN localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage) and [postMessage](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage).

Deliver the index link, module/lesson/exam counts and the checks actually run. Explain how to import an exam result or restore an exported backup when relevant.
