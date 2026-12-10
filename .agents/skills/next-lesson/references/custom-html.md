# Custom HTML contract

Read when creating or adapting HTML outside the shared renderer. The main specification still governs research, content and delivery. These requirements preserve the existing design and behavior; they do not authorize browser testing in the integrated skill.

## 4. Fixed visual system and HTML
Embed CSS/JS; work offline without a server or external dependencies. Use semantic HTML and readable tables/code. Target 1100px content width, a 250px sticky desktop TOC with in-page links, stacked mobile layout, and `16px/1.68 system-ui, sans-serif` body text. Sections: 16px corners, 26px padding, shared border/shadow.

Across lessons, use only these fixed color tokens, including SVGs and interaction states. Do not apply automatic dark themes.

Use the tokens from `node .agents/skills/next-lesson/scripts/context.mjs design` (shared CSS).

Page: `--bg`; sections/cards: `--paper`; body/secondary text: `--ink/--muted`; borders: `--line`. Header: `linear-gradient(125deg,var(--navy),var(--blue))`, white title, `--header-text` subtitle. Links/primary buttons: `--blue`; buttons use white text and `--button-hover`. Reset: `--muted`. Callouts: matching blue/green/amber backgrounds and foregrounds; warning border: `--warning-border`. Errors: `--incorrect`. Other tokens follow their names.

Use 3px `--focus` keyboard outlines with 2px offset. Ensure contrast, labeled controls, textual status, diagram titles/descriptions, and reduced-motion support.


### Course glossary and structure

Start from shared-renderer output for the requested topic and language, including its purpose block, glossary definitions, source numbering and all occurrence links. Preserve the exact numbered opening and final headings, matching TOC and local definition/occurrence IDs. Custom layouts or scripts must preserve the same glossary coverage, visible focus, adjacent arrows that show the canonical glossary term on hover and keyboard focus, and return behavior. Provide the language and any new central entries in the html record event. Keep question data in answer-data for exam extraction and feedback-link validation. Review vocabulary authored after rendering. Store all operational incidents in the single lesson log.

### Presentation
Use `section#quiz` with the heading **N. Knowledge check**, where N is the next number in the lesson's section sequence. Use the same number and title in its TOC link. Number the `.question` fieldsets independently, starting at 1, with legends: 1px `--line` border, 12px corners, 17px padding, 15px vertical margin, prompt weight 650. Stack clickable labels (6px 8px padding, 6px corners, `--option-hover`). Follow the five-item composition in [the teaching contract](lesson.md). On each fieldset retain `lang="en-US"`, `data-required`, `data-difficulty` and `data-scenario`. Put the English prompt in the legend and the count in one `p.instruction`: `Choose one.`, `(Choose two.)`, `(Choose three.)` or `(Choose four.)`. Put textual exhibits in `pre.quiz-exhibit` beside the legend and preserve indentation. Retain each labeled input and each lettered explanation in the same order as the alternatives. Use unique input groups/option values; store answer sets/explanations in data attributes or embedded JS. Feedback: `aria-live="polite"`.

### Interaction
Place **Check answers** and **Reset** after all questions. Initially hide answers/feedback. Only Check answers grades all questions, including unanswered items, and reveals:

- Correct/Incorrect/Unanswered, correct letters, and explanations for each question. If a nonempty selection has the wrong count, state the required count.
- `Score: X / N (Y answered)` and percentage: X awards 1 per exact selected/correct set match and 0 otherwise (order irrelevant); N includes all questions; Y counts questions with any selection. Present a study score, not the exam's scaled score or a pass prediction.

Allow edits/rechecks; edits clear feedback/score until resubmission. Reset clears selections, feedback, scores, and statuses, preserving questions/order.


Before delivery, test correct/incorrect single answers; exact, missing, extra and same-count-wrong multiple selections; unanswered items; scores; edits/rechecks; and Reset. Include two-, three- and four-answer cases. Use non-browser tests in this workflow . Inspect custom HTML/CSS/SVG and accessibility separately; shared-engine tests do not prove those properties.
