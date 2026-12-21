# Markdown checklists

Pass an explicit existing `.md` path inside the library. Its parent is the course root and owns the HTML module folders, `Anki Flashcards/` and `.work/`. Use a separate folder for each checklist/course. No YAML/JSON configuration is required.

To create a new checklist from a PDF, URL, or course/exam outline, use [next-checklist](../../next-checklist/SKILL.md) in a separate course-preparation chat. Its stricter creation profile does not change the supported input formats below. Its validator reads the checklist without reserving a lesson.

Markdown prose describes the course, audience, scope, sources and version when relevant. Optional `Version:` and `Exam:` lines before the first module/topic become header labels. The first `#` title names the course. Lessons and cards default to en-US. Only an explicit user request changes their language.

Use top-level Markdown checkboxes with `[ ]` pending, `[O]` reserved and `[X]` complete (lowercase o/x are accepted). `-`, `*` and `+` bullets are supported. `##` headings group modules; topics without a module go in `Lessons/`. Fenced examples are ignored.

Explicit stable IDs are recommended, e.g. `01.01 - Title`, `1.1 - Title` or `networking-1 - Title`. Unnumbered titles get a deterministic ID derived from module/title; preserve those names after reservation. IDs must be unique within a checklist. Indented prose under a checkbox supplies its scope and dependencies. Nested task checkboxes are not separate lessons.

Example:

```markdown
# Introductory Statistics

Audience: Beginners familiar with basic algebra.
Sources: Relevant chapters of the selected open textbook.

## Descriptive statistics

- [ ] 1.1 - Choose measures of central tendency
  - Scope: Compare mean, median and mode with skewed data and outliers.
- [ ] 1.2 - Interpret measures of dispersion
  - Scope: Explain spread and compare data sets using worked examples.
```

Selection and marking are locked and alter only the state character, preserving encoding, line endings and scope. Checklist text changes invalidate an active selection; inspect and migrate explicitly instead of silently changing reserved work. Concurrent chats may reserve distinct topics. A chat remembers its latest selection. Any chat can resume an existing lesson by ID or reserve the next available topic with `start <chat> --next`.
