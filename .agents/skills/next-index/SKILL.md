---
name: next-index
description: Create or update a completed course's offline index.html after its exams are published. Connect exam results, maintain lesson navigation and preserve learner progress through course changes.
---

# Next index

Invoke `$next-index "<course directory>"`. Use the sibling next-lesson checklist parser and next-exam publication format. This is the final course-building step. Learners begin with zero completions even though every authoring checkbox is checked. The supplied interface follows the other course skills' en-US default.

## Establish readiness

Read the course checklist, exam inventory, published files and any requested exam list or count. Verify every planned exam and revision exists and publication has finished. When the course specifies no count, use its published set after accounting for all reservations and drafts. Report an outstanding lesson, exam or missing file before changing a published artifact. Creating the skill itself does not select a course.

## Prepare and reconcile

Run these commands using the absolute path to this skill's `scripts/workflow.mjs`. The course argument resolves from the Learning Studio library.

```sh
node <skill-dir>/scripts/workflow.mjs "<course directory>" plan
node <skill-dir>/scripts/workflow.mjs "<course directory>" publish
```

Between commands, inspect the UTF-8 candidate at `.work/next-index/plan.json`. The embedded `index-catalog` in the previous index is the published identity record. On an interrupted publication, resume **publish with the same plan**. A fresh plan replaces the working candidate.

- Check every lesson against its checklist row and actual HTML. Use the checklist's module and lesson order, and the requested exam order. Paths in the plan are literal course-relative names with forward slashes. The renderer encodes each segment.
- Preserve each surviving course, module, lesson and exam UUID across changes. File fingerprints, prior checklist keys, module membership and embedded exam identities provide matches. Inspect simultaneous moves, edits, ID reuse, splits and ambiguous matches. Correct UUIDs, files and ordering in the candidate using the prior catalog and course evidence. Give new items fresh UUIDs. Remove deleted items. When the evidence cannot distinguish a replacement from a rename, clarify that mapping before publication.
- Inspect all published HTMLs, including exams outside the usual Exams folder. Group published revisions of the same exam under one ID, with the current revision first. Each revision gets the integration and remains accessible. Confirm any known missing exam is an intended removal.
- For an unfamiliar exam format, inspect its actual finalization and result rendering. Adapt the result hook to receive its authoritative final percentage on manual or timed completion, and use the same receipt/export protocol as `next-exam/assets/index-result.js`. Exercise that format before publishing. For an existing unmanaged index, map its storage schema and identities and implement a one-time migration or portable import before replacing it.

Publish preflights links, coverage and supported runtimes, then writes only changed exam HTMLs and the root index. The exam adapter is reversible. The sibling publication validator checks its exact implementation and verifies the original reviewed bytes against the existing hash. Preserve the inventory, question usage and review manifests.

## Validate the result

Use an isolated course copy and browser profile for learner interactions. Open the real HTMLs via `file://` with networking disabled. Exercise these checks before delivery.

- Resolve every course and exam link on disk. Open course and module disclosures by keyboard. Open lessons in new tabs, repeat a click and reload or reopen the index. Verify counts, rounded percentages, the first green check and the final module/course checks. Compare the palette and layout against a lesson and exam at desktop and narrow widths.
- Finish a linked exam manually and by timeout. Check a zero score, a later lower score and a partial attempt. Open a standalone exam and import its exported receipt. Reopen the results from review and reimport an older receipt. Verify only the latest completed attempt counts.
- Accept and cancel each reset independently. Check unrelated lessons and exams, including after reload. Block browser storage, export progress, reopen and restore it. Test with the index tab closed or refreshed before the exam finishes.
- With saved progress, reorder, rename, move, add and remove items in the copy. Publish and reopen at the same index path. Check surviving results and deleted records, publish a second time and compare file hashes. Run next-exam's published validation when its workflow state is present.

Only the index accesses its own browser storage. Automatic synchronization uses the exam window, a per-launch random channel, receipt validation and acknowledgement. Direct launches or unavailable communication use a JSON download and import. Local-file browser storage varies. Export progress before moving the course, changing profiles or closing a session with storage disabled. [MDN localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage) and [postMessage](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage).

Deliver the index link, module/lesson/exam counts and the checks actually run. Explain how to import an exam result or restore an exported backup when relevant.
