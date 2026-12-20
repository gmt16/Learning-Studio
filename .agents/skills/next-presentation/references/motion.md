# Educational animation

## Direct the explanation

Start with a question the learner should be able to answer by watching. When speech describes a mechanism, prefer `art` and demonstrate the change. Show the initial state, trigger the action on a narrated word, let the result settle and preserve stable landmarks. Let one moving object guide attention. A new camera angle, analogy, drawing technique or custom scene is welcome when it explains the concept better.

- In a hook, show the symptom while keeping the cause open. In answers, replay the choice and its consequence. In Review, simplify the diagram while retaining each action the narrator still describes.
- For a write followed by a read, anchor both verbs and set `motion.previewCue` to the write event. Start with the destination empty. Follow the payload out, show receipt, then follow the return while the stored copy remains visible. If the verbs are close, let the first action finish before the return moves. Check the settled result before the next cue.
- Vary a single condition. Move the VM between hosts and hold the datastore still. Then keep the host fixed and transfer the files. Show a restart after a failure differently from a live move.
- Show the disk expanding while the volume stays at its original size. Label the gap. Wait until the answer to demonstrate the partition and file system changes.
- For code, trace a value from an instruction to the changed output. For scheduling, eliminate ineligible destinations before indicating the selected node. Respect the source's actual sequence and uncertainty.

Keep reading, comparison and thinking time calm. Preserve the question clock and withhold answers. Captions, moving highlights, page turns, ambient loops and countdowns do not demonstrate a mechanism. Avoid decorative movement that competes with the explanation.

## Plan before synthesis

Use `motion` on teaching `art` scenes to record the visible change, what stays fixed when relevant, and the zero-based indices of the events that trigger it. Keep cues in ascending order. Use an empty list for a continuous custom demonstration. Mark critical examples with `preview: true`. Keep event anchors literal, in narration order and matched to valid line indices. The animation code draws the change. The plan alone creates no visuals.

Example scene for a block containing “Move the VM to Host B.”

```json
{
  "id": "compute", "block": "compute", "kind": "explain",
  "layout": "art", "asset": "compute", "simulation": true,
  "title": "Only the compute host changes",
  "lines": ["Move the VM"],
  "events": [{"anchor": "Move", "occurrence": 1, "focus": 0}],
  "motion": {
    "change": "The running VM moves from Host A to Host B.",
    "fixed": "Both hosts keep access to the same datastore.",
    "cues": [0], "preview": true, "previewCue": 0
  }
}
```

Inspect `motion` in estimate and compose. Aim initially for meaningful changes in about 60–80% of explanation and answer scenes when the material supports it. This is a planning prompt. A diagram-heavy lesson can exceed it, and a reading lesson can fall below it. Revisit missed mechanisms before spending. Never add filler to satisfy a percentage. Existing custom art without a plan remains usable and appears under `unplannedArt`.

## Object behavior and motion design

Plan the starting state, the object to follow, its trigger word, its path or transformation, the response, the settled result, the fixed landmarks and the reading interval. Use the existing `change`, `fixed` and `cues` fields. Choose the action that answers the learner's question. For a move, follow one object all the way to its destination. For a copy, keep the original visible and build a second instance. For failure, interrupt activity before showing a restart. Apply [visual design](visual-design.md) to the diagram and recheck the busiest frame.

Set `motion.previewCue` to the zero-based **event index** of the main action, included in `motion.cues`. For cues [1, 3, 5], choose 3 to preview the second action. This also prioritizes the scene. Omit it on continuous art or when the first cue is representative. Inspect the complete action in the final video when it exceeds a clip.

## Use both libraries

`W library` lists shared helpers, reads the selected course's private catalog and creates its `assets/objects/` and `assets/animations/` folders. It works before narration. Use the catalog's meanings and variants to discover related visuals. Reuse compatible objects, design new ones and save useful variations for later lessons. Keep each course independent. Read the optional direction file and inspect relevant objects before drawing new ones. Use custom art when it serves the lesson better.

For a working example, adapt [host.js](../animations/examples/host.js) into `assets/objects/host.js` and [compute.js](../animations/examples/compute.js) into `assets/animations/compute.js` only where appropriate. Add one standard catalog item per source using the exact paths above and IDs `host` and `compute`. Include version, meaning, variants, origin, license and each file's raw SHA-256 in `hash`. Preserve existing entries. Add `"objects":["host"], "visual":"studio-v1"` to the animation entry for these examples. List only the IDs it needs. Use `"objects":[]` for shared helpers alone. Omit the field for standalone JavaScript or conventional assets.

Each object source defines a local `function makeObject(...)` with parameters and return type of your choice. The animation receives these functions as `objects[id]`, the course `palette` and shared `motion` in its lexical scope. The renderer still calls `window.makeArt(root, {scene, lesson})`. Return a function of elapsed scene seconds. Render the complete state for any requested time, including backward seeks. Use the 1920 × 1080 canvas, reserve the course header and caption band and include a visible Simulation label where required. Review every dependency as trusted local code before use.

[Shared helpers](../animations/motion.mjs) are pure functions. Use any subset or write custom motion.

| Call | Result |
| --- | --- |
| `cue(scene, i)` | Event time in scene seconds. The underlying timestamps are absolute. |
| `progress(seconds, start, duration)` | Smooth 0–1 progress with clamped ends |
| `move(from, to, u)`, `grow(a, b, u)` | Interpolated coordinates or number |
| `travel(points, u)`, `transfer(points, u, count)` | Position along a polyline or staggered packets with position and opacity |
| `state(seconds, initial, [[at, value], ...])`, `outage(seconds, failure, recovery)` | Current state from ordered transitions or online, offline and restored states |
| `connection(u)`, `camera([x,y], zoom, u)` | SVG path attributes or a zoom transform around a point |
| `reveal(seconds, start, count, gap, duration)` | Progress for each successive element |

## Review the result

Inspect `motion.writeRead` in estimate, compose and delivery. It flags the first explicit write/save followed by read/reopen in an illustrated explanation, answer or review. A nonempty `missing` list calls for checking the narration against the planned event anchors. Resolve omissions or document intentional alternate cues. This English wording check is advisory. Inspect both directions in the rendered sequence even when the list is empty. Marked review scenes have priority among marked previews.

`W preview` returns up to three local clips, each up to three seconds with cached audio at 10 fps. They prioritize marked scenes and sample around the selected preview event or the first planned cue by default. Spare slots cover later actions. Inspect the action, stable objects, caption clearance and timing. For another moment inspect the final 30 fps video. If playback is unavailable, compare frames before, during and after the cue and report any unchecked audio or motion.

`W deliver` writes a private `motion-review.json` on a new render's review. Read the flagged intervals with absolute times in seconds. Template holds assume the visual model is static throughout the spoken block. Custom art is sampled twice per second in the diagram area, excluding captions, chapter turns and recall pauses. Check holds of eight seconds or longer and any planned animation with zero changed samples. Small or fast changes can be missed and decorative changes can mask a hold. Neither a plan nor pixel changes prove comprehension.

Review [visual craftsmanship](visual-design.md#review) before recording the sample results. Check whether the learner can identify what changed and what stayed fixed. Preserve deliberate stillness. Correct misleading movement and static explanations of important mechanisms, then repeat preview and render using cached narration. Record specific observed changes, intentional holds and any unchecked intervals in content-review.md. Keep clips and reports private.
