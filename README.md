# Learning Studio

**TL;DR** — Four Codex skills turn a syllabus or exam guide into an offline study kit. The checklist guides lesson creation, lesson quizzes supply the exam questions, and an index brings the material and learner progress together.

## Getting started

1. Install Node.js and run `node --version` in a terminal to confirm it is available. The project has been tested with Node.js 24.
2. Clone this repository and open its root folder in Codex. Keep all four skills together in `.agents/skills/`. They share scripts and use the repository root to locate your courses.
3. Start a chat in the project and give `$next-checklist` a syllabus PDF, a URL, or an outline in plain text. It writes `checklist.md` in a new or empty course folder. Use that file in a new chat to create your first lesson with `$next-lesson`.

## Workflow

Run these prompts in Codex, in order. Replace the placeholders with your paths.

| Step | Prompt | When to run it |
| --- | --- | --- |
| 1. Plan | `$next-checklist <PDF, URL, or outline text>` | Once, to define the learning objectives. |
| 2. Teach | `$next-lesson "<path to checklist.md>"` | Once per topic, using a new chat for each lesson. |
| 3. Assess | `$next-exam "<course directory>"` | Once all lessons are complete, using a new chat for each exam. |

When the first lesson is complete, `next-lesson` runs `next-index` to create `index.html` in the course directory. Each subsequent lesson completion and each exam publication, including revisions, refreshes that same file. Open the index from the link in the lesson or exam delivery. To refresh it manually, run `$next-index "<course directory>"`.

## Skills

### `next-checklist`

Breaks the supplied outline into lesson-sized topics, orders them by prerequisite, and maps each topic back to its source. The resulting checklist defines what each lesson should cover.

### `next-lesson`

Reserves the first pending topic and researches it using reliable sources. It produces a self-contained HTML lesson with a glossary and a five-question interactive quiz, plus Basic and Cloze flashcards for Anki. After validation, it marks the topic complete and adds the lesson to the course index. Return to the same chat to resume or correct that lesson.

Use only HTML you wrote or obtained from a trusted source when supplying lesson sections or custom lessons. The renderer embeds section markup in the finished lesson, so active content can run in the learner’s browser even when the file is opened offline. If you only need the information from an unfamiliar web page, use its text as a reference and write the lesson markup yourself.

### `next-exam`

Reviews questions from the completed lessons and selects them by topic coverage and prior use. It publishes a timed, offline HTML exam. After submission, learners can review their score, read the explanation for each option, and revisit the source lesson.

### `next-index`

Builds an offline dashboard for opening lessons and exams. The index follows checklist order and lists the newest revision of each exam first. If a revision listed in the exam inventory is missing, the refresh identifies it so you can restore it or confirm its removal. Opening a lesson marks it as read. Finishing an exam launched from the dashboard updates its latest score. Learners can export and restore their progress or import a result from an exam taken separately.

## Feedback and issues

Use GitHub Issues for bug reports, content corrections, and suggestions. For bugs, include steps to reproduce and the expected and actual results. For corrections, include a supporting source. The maintainer handles code changes directly.

## License

Learning Studio is distributed under the [MIT License](LICENSE.md).
