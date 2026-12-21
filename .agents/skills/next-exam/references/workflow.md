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
  .work/exams/alignment.json        # Confirmed decisions and checklist baseline
  .work/exams/alignment.draft.json  # Resumable partial answers
  .work/exams/plan.json             # Disposable future sets, never usage
  .work/exams/exam-001/state.json    # Exam state, selected snapshot and review hashes
  .work/exams/exam-001/r1/draft.html
  .work/exams/extractions/           # Only when manual extraction is needed
  .work/exams/publication.json       # Exists only during an unfinished commit
```

The library's `.work/exam-bindings.json` remembers each chat's most recent course and exam. Multiple chats can select the same exam. Locks serialize short mutations; do not delete a live lock. Original lesson files, checklist checkboxes, other courses and previously published files are preserved. `inventory.md` is both the persisted database and its readable index; use commands, not edits to the derived table. Unknown existing formats fail rather than being overwritten. Do not delete an inventory to force a fresh bank.

Run `inspect` before mutations. Use `preview` for an in-memory supply check without writing files. Run `sync` before starting new work. `start <chat>` resumes the last selection when the course matches or reserves an exam otherwise. `start <chat> <exam-id>` selects an existing exam from any chat. Use `start <chat> --next` once per explicit request for a new exam. Retry without `--next`. `pending [lesson-id]` returns all current questions for that lesson, including existing reviews, so it can also be used for revisions. For a fresh bank, unresolved entries have no `review`.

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

The extractor reads optional `data-difficulty` and `data-scenario` fieldset attributes into `tags`. Missing tags stay null. A reviewer can add `"classification":{"difficulty":"Hard","scenario":true,"reason":"Requires interpreting three events."}` alongside `content`. Specify one or both fields and a reason. Levels are Easy, Medium and Hard. Pass previous overrides again when revising the same content. Never infer a classification from the number of correct answers.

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

## Alignment and planning

Use `alignment` after sync. It returns profile status, checklistHash, token, decisions, pending fields by round, eligible and fresh groups and unresolved lessons. Unreviewed counts are provisional. A course with many items may still have no reviewed supply.

The JSON input for each operation below uses the latest token and checklistHash. Refresh both after inventory, profile or draft changes. Partial proposals merge settings and policy one level deep. Replace arrays in full. Origin keys use the field names below, including policy keys without a prefix. Specify user, checklist, accepted, legacy or manifest as the source of a choice. Direct answers default to user.

```json
{
  "token": "<alignment token>",
  "checklistHash": "<current checklist SHA-256>",
  "origins": {"count":"checklist","minutes":"checklist","language":"accepted","goal":"user"},
  "settings": {
    "title":"Course title",
    "basis":"Checklist supplies size and time. Learner chose the remaining targets.",
    "count":40, "minutes":60, "passingScore":75, "language":"en-US",
    "domains":[
      {"id":"identity","label":"Identity and access","weight":30},
      {"id":"operations","label":"Operations","weight":70}
    ],
    "policy":{
      "goal":"certification", "series":2, "lessons":"series",
      "answers":"standard", "difficulty":{"weights":[1,2,2]},
      "scenarios":{"counts":[32,8]},
      "reuse":"fresh", "relax":["scenarios","difficulty","answers"],
      "continuation":"replan"
    }
  }
}
```

- `align <json>` saves partial answers and returns a new token. Preferences can be saved before reserving an exam. `simulate <json>` checks a proposal without recording usage. With no patch or draft, it forecasts the remaining series. Set restart to true in the input to simulate a new cycle. `confirm <json>` checks the solution again and activates the profile under the course lock. With a complete draft pass only the two concurrency fields to simulate and confirm. The legacy `configure` API remains for fixed settings callers.
- `migrate <json>` imports existing preferences or the latest original publication's manifest if the profile is absent. Supply any documented additions in settings.policy and their origins. The import preserves compatible remaining forms in the plan cache. Old fixed profiles default to one exam, nearest 5/1/1/1 mix and fresh-first reuse. Old rotations retain exact answer counts. If old forms no longer fit, use a reviewed proposal instead. Pending reviews block selection. Never edit published manifests. Invalid profile files are preserved for diagnosis.
- `plan <id> [override-json]` reads the profile and returns IDs, distribution, composition, reuse and warnings. An optional versioned settings patch applies to this exam alone. Corrections use frozen settings, order and IDs. The manifest of each publication retains the effective settings and the confirmed profile for recovery. HTML includes only the current exam. Publication advances the series once per ID. Rebuild missing or stale plans from inventory history.
- Goal is course, certification or review. Supply relative weights, or min/max percentages for every domain. Equal coverage uses one entry per module with matching IDs and equal weight. Reviewed domain IDs must match the chosen mapping. Fixed targets use largest remainders. Ranges use feasible integers. A zero upper bound excludes the domain.
- Series is the positive number of exams per cycle. Lesson coverage is none, all (every exam), series (once or more over the cycle), or balanced (floor/ceiling shares per exam and cumulatively within fixed domains with one primary domain per lesson). Choose all or series for mixed lessons or domain ranges.
- Mix values are `"any"`, `"bank"`, `{"counts":[...]}` totaling the exam size, or `{"weights":[...]}` with relative weights. Answers also support `"standard"` for 5/1/1/1. Array order is one through four correct answers, Easy/Medium/Hard, and scenario/non-scenario. Missing metadata cannot count toward an exact mix. Review or ignore unknown tags before asking for bank proportions.
- Reuse is preserve (try exact composition before relaxing), fresh (minimize reuse before optional targets), or ask (no repetition or relaxation without a new decision). The relax array lists only optional goals, first to drop first. Keys are lessons, answers, difficulty and scenarios. An empty array makes all targets mandatory. Domain coverage and size remain mandatory. Continuation is replan or ask. The reuseLowerBound is a lower bound. Each summary shows its actual planned reuse.
- Simple selection uses min-cost flow. Joint selection uses bounded backtracking with scarce quotas first, then lower frequency, older use and deterministic tie ordering. A search limit is inconclusive. Reduce the horizon or ask which goals may change.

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

`publish <id>` validates the exact reviewed bytes and commits immutable HTML/manifest files plus usage. Draft generation and validation do not consume questions. Every publication mutation uses a recovery journal; the next mutating command completes an interrupted commit when its hashes still match. A foreign modification/conflicting artifact blocks recovery for inspection. Never count a published revision as another exam: usage contains distinct exam IDs. `revise <id> <current-chat-key>` opens a new revision in any chat, preserving original question IDs, order, settings and prior files. Then review changed inventory questions, plan, render, validate, record review and publish. If a withdrawn question cannot be repaired, report the blocker. A different question selection requires a new exam.

## Runtime and validation

The HTML embeds its data, CSS, engine and UI. It has no network calls or storage APIs. Browser state consists only of in-memory answers, flags, elapsed time and the current question. Pause hides the whole app and makes it inert; only Resume is reachable. Elapsed time is computed from clock deltas, so a throttled background tab catches up on return. Manual submit confirms remaining questions, timeout submits directly, and results lock all answers. Reload/reopen/back-forward-cache restoration starts a new empty attempt. No file is written by the runtime.

The initial screen includes instructions/count/duration/passing score. The working screen has a scrollable filtered sidebar, selection count, progress, previous/next, mark, clear, pause and finish. Narrow screens use a collapsible sidebar. Results show correct/incorrect/unanswered counts, an accessible donut chart, passing status, active elapsed time and domain breakdown. Review has domain/status filters, expandable questions, option explanations and a single lesson Source. Labels and text accompany colors. No practice mode, settings, feedback sharing, fullscreen, dates or attempt history.

Run unit/integration tests with `node --test .agents/skills/next-exam/scripts/*.test.mjs`. The browser suite uses local headless Edge on Windows when available, otherwise explicitly skips. All course fixtures live in an isolated copied library under `.work/tests`; browser preview screenshots are retained under `.work/next-exam-preview`. Test fixtures are synthetic and do not assess real course content. Passing tests cannot establish question accuracy.
