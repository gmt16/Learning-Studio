# Course design and creation profile

The [next-lesson contract](../../next-lesson/references/checklist.md) defines supported input. This profile narrows it for newly authored courses without changing compatibility for existing checklists.

## Scope and evidence

Distinguish the **scope source** (the supplied syllabus or exam requirements) from **teaching references** (sources used to explain it). Assign source aliases such as S1, S2 in the header, with a URL, local path, or a description identifying supplied text. Link accessible primary or authoritative teaching references; record access/revision dates only when actually observed. A local file path is provenance, not a publicly accessible teaching reference. Record enough of the source title, version and section names to keep mappings intelligible if a file moves.

For an exam, retain official objective IDs and label any positional bullet numbers as editorial locators, not official subobjective IDs. Preserve domain weights when supplied, without inventing a proportional lesson count or a guarantee of passing. For a course, use source modules, sections, page ranges or paragraph locators. Numbered lesson IDs belong to the learning sequence, independently of official numbering.

Inventory each requirement occurrence. Map it to one or more lesson IDs; account for repeated occurrences even when one lesson covers both. Distinguish source requirement occurrences, unique requirements, core lessons and supplementary lessons when summarizing counts. Split/consolidated requirements mean these counts need not match. If requirements are not individually enumerated, explain the unit used for coverage. Exclusions need a reason; an excluded testable requirement makes exam coverage partial and must be disclosed. A gap caused by missing essential input prevents ready delivery.

## Lesson boundaries

Use an observable action and object in each title. One lesson should have a coherent central outcome teachable and assessable in the next-lesson package (including its five-question quiz). Let complexity determine the count rather than prescribing a fixed duration or one lesson per source bullet.

Scope explains what to teach, the intended depth, useful examples/practice, and boundaries against nearby topics. Preserve the source's cognitive demand: an objective to identify components does not become an official requirement to deploy them. For procedural/scenario objectives, include prerequisites, choice of workflow and verification where relevant. Put foundational topics before their dependents; next-lesson selects by file order, not dependency scheduling.

Supplementary lessons must have `Type: Supplementary`, a `Rationale:` explaining their learning value, and a `Source:` identifying the supported requirement/topic or prerequisite relationship. Explicitly state that they add no official requirement. Core is the default type. Consolidate redundant reinforcement; add standalone supplements only when they warrant their own lesson.

## Markdown to generate

Keep all course-wide guidance before the first `##` heading. A later `##` becomes a module; trailing commentary can become the last topic's metadata. Use one top-level title and numbered `## NN - Module title` headings, with no empty modules or repeated module numbers. Course/module/topic names must be safe for Windows filenames. Prefer short descriptive titles; detailed boundaries belong in Scope.

Header fields:

- `Language: en-US`, `Audience:`, `Prerequisites:`, `Sources:` and `Coverage:` are required and nonempty. State `None` or `Not specified; assumed ...` honestly when appropriate.
- `Version:` and `Exam:` are conditional; omit them when irrelevant and never invent a version. They become next-lesson header labels.
- Under Sources, define scope-source aliases and separate teaching references. Retain the verified baseline and only version differences, terminology or research boundaries that affect lesson creation.
- Coverage summarizes the mapping, supplements, justified exclusions and any uncertainty. Keep enough per-topic provenance to audit that summary.
- Link to next-lesson using a relative path calculated from the actual course directory, including for nested destinations.

Keep the header focused on information needed to select, generate or trace lessons. State shared dates and guidance once. Include a locator legend/table only when needed to resolve source mappings. Keep validation methodology, research logs, routine access notices and administrative explanations in working analysis or the delivery message; retain material coverage limitations in the checklist.

Centralize teaching references before the first module, explicitly listing the modules or lesson IDs each reference applies to. Shared references apply to every lesson in the named modules; keep lesson-level `Teaching references:` only for additions or exceptions, with their meaning explicit. Preserve per-lesson `Source:`/`Exam:` mappings, `Scope:` and relevant `Dependencies:`. Concision comes from removing repetition and process prose, not shrinking, merging or weakening lessons. Add no companion report solely to relocate boilerplate.

Topics use exactly `- [ ] NN.NN - Action-oriented title`, with unique IDs and a module prefix matching the heading. Use at least two digits per segment; numbering can grow beyond 99. All topics start pending. Indented bullets contain nonempty `Scope:` and either `Source:` or `Exam:` (both may be useful). These are prose metadata to next-lesson, not new configuration fields. Use `Type: Supplementary` and `Rationale:` for additions, and `Dependencies: 01.01, 01.02` only for prerequisites earlier in the checklist. Omit Dependencies when none. Keep comparisons and forward cross-references in Scope instead.

Use plain metadata bullets, not nested task checkboxes. Generated checklists contain no fenced code samples or additional heading levels. This avoids hiding intended lessons from the parser. General manually authored checklists can still use the broader next-lesson contract.

Illustrative shape only: replace the source descriptions and teaching references with the actual evidence. Do not deliver placeholders or claim this example was externally verified.

```markdown
# Introductory Statistics — Checklist

Language: en-US
Audience: Beginners comfortable with arithmetic.
Prerequisites: Fractions and percentages (assumed).
Sources: S1 — user-supplied course outline, sections A and B.
Teaching references (all lessons in module 01): Include actual consulted source links here.
Coverage: Both supplied sections are mapped to two core lessons; no supplementary lessons or exclusions.

Lesson numbers are editorial identifiers. Source locators refer to the supplied outline.
Create lessons with [next-lesson](../.agents/skills/next-lesson/SKILL.md).

## 01 - Describing Data

- [ ] 01.01 - Compare measures of central tendency
  - Source: S1, section A — Mean, median and mode.
  - Scope: Compute and compare mean, median and mode in small datasets; explain the effect of outliers. Leave measures of spread to 01.02.
- [ ] 01.02 - Interpret measures of dispersion
  - Source: S1, section B — Range and standard deviation.
  - Scope: Compare spread in datasets with similar means; interpret range and standard deviation with worked examples. Formal estimation theory is outside this course.
  - Dependencies: 01.01
```

## Review before delivery

Read the entire source inventory against the final checklist, then read each lesson back against its cited source. Verify identifiers, scope depth, language, ordering, useful teaching references and supplementary rationale. Check that centralized references resolve unambiguously for each intended lesson and that brevity preserves teaching detail and traceability. Resolve missing requirements, accidental duplicates and ambiguous version changes. Report which checks were possible; structural validation cannot prove that sources exist, locators are accurate, English is correct, or coverage is complete.
