# Learning Studio

Turn a syllabus or exam guide into an offline course with HTML lessons, quizzes, Anki flashcards and timed practice exams.

## Get started

1. Install Node.js 24.
2. Clone this repository and open its root folder in Codex.
3. Run the prompts below in Codex. Replace `My Course` with your course folder name.

| Prompt | When to use it |
| --- | --- |
| `$next-checklist <PDF, URL or outline>` | Once at the start of a course. |
| `$next-lesson "My Course/checklist.md"` | Once per lesson. |
| `$next-presentation "My Course"` | Optional, once per narrated video from a completed lesson. |
| `$next-exam "My Course"` | After all lessons are complete. |
| `$next-index "My Course"` | Only if you need a manual refresh. |

Start a new chat for each lesson or exam. Return to the original chat for corrections.

## How the skills work

**`next-checklist`** breaks your syllabus or exam guide into lessons and puts prerequisites first. It saves the outline and learning goals in `checklist.md`.

**`next-lesson`** finds the first unfinished topic, researches it and creates an HTML lesson with a glossary, a quiz and Anki flashcards. It then marks the topic complete.

**`next-exam`** asks about format, coverage and question reuse on the first run. It builds timed exams from lesson quizzes using your saved preferences and question history. After submission, you can review explanations for each answer.

**`next-index`** updates the course dashboard automatically after each lesson or exam. Open `index.html` offline to study, track progress and review scores.

## Make a local video lesson

Follow the [setup guide](.agents/skills/next-presentation/references/operations.md) once. Narration uses paid ElevenLabs credits. You can review the estimate before generation.

In a new Codex chat, run `$next-presentation "My Course"` for the next completed lesson or add a lesson ID, as in `$next-presentation "My Course" 01.02`.

The skill saves the video, thumbnail, captions, transcript, description and references in `Presentations/`.

---

Report bugs or suggest corrections through GitHub Issues. For content corrections, include a source.

[MIT License](LICENSE.md)
