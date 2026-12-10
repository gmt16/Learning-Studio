# Workflow and data contracts

Use `node <skill-dir>/scripts/workflow.mjs help` for the command list. Commands print JSON and return a nonzero exit status on failure. The library root is resolved from the installed sibling skill, not the shell's working directory. No npm packages are needed.

## Files and ownership

```text
<course>/
  checklist.md                      # Read only
  <module>/<lesson>.html             # Read only; authoritative origins
  inventory.md                      # Human index + authoritative next-exam-json block
  Exams/exam-001.html                # Offline exam
  Exams/exam-001.json                # Frozen question/configuration/review manifest
  Exams/exam-001-r02.html            # Optional preserved correction
  Exams/exam-001-r02.json
  .work/exams/exam-001/state.json    # Chat continuity, selected snapshot and review hashes
  .work/exams/exam-001/r1/draft.html
  .work/exams/extractions/           # Only when manual extraction is needed
  .work/exams/publication.json       # Exists only during an unfinished commit
```

The library's `.work/exam-bindings.json` maps stable chat keys to one course/exam. Locks serialize short mutations; do not delete a live lock. Original lesson files, checklist checkboxes, other courses and previously published files are preserved. `inventory.md` is both the persisted database and its readable index; use commands, not edits to the derived table. Unknown existing formats fail rather than being overwritten. Do not delete an inventory to force a fresh bank.

Run `inspect` before mutations. `start <chat>` reserves/resumes; `sync` refreshes. `pending [lesson-id]` returns all current questions for that lesson, including existing reviews, so it can also be used for revisions. For a fresh bank, unresolved entries have no `review`.

## Question review input

Write an input JSON under the course's `.work/exams/<exam-id>/` and pass its relative path to `review`. Batches may cover one lesson at a time. Use the actual `checklistHash`, IDs and `lessonHash` returned by `pending`:

```json
{
  "checklistHash": "<current checklist SHA-256>",
  "questions": [{
    "id": "Q000001",
    "lessonHash": "<current originating HTML SHA-256>",
    "status": "conforming",
    "reason": "The stated scenario supplies all prerequisites and supports this key.",
    "domain": "identity",
    "equivalenceGroup": "identity-inherited-access-scenario",
    "language": "en-US",
    "adjustment": "Added the scope from the lesson to replace an ambiguous reference.",
    "checks": {
      "selfContained": true,
      "keyChecked": true,
      "explanationsChecked": true,
      "scopeChecked": true,
      "duplicatesChecked": true
    },
    "content": {
      "prompt": "<complete question>",
      "options": ["<A>", "<B>", "<C>", "<D>"],
      "correct": ["B"],
      "explanations": ["<why A is wrong>", "<why B is correct>", "<why C is wrong>", "<why D is wrong>"]
    }
  }]
}
```

The agent must perform the checks before setting them true. These flags are declarations bound to the reviewed content, not automatic proof of correctness. For `nonconforming`, provide the reason, domain, equivalence group and language; content/checks may be omitted. Keep it in the inventory. Existing IDs, original extraction and usage are retained by the script. A changed review retains its prior version. `adjustment` is required when content changes.

Question content is plain text, not HTML. Use line breaks for code, tables rendered as text or supplied scenario data. Answers use uppercase option letters. Each question has at least four options. Multiple Select has at least two distractors. Preserve multiline exhibit evidence and its spacing in the prompt. Continue importing legacy lessons with their original item counts. Correct answer counts are one through four. Every eligible option needs a standalone explanation; remove unexplained lesson citation numbers. A question's Source cannot be supplied/overridden in this input: the script fixes it to the originating lesson. Review-display Source links open that lesson after submission.

An equivalence group describes the same assessed question, not merely the same broad subject. Different scenarios on the same concept can remain distinct. Equivalent candidates must share their primary domain and correct-answer count; choose these consistently. The allocator also detects identical prompt/options with reordered alternatives. Historical grouping is retained conservatively so renaming/translation cannot reset novelty.

## Unsupported lesson extraction

Automatic extraction handles the shared and legacy `.question` fieldsets with inert `answer-data` JSON, including embedded per-option explanations. It does not execute HTML or reuse working `lesson.json` as a competing source. Extraction failures are explicit.

For another HTML format, read all quiz content and provide `import <json>`:

```json
{
  "lessonId": "01.01",
  "lessonHash": "<current HTML hash>",
  "evidence": "Inspected all eight quiz items and their inert answer-key records in the saved HTML.",
  "questions": [{
    "locator": "q1",
    "original": {"prompt": "...", "options": ["..."], "correct": [], "explanations": []},
    "extractionErrors": ["Original answer key missing"],
    "rawExplanation": "<original feedback, if present>"
  }]
}
```

Include **all** original questions, preserving defects rather than inventing missing keys. Original fields above illustrate an intentionally defective item; such an item requires a defensible lesson-supported repair or a nonconforming review. The extraction override is bound to this lesson ID/hash; a changed lesson requires a new extraction. Run `sync` afterward, then `review`.

## Settings

`configure <json>` takes:

```json
{
  "checklistHash": "<current hash>",
  "settings": {
    "title": "Course title — Mock Exam",
    "count": 40,
    "minutes": 60,
    "passingScore": 70,
    "language": "en-US",
    "basis": "Count and duration: checklist exam paragraph. Passing percentage: user clarification in this chat. Domains: checklist weights.",
    "domains": [
      {"id": "identity", "label": "Identity and access", "weight": 30},
      {"id": "operations", "label": "Operations", "weight": 70}
    ]
  }
}
```

Read semantic checklist fields as the authority; do not assume a vendor-specific header format. `basis` records the actual checklist statements/user decisions that support the values. Reuse fixed saved preferences when the checklist gives a range or omits a value. Explicit conflicting/new requirements need reconciliation, not silently overriding the checklist.

For bounded percentages, replace `weight` with `min` and `max` for **every** domain, e.g. `{"id":"identity","label":"Identity","min":20,"max":25}`. Integer targets stay within ranges and approach normalized midpoints. Impossible integer ranges fail with an actionable error. Fixed weights use largest remainders. Omitting `domains` creates equal weights for every checklist module; question domain IDs must then be exact module names. A zero-weight domain receives no target questions but may supply a reported fallback if other domains are exhausted.

`plan <id>` reports target/actual distribution, answer-count mix, IDs and reuse summary. The allocator solves a min-cost flow, rather than making greedy selections that can miss a feasible allocation. Selection priority: domain targets; unused equivalence groups; answer-count mix; frequency of prior exams; recency; deterministic exam-seeded tie ordering. The bank includes used questions automatically. Unsupported coverage is disclosed, never represented as full compliance. A total shortage of distinct eligible questions blocks generation. There is no duplicate within an exam and no permission prompt for cross-exam reuse.

Non-English output requires explicitly requested language, reviewed translated question content with unchanged identity and complete translated `settings.labels`. Run `labels` to get the en-US dictionary. Preserve placeholder tokens such as `{n}` and `{total}`. English remains the default even when the checklist or conversation uses another language.

## Draft, review and publication

Run `render <id>`, then `validate <id>`. Save a review report under `.work/exams/<id>/content-review.md`. `status <id>` returns `inventoryHash`, and `validate` returns the rendered `sha256`. `record-review <id> <json>` accepts:

```json
{
  "htmlHash": "<validate sha256>",
  "inventoryHash": "<status inventoryHash>",
  "report": ".work/exams/exam-001/content-review.md",
  "checks": {
    "content": "Checked selected prompts, all option explanations, exact keys and local Source links.",
    "distribution": "Checked domain allocation, answer-count mix and reuse explanation against the inventory.",
    "interface": "Describe actual interaction/visual checks performed and the tool used."
  },
  "blockers": [],
  "limitations": []
}
```

`publish <id>` validates the exact reviewed bytes and commits immutable HTML/manifest files plus usage. Draft generation and validation do not consume questions. Every publication mutation uses a recovery journal; the next mutating command completes an interrupted commit when its hashes still match. A foreign modification/conflicting artifact blocks recovery for inspection. Never count a published revision as another exam: usage contains distinct exam IDs. `revise <id> <original-chat-key>` opens a new revision, preserving original question IDs, order and settings and retaining prior files. Then review changed inventory questions, plan, render, validate, record review and publish. If a withdrawn question cannot be repaired, report the blocker; a different question selection requires a new exam/chat.

## Runtime and validation

The HTML embeds its data, CSS, engine and UI. It has no network calls or storage APIs. Browser state consists only of in-memory answers, flags, elapsed time and the current question. Pause hides the whole app and makes it inert; only Resume is reachable. Elapsed time is computed from clock deltas, so a throttled background tab catches up on return. Manual submit confirms remaining questions, timeout submits directly, and results lock all answers. Reload/reopen/back-forward-cache restoration starts a new empty attempt. No file is written by the runtime.

The initial screen includes instructions/count/duration/passing score. The working screen has a scrollable filtered sidebar, selection count, progress, previous/next, mark, clear, pause and finish. Narrow screens use a collapsible sidebar. Results show correct/incorrect/unanswered counts, an accessible donut chart, passing status, active elapsed time and domain breakdown. Review has domain/status filters, expandable questions, option explanations and a single lesson Source. Labels and text accompany colors. No practice mode, settings, feedback sharing, fullscreen, dates or attempt history.

Run unit/integration tests with `node --test .agents/skills/next-exam/scripts/*.test.mjs`. The browser suite uses local headless Edge on Windows when available, otherwise explicitly skips. All course fixtures live in an isolated copied library under `.work/tests`; browser preview screenshots are retained under `.work/next-exam-preview`. Test fixtures are synthetic and do not assess real course content. Passing tests cannot establish question accuracy.
