---
name: next-checklist
description: Create a new course checklist from a PDF, link, or supplied text describing a course outline or exam requirements. Organize traceable lesson scopes for next-lesson and save checklist.md in its own course folder. Use for new courses, not progress updates or lesson generation.
---

# Next checklist

Invocation: `$next-checklist <PDF, URL, or course/exam text> [destination folder]`. Interpret these as natural-language inputs, not CLI flags. Create an English (en-US) checklist; respond in the user's language. The optional destination is a course directory inside the Learning Studio library. Choose a descriptive name from the subject and relevant version/exam when omitted.

This skill prepares new courses for [next-lesson](../next-lesson/SKILL.md). Keep the sibling skill installed: its [Markdown contract](../next-lesson/references/checklist.md) and parser are the compatibility authority. Read that contract and [course-design.md](references/course-design.md) before authoring. Updating an existing course, migrating reservations, and creating lessons are separate tasks.

## 1. Establish the source and destination

Read the supplied material and identify its title, audience, prerequisites, purpose, version/exam, and structure. A source may be outside the library; the output must be inside it. Resolve the library from this skill's location, not the shell's current directory.

- **PDF:** extract all relevant pages with available PDF tooling; consult the PDF skill when available. Check tables, columns, bullet nesting and page order visually where extraction is ambiguous. Use available OCR for scanned pages and verify consequential identifiers against the image. Record both printed and PDF page numbers when they differ.
- **Link:** use web search/open tools to read the actual page and relevant linked syllabus or exam guide. Search snippets alone do not establish coverage. Prefer available file/PDF tools for downloaded documents.
- **Text:** use the supplied structure as the scope authority. Preserve objective identifiers; assign clearly editorial section/paragraph locators if it has none.

Record source locators and any verified revision/publication dates. Distinguish those dates from the actual consultation date. Ask for missing content when an unreadable or inaccessible portion prevents establishing scope; retain useful analysis, but do not deliver an incomplete checklist as ready. Ask only about ambiguities that materially change scope, such as conflicting exam versions. Label reasonable audience/prerequisite assumptions.

Choose a separate, non-hidden course folder below the library, allowing nested destinations. Validate path containment including existing symlinks/junctions. Honor a supplied folder; if incompatible, explain and ask for an alternative. If an automatically chosen name collides with an existing course, choose a descriptive version/suffix. If an explicitly chosen destination contains a checklist or course artifacts, ask for a different destination rather than modifying them. An empty folder can be reused. Use filename-safe names and keep paths reasonably short.

## 2. Research and design the course

Inventory every source requirement, retaining its hierarchy and locator, before writing lessons. Search for reliable, accessible teaching references and verify version context. The supplied material remains the scope baseline: newer documentation may support teaching but does not silently replace that baseline. Resolve consequential conflicts with the user; disclose lesser uncertainties. For blocked sources, report the observed failure and use an accessible alternative when it supports the same scope. Never invent access dates, URLs, official identifiers, requirements, or source contents.

Apply the decomposition and coverage rules in [course-design.md](references/course-design.md). Reorder topics for learning dependencies, split broad objectives, and consolidate genuine duplication while retaining every source mapping. Add prerequisite or reinforcement lessons only when useful; mark and justify them as supplementary. Research enough to establish scope and useful references, leaving detailed lesson research to next-lesson.

Before saving, account for every source requirement through mapped lessons or an explicit, justified exclusion. Review the mapping in both directions: no omitted source requirements and no unlabelled additions. Keep the source inventory and mapping in working analysis; include a concise coverage summary and the per-topic mappings in the checklist. Apply the design reference's concise presentation rules: reduce administrative prose and repeated references while preserving lesson detail and traceability. Explain unresolved minor limitations. Essential scope gaps block ready delivery.

## 3. Save and validate

Write only the new course's UTF-8 `checklist.md`, using the creation profile in the design reference. Create the destination directory as needed. Use exclusive file creation (for example Node `fs.writeFileSync(path, text, { encoding: 'utf8', flag: 'wx' })`) so an intervening creation cannot overwrite another checklist. On EEXIST, inspect the conflict and apply the destination rules. Corrections may edit the file created by this invocation after confirming it has not been changed by another actor. Do not create module folders, flashcards or lesson state in advance.

Run with an absolute script path when outside the library:

```sh
node <skill-dir>/scripts/validate-checklist.mjs "<course-folder>/checklist.md"
```

The path argument resolves from the library. Validation is read-only and uses next-lesson's real parser. It checks the stricter new-checklist profile, not every historical format accepted by next-lesson. Fix errors and rerun affected checks. Inspect warnings and review source coverage, source support, English wording, version boundaries, realistic lesson size, duplication, and supplementary rationale separately. A passing structural result is not proof of accuracy or coverage. Do not run `workflow.mjs start` to test compatibility; that reserves a lesson and binds the chat.

## 4. Deliver

Deliver the checklist link, chosen directory, module/lesson counts, core/supplementary counts, source/version baseline, and a brief validation result distinguishing structural checks from content review. Mention assumptions, exclusions, source failures and limitations when they affect use or coverage; keep process reporting in the delivery message. If essential evidence is missing, report the blocker and any saved draft as incomplete instead of calling it ready.

For a ready checklist, provide `$next-lesson "<course-folder>/checklist.md"` and tell the user to start a new chat for the first lesson. End after checklist delivery; no additional confirmation is needed to create the requested course.
