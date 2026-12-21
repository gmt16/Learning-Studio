---
name: next-exam
description: Align and save course-specific exam preferences, resume an interview, simulate a series or publish one offline mock exam from completed lessons. Reuse the reviewed inventory, coverage policy and publication history on later runs.
---

# Next Exam

Invocation: `$next-exam "<course-directory>"`. One chat per exam is a suggestion for keeping context together. Users can switch chats or work on multiple exams in one chat. Continue in the current chat without asking permission to switch or requesting the original chat key. Keep all course artifacts in that directory. Default exam content and UI to **en-US**; change language only at the user's request. Respond and write review notes in the user's language.

This skill requires the sibling `next-lesson` parser, I/O helpers and palette. It reads saved lesson HTML, not Anki cards or previously generated exams, as the question bank. The course checklist defines scope/version and exam requirements. Use scripts for extraction, identity, allocation, rendering, timing, scoring, history and publication; use agent judgment for self-containment, technical correctness, repairs, domain mapping and semantic duplicates.

`W` below means `node <absolute-skill-dir>/scripts/workflow.mjs "<course-directory>"`. Course arguments resolve from the library; JSON/report paths resolve from the course root. Read [workflow.md](references/workflow.md) once for command and JSON contracts. Execute helpers without rereading implementations unless diagnosing a failure.

## 1. Check the course and select the exam

Run `W inspect`. Every lesson must be complete and its HTML present. If any topic is pending/reserved or a file is missing, report the affected topics and stop; no partial exam or inventory generation. An `[X]` records completed authoring, not the student's learning performance.

For planning only, run `W preview` after inspection. It reads lesson quizzes in memory. Report provisional counts separately and stop before reserving an exam, writing a profile or publishing unless the user asks to save the alignment. To save preferences without generating an exam, sync, review and follow the interview below without starting an exam.

For generation, run `W sync` to reconcile changed lessons. Use the current chat ID or a stable key for this chat as `<chat>`. Identify the requested exam from the course records and filenames. Ask which exam only if the target is ambiguous.

- Run `W start <chat>` to resume this chat's last selection for the course or reserve an exam when there is no matching selection.
- To continue an existing exam in any chat, run `W start <chat> <id>`. For a requested correction to a published exam, use `W revise <id> <chat>` directly.
- When the user asks for another exam, run `W start <chat> --next` once. Keep the returned ID. On retry omit `--next` and check `W status <id>`. Never allocate a different exam to escape a failure.

Read `W alignment` after sync. Use the inventory and workflow status before asking anything. For a new course, begin section 3 with scope and language before reviewing the bank, then finish the interview after review. Reopen an existing published exam only for the requested correction, preserving its settings and order. Corrections skip the interview and the series.

## 2. Reconcile and review the inventory

The sync step creates or updates the course-root `inventory.md`, preserving question identities, original content, review history and exam usage. Read `W pending [lesson-id]` in manageable lesson batches. Read the corresponding lesson teaching content when needed, using the sibling `context.mjs lesson <html-path>` to omit known shared code. Do not execute lesson scripts to extract questions.

Account for **every question in every lesson**, including malformed and rejected questions. Supported saved quizzes extract automatically. If a lesson's format is unsupported or extraction is incomplete, inspect its full HTML and use the complete manual extraction contract, then sync. Do not silently omit an unreadable quiz or guess its key.

For each question, review the enunciation, alternatives, exact answer set, explanations, scope/version and independence from other questions or lesson context. A self-contained question states the scenario, data, constraints and necessary version. Check each option's justification. If it depends on “above,” a lesson diagram, or another scenario, incorporate the necessary information from **that same lesson**, preserving the assessed objective. Rewrite feedback into complete standalone explanations, removing unresolved reference numbers and external source links. Inspect URL warnings from `W review`. Keep URLs that supply necessary scenario data and revise explanations that rely on external reading. Preserve useful code/data as plain text with line breaks. If the original lesson cannot support a defensible repair, mark it `nonconforming` with a reason and exclude it. Do not invent new questions to fill a deficit.

Save reviewed versions **only in the inventory** through `W review <json>`. Original lesson HTML is read-only. Every question's sole `Source` is its originating lesson, retained automatically by the script. Assign one primary domain and one semantic equivalence group. Exact duplicates are detected mechanically; identify paraphrases across lessons as well. Equivalent questions share a domain and answer count. Repairs, translations, changed order and new group labels retain prior usage. Nonconforming and pending are distinct from never-used/previously-used.

Finish this stage only when extraction accounts for every lesson and every active question has a conforming/nonconforming review. Recheck changed lessons; unchanged reviewed entries can be reused. A checklist change pauses the profile. Compare the saved baseline, current scope, weights and version. Revalidate domain mappings and retain unaffected decisions. Missing difficulty or scenario tags mean unknown. Only add a classification after inspecting the item and explaining the override.

## 3. Align once per course

Read `W alignment` after sync. It reports inventory supply, current profile, draft, missing decisions and a write token. Follow the user's language and conduct the interview in chat, in short rounds. Offer realistic choices based on actual supply and accept free text. Skip any decision already resolved by the user, the profile or an explicit checklist requirement. Distinguish exam requirements from suggested practice targets.

- **confirmed**. Summarize the saved format and proceed without another questionnaire. If continuation is ask and the series is complete, resolve whether to renew. For a requested change distinguish permanent edits from one-exam exceptions. Use the draft flow for permanent changes. Pass a versioned patch to `W plan <id> <override-json>` for an exception.
- **migration**. Compare the previous inventory settings or recovered manifest with the checklist. Import documented choices with `W migrate <json>`, passing any known additional policy fields. Preserve compatible pending rotation sets. Disclose any recovery. If the old settings conflict with the current scope, use the draft flow and resolve only the conflicts. Preserve invalid files for diagnosis.
- **draft**. Resume with the saved answers and the first unresolved decision. Check stale drafts against the current checklist.
- **new** or **checklist-changed**. Run applicable rounds below. For changes, compare version, scope, weights, format and domain mappings, then keep all unaffected choices. A change with no material conflict needs no new approval.

### Adaptive questionnaire

1. **Purpose.** Ask whether to assess the whole course, train for certification or diagnose gaps. Explain the scope and ask about one exam or a series and how many. Use provisional supply until reviews are complete.
2. **Format.** Set question count, total minutes, passing percentage and language. Show feasible sizes, average pace and minimum correct. Preserve explicit fixed values. Resolve ranges to one value. Never convert scaled scores into percentages. Default to English. Explicit translation requires the same question IDs, translated review content and all UI labels.
3. **Coverage.** Offer official domains, equal modules or custom weights. Preserve official ranges for certification and distinguish modules from domains. Supplementary lessons add no official domain. Set lesson coverage to unrestricted, all per exam, balanced, or all across the series. Show integer targets and propose rotation when slots are scarce.
4. **Composition.** Choose answer-count mix, difficulty and scenario share. Offer the bank mix when metadata is complete. For missing data offer classification review, explicit targets from the known subset or no target. Distinguish mandatory goals from preferences.
5. **Reuse.** Choose whether to preserve composition, minimize reuse first or ask before reuse. Agree on the order of optional relaxations and whether to replan or ask at the end of the series. Show bottlenecks by domain.

After each partial round use `W align <json>` to save structured answers and origins. Do not save chat transcripts. Refresh the token after any inventory or draft change. After question review run `W simulate <json>`. Summarize time, minimum correct, domain targets, actual mix, reuse and deviations. Explain offline HTML, pause, exact-set scoring, results and explanations. Confirm once unless the user already approved those choices, then run `W confirm <json>`. A failed simulation leaves the active profile unchanged. When infeasible, name the limiting constraints and propose specific changes. A search limit leaves feasibility unknown.

## 4. Select, render and review

Run `W plan <id>`, then `W render <id>`. The planner consults the profile and usage history, validates or rebuilds the remaining series and selects one exam. Respect mandatory quotas, report authorized relaxations and avoid asking again about authorized reuse. Never repeat equivalents within one exam, invent questions, shorten an exam or silently waive a requirement. Return to alignment only for unresolved conflicts. Replan after any inventory or confirmed profile change.

Inspect the selected questions and the draft. Run `W validate <id>`. Review content, actual distribution/reuse, source links, English/localization and interface/accessibility. The shared HTML uses the lesson palette and contains introduction/instructions, exam, opaque pause, results and filtered review. Confirm the relevant controls in a real browser when available; structural checks alone are not visual evidence. Shared runtime tests can be run from the library with `node --test .agents/skills/next-exam/scripts/*.test.mjs`; they use isolated fixtures. Avoid invoking lesson reservation commands for testing.

Fix defects in reviewed inputs or shared assets and rerun affected validation. Record one concise report and bind it to the current HTML/inventory hashes using `W record-review <id> <json>`. Do not claim unperformed checks. Unresolved content or interaction defects block publication. Missing visual tooling is a disclosed limitation, not fabricated validation.

## 5. Publish and deliver

Run `W publish <id>`. Only successful validation and recorded review permit publication. The journal makes artifact publication and inventory usage updates recoverable and idempotent. A retry resumes the same exam without consuming questions twice. A changed inventory invalidates a draft plan; replan and review it instead of publishing stale selection. Preserve live locks and inspect a genuinely interrupted publication before manual recovery.

After `publish` succeeds, run the sibling [next-index](../next-index/SKILL.md) skill in this chat on the same course directory. Verify the published exam HTML (including a new revision) appears in the index. If indexing was interrupted, resume it for the same publication.

Deliver the exact index, HTML and inventory links, question count, duration, passing percentage and brief validation/limitation summary. State either that all questions are new to generated exams or how many were reused and the short reason; mention material coverage/type deviations without an exhaustive audit. Do not expose the selected questions or answers in the delivery message. End after this exam.

Published revisions keep the same exam identity and selected question IDs, save new versioned files and preserve earlier artifacts. They do not count as a second exam usage. If a selected question becomes unusable, report the correction blocker rather than silently replacing the exam's questions. A new selection requires a new exam and can use the current chat.

Opening, answering, pausing, reviewing or repeating an HTML **never changes any file**. The runtime uses page memory only, without browser persistence. Closing/reloading/reopening starts at the introduction with empty answers and a fresh timer. Pause excludes paused time and hides all exam content; tab switching does not pause. Time expiration submits automatically. Manual submission confirms unanswered/marked counts. Results use exact-set scoring, with no partial credit, and reveal explanations/Source only after finalization.
