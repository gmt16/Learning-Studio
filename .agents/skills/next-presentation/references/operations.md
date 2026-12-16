# Local production

## Prepare and inspect

In the skill directory run `pnpm install --frozen-lockfile`, `pnpm run setup`, `pnpm run doctor` and `pnpm test`. Use `run` explicitly. Run `pnpm run typecheck` and `pnpm run test:media` for type checking and a synthetic end-screen and package test. Use `node scripts/doctor.mjs "Course"` after identity setup. An optional `--online` reads voice and subscription status. Diagnostics do not synthesize. Use a current Node 24 runtime and the pinned pnpm. Keep the sibling next-lesson directory in place. The renderer uses its local Chromium and the platform FFmpeg packages.

Use ELEVENLABS_API_KEY only for the private voice process. If Windows did not inherit it, set `$env:ELEVENLABS_API_KEY=[Environment]::GetEnvironmentVariable('ELEVENLABS_API_KEY','User')` within the same private command. Do not echo it, put it in a project, send it to the renderer or ask for it in chat. Allow voice read, user read and text-to-speech. A key spending cap is useful. No purchases or plan changes.

## Produce

1. Resolve a review mismatch by comparing the actual HTML, review and evidence. After resolving it, document the discrepancy and reasoning in reconciliation.json and set accepted to the digest printed by the guard. Never overwrite a written review.
2. For a new identity author the lesson first. Run `W sample-estimate`, show the cost and issue only an authorized hook with `W sample-narrate --plan <plan>`. Run `W sample`, show the audiovisual trial and use `W accept-profile --plan <digest>` after creator approval. Reuse an approved identity. A supplied and already approved equivalent can be adopted with its documented evidence and the exact previewKey from `W brand`. No repeated voice auditions.
3. Inspect the exact pronunciation changes, claims, evidence, event anchors, labels and layout before spending. Show the block IDs grouped by request in `pending`, characters and estimated credits from `W estimate`. The separate `changes` list compares previously recorded requests. Confirm scope only when needed. Use the returned plan for `W narrate`. The ledger reserves one call per missing request. A rerun uses verified responses. A deliberate change requires a reason, a visible diff and an updated estimate.
4. Run compose and preview. Inspect representative frames including the end guides and captions on a small screen. Render, then deliver. Normal output is a summary. Keep raw evidence local. Check validation.json and previews/review.jpg, preferably at most six frames and up to two short critical audio excerpts. Inspect the candidate thumbnail. Record actual observations, uncertainties with timestamps and the exact `reviewKey` in content-review.md. It combines the render key and thumbnail SHA-256. Correct proven defects, then validate the changed dependencies. Repeat deliver to promote. Check six readable files. Never infer perceived sync from timing data.
5. Report the full viewing, pronunciation, pacing, accuracy, small-screen checks, music, caption overlap and navigation still owed by the creator. After explicit creator approval use `W approve --plan <delivery digest>` only for that delivery. Keep release and end-screen linking manual.

## Optional cleanup after delivery

Use the same course, lesson, checklist and original chat as the delivery. A cleanup request or reply goes directly to these commands. Skip `start` and production. For example, from the library root in the original chat, preview with

```sh
node .agents/skills/next-presentation/scripts/workflow.mjs cleanup "My Course" 01.02 --dry-run
```

Report the number of files and estimated space from `reclaimableBytes`. Ask at the end of the delivery report and wait for explicit consent. Only then repeat the command without `--dry-run` and report `removedBytes`. A declined or unanswered offer leaves all files intact. A failed preview or cleanup does not change delivery status.

Cleanup verifies all six delivered hashes and skips other lessons. It removes only numbered JPEG frames and `mix.pcm` inside this lesson's render folders under `scenes/`. It preserves `master.mp4`, `render.json`, the frame index, paid voice files, previews, review records and final outputs. A later render regenerates missing frames as needed. No approval, synthesis or publication occurs.

## Sound and timing

Check the first turn in preview. The chapter timestamp targets the page turn. Captions and event anchors stay on the narration clock. A turn follows the full exercise countdown and does not use any of the final 15 seconds.

The sample and composition scan decoded speech for isolated 70–105 ms bursts with persistent 660 Hz and 1320 Hz components between quiet intervals. A match is silenced with short fades in a copy. Original audio, receipts and word times are unchanged. Check `audioRepairs` in the command output or validation.json and listen around each reported video time. If the sound is intentional or speech was affected, set `"cleanBeeps": false` on that storyboard scene and recompose with the cached voice. Other noise or a tone overlapping speech needs separate review. Never resynthesize automatically to fix a sound.

## Recover

Resume in the same chat. Preserve live lock files. Check the process and owner before removing any abandoned lock. Keep ledger, response, state and promotion records. Check the old and new hashes before recovering a promotion interruption. Restore the prior package from the recorded backup if promotion never completed. Re-run deliver against current inputs.

An interrupted paid request without a saved response blocks spending, including changed requests. Inspect the ledger and provider history, request ID and quota delta. Never reset the ledger, alter text to force a retry, or assume a missing file means zero cost. Restore the exact response from backup when available.

If no response can be recovered, wait for provider confirmation. In the lesson directory write resolution.json with the original ledger `key` and exact attempt timestamp `at`, a nonempty `evidence` summary without secrets, `outcome` and numeric `cost`. Use `not_processed` with zero credits only when confirmed, or `charged_no_audio` with the confirmed positive cost if billed. Leave uncertain cases blocked. Run `W reconcile` under the original chat binding. This records the resolution without issuing voice.

Run the appropriate estimate again. Show the previous charge, reason, affected blocks and new estimate. Only after explicit authorization for this additional attempt run `W narrate --plan <new-plan> --retry` or `W sample-narrate --plan <new-plan> --retry`. The ledger retains previous attempts and their costs. Never automate retries. Use a different chat only for a different presentation.

Back up the entire course including .work, private sources, identity, notices, ledger, cached audio, and final packages. Preserve the library chat bindings when moving a library. No operational data belongs in the public skill.
