---
name: next-presentation
description: Turn one completed Next Lesson HTML into a narrated en-US video with synchronized motion, embedded captions and a local YouTube review package. Resume or revise that presentation in its original chat.
---

# Next Presentation

Use `$next-presentation "Course"`, `$next-presentation "Course" lesson-id` or `$next-presentation "Course/Module/Lesson.html"`. Accept an alternative checklist via `--checklist "Course/topics.md"`. One chat owns one presentation. Never edit written course progress, launch a lab, publish, create a channel or send media externally. ElevenLabs narration is the only paid operation.

Use Node 24. From the library root, `W command` below means `node .agents/skills/next-presentation/scripts/workflow.mjs command "<input>" [id]`. Repeat the same selection and flags on each command. Paths resolve from the library. Use CODEX_THREAD_ID or pass `--chat <stable-key>`. Set up missing dependencies using [operations](references/operations.md).

1. Run `W start`. Honor an existing binding, stop on exhaustion and report pending revisions separately. Clarify only ambiguous choices. For an authorized revision review the diff and run `W revise`. Inspect the returned workspace, source.json and the published HTML. Reconcile any review mismatch before spending.
2. Read [authoring](references/authoring.md) and [schemas](schemas/v1.mjs). Create or reuse the private course identity, objectives, script, storyboard and metadata. Review the claims, complete objective matrix, pronunciation, layout and sample before synthesis.
3. Follow [production and recovery](references/operations.md). Show `W estimate` totals, use `W narrate --plan <plan>` for the authorized missing blocks, then `W compose`, `W preview`, `W render` and `W deliver`. Never bypass a charge or integrity guard. Resolve concrete failures and resume with verified cached results. For revisions consult [dependencies](references/dependencies.md).
4. On `review_sample` inspect the compact report, montage and thumbnail. Check that the longest chapter heading is readable after the page settles and before narration resumes. Listen at any `audioRepairs` times. Record the actual checks with the returned `reviewKey` in content-review.md and repeat `W deliver`. This key binds the render to the exact thumbnail. Open the six outputs and report local links, duration, actual credits, reuse and specific pending checks in the user's language. Creator review starts pending. Publication stays manual.
5. Only after `deliver` returns `delivered`, preview optional cleanup with `W cleanup --dry-run`. End the delivery report by asking in the user's language if they want to remove this lesson's temporary frames and audio mix. Include the estimated space and mention that future edits may take longer to render. If there is nothing to remove, skip the question. Never delete automatically. Wait for explicit consent for this lesson before running `W cleanup` in the original chat. Report the result. Cleanup and creator approval are independent.
