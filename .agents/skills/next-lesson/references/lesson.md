# Lesson specification

Create one self-contained HTML5 lesson in the selected language (default **en-US**) for the selected Markdown topic. Teach its scope and necessary prerequisites, preserving the subject's terminology and defining acronyms on first use. The checklist determines subject, audience/level, version, exam alignment and source material; infer no vendor, product version or certification from the skill.

## Research

Prefer primary sources appropriate to the subject: official documentation, specifications, original publications and authoritative educational references. Read references actually needed for the topic and link specific supporting pages. If a certification is identified, consult its official guide and distinguish local lesson IDs from official objectives. Label supplementary sources and unresolved uncertainty.

Verify version-sensitive claims, availability, prerequisites, defaults, limits and quiz keys. Reuse evidence already checked in this execution; revisit changed, uncertain or unsupported claims. Stop expanding research once the selected scope and keys are supported. Keep broader-product claims within the course's applicability boundaries. Use only consulted sources in the reference list.

Keep operational incidents in the single lesson log. Publish only technical applicability and supported claims. Unresolved essential gaps block completion.

### Citation display

Use compact numbered links throughout the lesson, including tables, callouts and quiz feedback: `<a href="SOURCE_URL">[1]</a>`. Place citations beside the supported claim; separate multiple citations with spaces (`[2] [5]`). Each number links directly to the source URL and matches its 1-based position in the lesson JSON's `references` array. Reuse the same number for the same source throughout the lesson. Inline citation labels contain only `[n]`; keep source titles and descriptions in the final reference list.

End the lesson with **Lesson references**, after the technical glossary. List the sources supporting the teaching sections and quiz once in a numbered list, matching the inline numbers, with each source's linked title and relevant version/applicability notes. Apply the same convention to custom HTML. Validation checks numbered links against the saved bibliography, including quiz feedback. Review whether the cited source supports the claim.

## Teaching

Work from the declared audience and prerequisites. Identify each central concept, its dependencies and the action the learner should be able to perform. Order instruction so a learner encounters a component before a mechanism depends on it. Revisit assumed knowledge briefly at first use. Treat completion markers as authoring progress; infer no learner mastery from them.

The renderer owns the opening and final headings. Supply purpose (topic and purpose only), prerequisites and learning objectives as separate fields. Use observable objectives. Put exam mapping, architecture and caveats in subsequent teaching sections. Finish with consecutively numbered Knowledge check, Technical Glossary and Lesson references.

Explain what a central concept is, the problem it solves, how it behaves and when it applies. For a mechanism, trace the normal path in steps: starting state, acting component, change and observable result. For a decision, work through one realistic case aloud, then vary one consequential condition and ask the learner to predict or justify the outcome before viewing feedback. For a procedure, include prerequisites, ordered actions, expected results and verification. Prioritize exceptions by their consequences and relevance to the stated objective.

Match depth to the official exam verb and version. A comparison calls for distinguishing criteria and close alternatives. Configuration calls for actions, outcomes and checks. Distinguish local locators from official objectives; domain weights alone do not establish that an exception is frequently tested. General courses use their checklist objectives.

Place a labeled diagram beside the mechanism it explains, a table beside alternatives with common criteria, or an analogy beside a difficult relationship. State the correspondence and where an analogy breaks down. Select these tools according to the reasoning they support. The instructional body may reach twice the length of a comparable existing lesson when each addition teaches a missing dependency, step, decision or practice opportunity. Exclude the glossary, quiz and references from that comparison.

Review each objective against a teaching passage and a practice task. Trace one mechanism or decision using only material available up to that point. Re-read passages that introduce several new concepts together from the perspective of a learner with the declared prerequisites. Keep related ideas together when the passage makes their relationship clear. Introduce a detail at the point where the learner first needs it. Use the reasoning needed for the next passage to judge the grouping; no fixed term count is required. Teach assessed distinctions in the body even when the glossary defines every term.

## HTML and design

Use the shared renderer and palette for offline, embedded CSS/JS; outputs live in the selected checklist's folder, organized by module. Metadata belongs in content, not generated filenames. Preserve unrelated lessons.

Use semantic HTML, readable tables/code, labeled controls, textual status, SVG titles/descriptions, keyboard focus, contrast and reduced-motion support. Obtain shared colors with `context.mjs design`; use their tokens in SVG and custom styles. Custom HTML follows `custom-html.md`. Shared defaults do not prove the quality of authored markup. Set `lang` to the selected language; no automatic dark theme.

For non-English checklists, supply `title`, `module_title` and `course_title` in the lesson JSON as needed for display labels in the selected language. Keep proper names and canonical filenames intact.

## Knowledge check

Write exactly **five original en-US questions**. Keep prompts, exhibits, alternatives and explanations in English under every lesson language. Draw the assessed distinctions from the taught objectives and verify each key against the relevant official documentation, terminology and version. Write original cases without exam dumps.

| Type | Items | Correct per item | Minimum options |
|---|---:|---:|---:|
| Multiple Choice | 2 | 1 | 4 |
| Multiple Select | 1 | 2 | 4 |
| Multiple Select | 1 | 3 | 5 |
| Multiple Select | 1 | 4 | 6 |

Assign `difficulty` independently of answer count and vary item order and key positions. Use **one Easy** item for knowledge and comprehension, **two Medium** for applying a taught rule to a new example, and **two Hard** for interpreting evidence, troubleshooting or deciding between competing solutions. At least three items require contextual reasoning (`scenario: true`). For higher-order objectives identify the worked example and change a condition that changes the reasoning. An item can cover related objectives.

Select the question pattern that fits the objective. Use concepts and terminology, professional scenarios, requirements and constraints, troubleshooting, behavior prediction, configuration, comparison and decision-making, prerequisites and limitations, or exhibit interpretation. For an exhibit supply the optional plain-text `exhibit` field with meaningful line breaks and spacing. Include all evidence a learner needs in the item itself. Use BEST, FIRST, NEXT, MOST likely, MINIMUM, MAXIMUM, DEFAULT, SUPPORTED or RECOMMENDED when the scenario or cited source establishes the criterion.

Give every Multiple Select at least two distractors. Build plausible alternatives from common misconceptions, partial truths, wrong context or sequence, missing prerequisites, unsupported configurations, version conflicts, similar technologies or an unmet requirement. Match grammar, vocabulary and length. Remove ambiguity, trivia, answer-position patterns, giveaways between questions and all/none-of-the-above choices. Explain each alternative individually against the case. Include the teaching-section link and numbered official reference in feedback.

Before delivery, include a Markdown table in the quiz area of `content-review.md`, one row per item, using the columns below. Cite the consulted official page or its lesson reference number with applicable version. Identify the deciding facts for Hard items and why a plausible distractor fails. Review the five together for concept coverage, independence, language, key positions and originality. Correct defects before recording review.

| Item | Objective and teaching passage | Official source and applicability | Reasoning and distractor |
|---|---|---|---|
| Q1 | … | … | … |

The shared renderer supplies question numbering, labels and answer-count instructions. Its engine handles exact-set grading, unanswered/wrong-count feedback, study score, edits/rechecks and Reset. Custom engines retain those behaviors and need their own evidenced tests.

## Quality check

Review source support, scope, applicability, versions, procedures and quiz keys. Inspect authored structure, SVG, responsive CSS, keyboard semantics, anchors and embedded resources. Run shared structural/interaction checks and fix defects. Report actual limitations: static/minimal-DOM tests do not establish visual rendering, real keyboard behavior or subject accuracy.

Save complete HTML, generate both TXT files, validate the set and deliver through the skill. Completion follows successful technical review automatically; retain all continuity records.
