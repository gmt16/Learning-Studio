---
name: next-lesson
description: Create or resume one checklist lesson with a self-contained HTML quiz, course glossary and Basic/Cloze Anki files. Validate, deliver and mark the topic complete.
---

# Next lesson

Invoke `$next-lesson "<checklist.md>"`. One chat per lesson is a suggestion for keeping context together. Users can switch chats or work on multiple lessons in one chat. Continue in the current chat without asking permission to switch or requesting the original chat key. The checklist's parent is the course root. Generate lesson content, interface, glossary definitions, flashcards, operational logs and delivery text in **en-US** by default. Change language only on an explicit user request. Checklist language and the language of the conversation do not select an override. Retain the specified English structural headings.

`W` below means `node <skill-dir>/scripts/workflow.mjs "<checklist.md>"`; `C` means `node <skill-dir>/scripts/context.mjs`. The library root is three levels above the skill. Checklist paths resolve from the library and W's inputs/outputs from the course. Use absolute script paths outside the library. Consult `workflow.mjs help <command>` for the input schema; `--full` returns detailed evidence.

## 1. Reserve or resume

Use the current chat ID or a stable key for this chat as `<chat>`. Identify a requested lesson from the checklist and saved records. Ask which lesson only if the target is ambiguous.

- Run `W start <chat>` to resume the chat's last selection for this checklist or reserve the first available topic when there is no matching selection.
- To continue an existing lesson in any chat, run `W start <chat> <id>`. For a requested correction to a completed lesson, use `W revise <id> <chat>` directly. Resuming alone keeps completed work closed.
- When the user asks for another lesson, run `W start <chat> --next` once. Stop if all topics are complete or reserved. On retry omit `--next` and use `W status <id>` to check the saved work. Preserve live locks.

Synchronize the chat title after `W start` and every resume, using the returned `topic` as the canonical full lesson name. Compare it with the current chat title and call Codex `set_thread_title` only when they differ, omitting `threadId`. Record the observed result as a title event; a failed or unavailable title tool does not block the lesson. Repeat this synchronization after `W revise`, which adopts the current checklist title and resets title status to pending. Skill maintenance does not rename chats.

Read `C topic "<checklist.md>" <id>` for audience, prerequisites, scope, version and sources. Read the [checklist contract](references/checklist.md) for ambiguous formats. Inspect existing artifacts before authoring. Save each new HTML directly in its module folder. Keep the lesson's operational log at **`.work/<id>/log.md`** under the course root, alongside its author inputs, state and review evidence. Use the returned `html_path` and `log_path`. Resume previously reserved or published HTMLs at their recorded paths. Retain continuity records; see [cleanup](references/cleanup.md) only for requested cleanup.

## 2. Research, teach and render

Read the [teaching and HTML contract](references/lesson.md), the [glossary contract](references/glossary.md) and the course glossary if present. Map prerequisites and objectives before drafting. Research the selected scope with web search/open tools. Do not use the integrated browser or computer-use for source recovery or lesson testing.

Record research, source access, tool and generation problems only in the lesson log. Pipe JSON directly to `W record <id> -` for operational events. For a research incident provide its URL/query, observed error, resolution status, actual HTTP status if known, impact (none/minor/severe) and reason. Reuse its ID when resolving it. Use alternative evidence when available. Never infer an HTTP status. A remaining essential gap keeps the topic [O]. Inform the user that completion is blocked and link the log if needed. Include only learner-relevant applicability in the lesson and references.

Place each glossary source’s linked page title below its definition. Reserve the final **Lesson references** for sources supporting the lesson text and quiz.

Apply the five-item Knowledge check contract in the teaching reference, including the difficulty mix and English question content. Author the course's `.work/<id>/lesson.json`. Run `W render-html <id> <lesson-json>` to merge new glossary entries and build the offline lesson. Use `C design` for SVG tokens. An explicit language override uses `language` and all labels listed by `workflow.mjs help labels`. For a custom HTML follow the [custom contract](references/custom-html.md) and register the saved result.

When retrying or correcting a generation, rebuild from the clean authoring source instead of running the refinement step again on an already refined `lesson.json` or HTML. Any generated block that is inserted into an existing section must be idempotent: check for its stable marker or identifier before inserting it. Do not use an unconditional replacement such as `replace('</p>', block)` for generated content.

## 3. Generate cards

Read [Anki](references/anki.md) and the entire output of `C lesson "<saved-html-path>"`, in chunks if necessary. The reader skips only known shared CSS/runtime and retains teaching text, SVG, quiz keys and explanations. Use its exact HTML hash in `.work/<id>/notes.json` and run `W write-anki <id> <notes-json>`.

## 4. Validate and deliver

Run `W validate <id>`. Review evidence, scope and version, dependency order, objective-to-practice coverage, glossary completeness and sense selection, HTML/SVG accessibility, scenario reasoning, quiz keys and flashcard accuracy. Include the five question evidence rows specified in the teaching reference. Record the four review areas in one concise `content-review.md`. Record only checks performed. Use the shared non-browser interaction checks during generation. The real-browser suite is a separate maintenance check.

Correct defects and revalidate. As a final retry-safety check, confirm that every generated marker or block appears only once in its intended section. After HTML revisions regenerate affected cards or document reconciliation. Run `W record-review <id> <review-json>` against the three current file hashes, then `W prepare-delivery <id>`. Run `W complete <id>` in the same turn to mark [X]. After `complete` succeeds, run the sibling [next-index](../next-index/SKILL.md) skill in this chat with the checklist's parent directory. Pass the original checklist if its filename differs from `checklist.md`. Verify the completed lesson's HTML appears in the published index. Deliver the exact index, HTML, Basic and Cloze links, topic/version, validated total and material learner-facing scope limitations. If indexing was interrupted, resume it for the same completed lesson.

A correction to a central definition never authorizes changing an old lesson. Only revise a lesson explicitly identified by the user. Keep the revised lesson marked [O] until reviewed and delivered. Inspect and adopt legacy state before a requested revision.
