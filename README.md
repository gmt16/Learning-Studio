# Learning Studio

**Knowledge is everywhere. Learning needs structure.**

Learning Studio transforms scattered information from authoritative sources into structured, self-paced courses designed for understanding and long-term retention.

Powered by five Codex skills, it turns a syllabus or exam guide into organized modules and lessons, with self-contained HTML pages, narrated videos, Anki flashcards, quizzes, and timed practice exams.

## Example courses

**VCP-VVF 2V0-16.25** was generated with the five Learning Studio skills. It includes 52 interactive lessons with quizzes, Anki flashcards and three timed practice exams.

[Open the course on GitHub Pages](https://gmt16.github.io/vcp-vvf-administrator/) · [View the course repository](https://github.com/gmt16/vcp-vvf-administrator)

**Kubernetes for the VCP-VVF Administrator** was generated with the five Learning Studio skills. It includes 12 interactive lessons with quizzes, Anki flashcards and three timed practice exams.

[Open the course on GitHub Pages](https://gmt16.github.io/kubernetes-for-vcp-vvf/) · [View the course repository](https://github.com/gmt16/kubernetes-for-vcp-vvf)

## Get started

1. Install Node.js 24 and run `git clone https://github.com/gmt16/Learning-Studio.git`.
2. Open `Learning-Studio` in Codex and attach your syllabus PDF.
3. Send `$next-checklist Use the attached PDF to create "My Course"`.
4. Send `$next-lesson "My Course/checklist.md"` to create the first lesson.
5. After the first lesson, open `My Course/index.html` in your browser to study offline.

The dashboard saves progress and exam scores in your browser. Export progress before moving the course or switching browsers. Git ignores generated courses.

## Skills

A separate chat for each lesson, exam or video can help keep context together. You can also create several in one chat or resume and revise them in any chat. Identify an existing lesson or exam by its ID, or a video by its lesson ID or HTML path. Content defaults to US English.

| Codex prompt | What it does |
| --- | --- |
| `$next-checklist <source> "My Course"` | Turns a PDF, URL or pasted outline into `checklist.md`, ordering lessons by prerequisite. |
| `$next-lesson "My Course/checklist.md"` | Researches the next topic, writes the lesson and five-question quiz, updates the glossary and exports Anki cards. |
| `$next-index "My Course"` | Updates the dashboard automatically after each lesson or exam. Run manually to rebuild it. |
| `$next-exam "My Course"` | Once all lessons are ready, builds one timed exam from their quizzes. Remembers coverage and question reuse preferences. |
| `$next-presentation "My Course"` | Saves a narrated, captioned video of the next completed lesson in `Presentations/`. Append a lesson ID like `01.02` to pick one. |
| `$next-presentation "My Course" --prepare` | Prepares one lesson, including a silent storyboard, thumbnail and credit estimate. Uses no ElevenLabs credits. |
| `$next-presentation "My Course" --finish` | Resumes the next prepared lesson, rechecks costs and completes narration, synchronization and delivery. |
| `$next-presentation "My Course" --status` | Shows progress, recorded charges and estimated credits for prepared lessons without changing files. |

**Videos require [one-time setup](.agents/skills/next-presentation/references/operations.md) and paid ElevenLabs credits.** Review the estimate before generating narration.

---

[Report a bug or suggest a correction](https://github.com/gmt16/Learning-Studio/issues) · [MIT License](LICENSE.md)
