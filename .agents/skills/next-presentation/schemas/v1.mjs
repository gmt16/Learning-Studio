import { z } from "zod";
import { ensure, safeName } from "../../next-lesson/scripts/io.mjs";
import { anchorIndices } from "../scripts/anchors.mjs";
const text = z.string().trim().min(1);
const id = text.regex(/^[a-zA-Z0-9][\w.-]*$/).refine((x) => safeName(x) === x);
const ids = z.array(id).min(1);
const dictionary = z.record(text, text);
const version = z.literal(1);
const box = z.tuple([
  z.number(),
  z.number(),
  z.number().positive(),
  z.number().positive(),
]);
export const profile = z
  .object({
    version,
    approvedPreview: text.optional(),
    channel: text.optional(),
    logo: text.optional(),
    music: text.optional(),
    chapterTurns: z.enum(["sound", "silent", "off"]).optional(),
    fonts: z.array(text).max(2),
    palette: z.object({
      background: text,
      surface: text,
      text,
      muted: text,
      focus: text,
      mint: text,
      warning: text,
      error: text,
    }),
    voice: z.object({
      id,
      model: id,
      language: z.literal("en"),
      settings: z.record(text, z.union([z.number(), z.boolean()])).default({}),
      format: z.literal("mp3_44100_128"),
      creditsPerCharacter: z.number().positive(),
    }),
    pronunciations: dictionary,
    attribution: text,
  })
  .strict();
export const objectives = z.object({
  version,
  items: z
    .array(
      z.object({
        id,
        goal: text,
        sourceGoal: text.optional(),
        passages: ids,
        explain: ids,
        visual: ids,
        practice: ids,
        review: ids,
      }),
    )
    .min(1),
});
export const script = z.object({
  version,
  sourceHash: text,
  blocks: z
    .array(
      z.object({
        id,
        intent: text,
        goals: z.array(id),
        display: text,
        spoken: text,
        pronunciation: dictionary,
        pause: z.number().min(0).max(8),
        evidence: ids,
        wordTiming: z
          .object({
            audioHash: z.string().regex(/^[a-f0-9]{64}$/),
            words: z
              .array(
                z.tuple([
                  text,
                  z.number().nonnegative(),
                  z.number().positive(),
                ]),
              )
              .min(1),
          })
          .optional(),
        context: z
          .object({
            previous_text: text.optional(),
            next_text: text.optional(),
          })
          .optional(),
      }),
    )
    .min(1),
});
export const storyboard = z.object({
  version,
  scenes: z
    .array(
      z.object({
        id,
        block: id,
        chapter: text.optional(),
        cleanBeeps: z.boolean().optional(),
        kind: z.enum([
          "hook",
          "title",
          "objectives",
          "context",
          "explain",
          "practice",
          "answer",
          "review",
          "end",
        ]),
        layout: z.enum([
          "title",
          "steps",
          "code",
          "flow",
          "compare",
          "end",
          "art",
        ]),
        simulation: z.boolean(),
        title: text,
        lines: z.array(z.string().min(1)).max(7),
        prompt: text.optional(),
        asset: id.optional(),
        motion: z
          .object({
            change: text,
            fixed: text.optional(),
            cues: z.array(z.number().int().nonnegative()),
            preview: z.boolean().optional(),
            previewCue: z.number().int().nonnegative().optional(),
          })
          .optional(),
        events: z.array(
          z.object({
            anchor: text,
            occurrence: z.number().int().positive().default(1),
            focus: z.number().int().nonnegative(),
          }),
        ),
      }),
    )
    .min(1),
  safe: z.object({ caption: box, left: box, right: box }),
});
export const metadata = z.object({
  version,
  captionTerms: z.array(text).optional(),
  titles: z.array(text.max(100)).min(2),
  description: text,
  keywords: z.array(text),
  playlist: text,
  comment: text,
  thumbnailArt: z.object({ path: text, hash: text }).optional(),
  thumbnail: z.array(text).min(1).max(3),
});
export const catalog = z.object({
  version,
  items: z.array(
    z.object({
      id,
      version: z.number().int().positive(),
      meaning: text,
      variants: ids,
      path: text,
      origin: text,
      license: text,
      hash: text,
      objects: z.array(id).optional(),
      visual: z.literal("studio-v1").optional(),
    }).refine((item) => !item.visual || !!item.objects, {
      message: "Visual helpers require an animation with an objects list",
    }),
  ),
});
export const state = z
  .object({
    version,
    chat: text,
    id,
    checklist: text,
    revision: z.number().int().positive(),
    stage: z.enum([
      "reserved",
      "authored",
      "narrated",
      "composed",
      "validated",
      "delivered",
      "blocked",
    ]),
    human: z.enum(["pending", "approved"]),
  })
  .passthrough();
function index(rows) {
  const m = new Map(rows.map((x) => [x.id, x]));
  ensure(
    new Set(rows.map((x) => x.id.toLowerCase())).size === rows.length,
    "Duplicate ID",
  );
  return m;
}
export function validate(input) {
  const { source } = input;
  const goals = index(objectives.parse(input.objectives).items);
  const required = new Set(source.objectives || []);
  const covered = new Set();
  for (const g of goals.values()) {
    ensure(
      !g.sourceGoal || required.has(g.sourceGoal),
      "Unknown source goal " + g.id,
    );
    covered.add(g.sourceGoal ?? g.goal);
  }
  for (const goal of required)
    ensure(covered.has(goal), "Missing source objective: " + goal);
  const blocks = index(script.parse(input.script).blocks);
  const board = storyboard.parse(input.storyboard);
  const scenes = index(board.scenes);
  const opening = board.scenes
    .map((s) => s.kind)
    .filter((kind, i, kinds) => !i || kind !== kinds[i - 1]);
  ensure(
    ["hook", "title", "objectives", "context"].every(
      (kind, i) => opening[i] === kind,
    ),
    "Opening requires hook, title, objectives and context in order",
  );
  const { left, right, caption } = board.safe;
  ensure(
    JSON.stringify([left, right, caption]) ===
      JSON.stringify([
        [130, 305, 742, 418],
        [1048, 305, 742, 418],
        [96, 880, 1728, 115],
      ]),
    "Unexpected safe area",
  );
  ensure(
    board.scenes[0].chapter &&
      board.scenes.filter((s) => s.chapter).length >= 3 &&
      board.scenes.at(-2)?.kind === "review",
    "Check chapter structure and final review",
  );
  const assets = index(catalog.parse(input.catalog).items);
  const evidence = new Set(
    [...source.passages, ...source.references].map((x) => x.id),
  );
  ensure(
    input.script.sourceHash === source.hash,
    "Reconcile script with current HTML",
  );
  ensure(scenes.size === blocks.size, "Missing scene");
  for (const [i, s] of board.scenes.entries()) {
    const b = blocks.get(s.block);
    ensure(b && b === [...blocks.values()][i], "Block order: " + s.id);
    anchorIndices(b, s.events);
    ensure(b.id.toLowerCase() !== "ledger", "Reserved ledger ID");
    ensure(
      !["steps", "flow", "compare"].includes(s.layout) ||
        s.lines.length <= (s.layout === "flow" ? 4 : 5),
      "Split dense scene " + s.id,
    );
    ensure(
      b.evidence.every((x) => evidence.has(x)) &&
        b.goals.every((x) => goals.has(x)),
      "Unknown evidence or goal: " + b.id,
    );
    ensure(!s.asset || assets.has(s.asset), "Missing asset " + s.asset);
    if (s.motion) {
      ensure(
        s.layout === "art" &&
          s.kind !== "practice" &&
          !(s.kind === "review" && b.pause >= 3) &&
          (s.motion.previewCue === undefined ||
            s.motion.cues.includes(s.motion.previewCue)) &&
          s.motion.cues.every(
            (n, i, cues) => n < s.events.length && (!i || n > cues[i - 1]),
          ),
        "Use motion on teaching art with ordered event indices: " + s.id,
      );
    }
    ensure(
      (s.layout === "end") === (s.kind === "end") &&
        (s.kind === "end") === (i === scenes.size - 1),
      "End must be last",
    );
    ensure(s.kind !== "practice" || b.pause >= 3, "Allow thinking time");
    ensure(
      s.events.every((e) => e.focus < s.lines.length),
      "Missing focus target: " + s.id,
    );
  }
  for (const g of goals.values()) {
    ensure(
      g.passages.every((x) => source.passages.some((p) => p.id === x)),
      "Missing passage " + g.id,
    );
    for (const field of ["explain", "visual", "practice", "review"])
      for (const key of g[field]) {
        const s = scenes.get(key);
        ensure(
          s &&
            blocks.get(s.block).goals.includes(g.id) &&
            (field === "visual" || s.kind === field),
          "Coverage: " + g.id + " / " + field,
        );
      }
  }
  ensure(
    board.scenes.some((s) => s.kind === "review" && s.chapter === "Review"),
    "Review required",
  );
}
