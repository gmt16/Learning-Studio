---
name: next-exam
description: Create or revise one offline HTML exam from a completed course directory. Review and maintain its lesson-question inventory, select questions by exam coverage and usage history, and publish a timed exam with results and explanations. Use for course exams, not individual lessons or incomplete courses.
---

# Next Exam

Invocation: `$next-exam "<course-directory>"`. Each chat owns exactly one exam and its corrections; a new exam needs a new chat. Keep all course artifacts in that directory. Default exam content and UI to **en-US**; change language only at the user's request. Respond and write review notes in the user's language.

This skill requires the sibling `next-lesson` parser, I/O helpers and palette. It reads saved lesson HTML, not Anki cards or previously generated exams, as the question bank. The course checklist defines scope/version and exam requirements. Use scripts for extraction, identity, allocation, rendering, timing, scoring, history and publication; use agent judgment for self-containment, technical correctness, repairs, domain mapping and semantic duplicates.

`W` below means `node <absolute-skill-dir>/scripts/workflow.mjs "<course-directory>"`. Course arguments resolve from the library; JSON/report paths resolve from the course root. Read [workflow.md](references/workflow.md) once for command and JSON contracts. Execute helpers without rereading implementations unless diagnosing a failure.

## 1. Check the course and bind the chat

Run `W inspect`. Every lesson must be complete and its HTML present. If any topic is pending/reserved or a file is missing, report the affected topics and stop; no partial exam or inventory generation. An `[X]` records completed authoring, not the student's learning performance.

Run `W start <stable-chat-key>` with the current chat ID, or one stable key retained throughout this chat. Reuse it on every retry. It creates/reconciles an initial inventory if needed and returns the existing exam on resumption, including after publication. Keep the returned exam ID. Use `W status <id>` to resume; never allocate a different exam to escape a failure. For user-requested corrections to a published exam, use `W revise <id> <same-chat-key>`.

## 2. Reconcile and review the inventory

Run `W sync` for new work or changed lessons. It creates or updates the course-root `inventory.md`, preserving question identities, original content, review history and exam usage. Read `W pending [lesson-id]` in manageable lesson batches. Read the corresponding lesson teaching content when needed, using the sibling `context.mjs lesson <html-path>` to omit known shared code. Do not execute lesson scripts to extract questions.

Account for **every question in every lesson**, including malformed and rejected questions. Supported saved quizzes extract automatically. If a lesson's format is unsupported or extraction is incomplete, inspect its full HTML and use the complete manual extraction contract, then sync. Do not silently omit an unreadable quiz or guess its key.

For each question, review the enunciation, alternatives, exact answer set, explanations, scope/version and independence from other questions or lesson context. A self-contained question states the scenario, data, constraints and necessary version. Check each option's justification. If it depends on “above,” a lesson diagram, or another scenario, incorporate the necessary information from **that same lesson**, preserving the assessed objective. Rewrite feedback into complete standalone explanations, removing unresolved reference numbers and external source links. Inspect URL warnings from `W review`. Keep URLs that supply necessary scenario data and revise explanations that rely on external reading. Preserve useful code/data as plain text with line breaks. If the original lesson cannot support a defensible repair, mark it `nonconforming` with a reason and exclude it. Do not invent new questions to fill a deficit.

Save reviewed versions **only in the inventory** through `W review <json>`. Original lesson HTML is read-only. Every question's sole `Source` is its originating lesson, retained automatically by the script. Assign one primary domain and one semantic equivalence group. Exact duplicates are detected mechanically; identify paraphrases across lessons as well. Equivalent questions share a domain and answer count. Repairs, translations, changed order and new group labels retain prior usage. Nonconforming and pending are distinct from never-used/previously-used.

Finish this stage only when extraction accounts for every lesson and every active question has a conforming/nonconforming review. Recheck changed lessons; unchanged reviewed entries can be reused. A checklist change invalidates saved settings and requires reviewing domain mappings against the new scope.

## 3. Establish exam settings

Read the actual checklist and saved preferences. Use explicit fixed exam quantity/duration when supplied. Ask for **only missing or unresolved values**: question count, time limit in minutes and passing percentage. For intervals, ask for one fixed value. If the passing requirement is only a scaled score, ask for a practice-exam percentage; do not convert it arithmetically. Save clarified choices in the inventory with `W configure <json>` so subsequent exams reuse them, unless the user changes them or the checklist baseline changes.

Map official skill/domain weights to questions; modules and exam domains are not necessarily identical. Preserve explicit percentage ranges. For ranges that cannot fit integer counts, ask for a different question count or an explicit approximation. Without weights, use equal module weights, including modules with few eligible questions, and use module names as the questions' domain IDs. Supplementary lessons may contribute only within the checklist's assessed scope; they do not create a new official domain.

Use a translated title where needed. For an explicitly requested non-English exam, review question content in that language with the same IDs/history and supply all translated UI labels. Dates and attempt history do not appear in the exam.

## 4. Select, render and review

Run `W plan <id>`, then `W render <id>`. Allocation is deterministic for the current bank and exam ID. It prioritizes domain targets, unseen equivalence groups, the closest feasible **5/1/1/1 mix of one/two/three/four correct answers**, then less-used and less-recently-used questions. Questions and semantic equivalents cannot repeat within an exam. Reuse across exams is automatic; no authorization question is needed. If a domain lacks eligible supply even including used questions, redistribute as needed and report the deviation. If the total conforming, distinct bank is too small, stop with the deficit instead of shortening the exam or authoring new questions.

Inspect the selected questions and the draft. Run `W validate <id>`. Review content, actual distribution/reuse, source links, English/localization and interface/accessibility. The shared HTML uses the lesson palette and contains introduction/instructions, exam, opaque pause, results and filtered review. Confirm the relevant controls in a real browser when available; structural checks alone are not visual evidence. Shared runtime tests can be run from the library with `node --test .agents/skills/next-exam/scripts/*.test.mjs`; they use isolated fixtures. Avoid invoking lesson reservation commands for testing.

Fix defects in reviewed inputs or shared assets and rerun affected validation. Record one concise report and bind it to the current HTML/inventory hashes using `W record-review <id> <json>`. Do not claim unperformed checks. Unresolved content or interaction defects block publication. Missing visual tooling is a disclosed limitation, not fabricated validation.

## 5. Publish and deliver

Run `W publish <id>`. Only successful validation and recorded review permit publication. The journal makes artifact publication and inventory usage updates recoverable and idempotent. A retry resumes the same exam without consuming questions twice. A changed inventory invalidates a draft plan; replan and review it instead of publishing stale selection. Preserve live locks and inspect a genuinely interrupted publication before manual recovery.

After `publish` succeeds, run the sibling [next-index](../next-index/SKILL.md) skill in this chat on the same course directory. Verify the published exam HTML (including a new revision) appears in the index. If indexing was interrupted, resume it for the same publication.

Deliver the exact index, HTML and inventory links, question count, duration, passing percentage and brief validation/limitation summary. State either that all questions are new to generated exams or how many were reused and the short reason; mention material coverage/type deviations without an exhaustive audit. Do not expose the selected questions or answers in the delivery message. End after this exam.

Published revisions keep the same exam identity and selected question IDs, save new versioned files and preserve earlier artifacts. They do not count as a second exam usage. If a selected question becomes unusable, report the correction blocker rather than silently replacing the exam's questions. A new selection belongs in a new exam chat.

Opening, answering, pausing, reviewing or repeating an HTML **never changes any file**. The runtime uses page memory only, without browser persistence. Closing/reloading/reopening starts at the introduction with empty answers and a fresh timer. Pause excludes paused time and hides all exam content; tab switching does not pause. Time expiration submits automatically. Manual submission confirms unanswered/marked counts. Results use exact-set scoring, with no partial credit, and reveal explanations/Source only after finalization.
