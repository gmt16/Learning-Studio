import { ensure } from "../../next-lesson/scripts/io.mjs";
import {
  metadata,
  validate,
  script,
  storyboard,
  objectives,
} from "../schemas/v1.mjs";
import { assertCurrent } from "./course.mjs";
import { identity } from "./brand.mjs";
import { hash } from "./media.mjs";
import { inventory, client } from "./voice.mjs";
import { motionPlan } from "./motion-review.mjs";
export function applyQuestionClock(board, script, asset) {
  if (!asset) return;
  const blocks = new Map(script.blocks.map((b) => [b.id, b]));
  for (const s of board.scenes) {
    // Existing custom scenes supply their own timer and graphics.
    if (s.layout === "art") continue;
    if (
      s.kind !== "practice" &&
      !(s.kind === "review" && blocks.get(s.block)?.pause >= 3)
    )
      continue;
    ensure(
      !s.asset && !s.motion,
      "Use the course question clock or custom timed art: " + s.id,
    );
    ensure(
      s.lines.length <= 4,
      "Split clock prompt into four lines or fewer: " + s.id,
    );
    s.asset = asset;
    s.layout = "art";
  }
}
export function authored(c) {
  assertCurrent(c);
  const board = storyboard.parse(c.read("storyboard.json"));
  const narration = script.parse(c.read("script.json"));
  const workspace = c.maybe(c.p("workspace.json"));
  applyQuestionClock(board, narration, workspace?.questionClock);
  const brand = identity(c, new Set(board.scenes.map((s) => s.asset)));
  const input = {
    source: c.source,
    catalog: brand.catalog,
    script: narration,
    storyboard: board,
    objectives: objectives.parse(c.read("objectives.json")),
    meta: metadata.parse(c.read("metadata.json")),
  };
  validate(input);
  for (const s of input.storyboard.scenes) {
    const item = brand.catalog.items.find((item) => item.id === s.asset);
    ensure(
      !item?.path.startsWith("assets/objects/") &&
        (!item?.objects || s.layout === "art"),
      "Use course objects inside an art animation: " + s.id,
    );
    ensure(s.layout !== "art" || item?.file?.endsWith(".js"), "Missing art");
    ensure(s.layout !== "flow" || s.lines.length <= 4, "Split flow diagram");
  }
  return { ...input, brand, fingerprint: hash([input, brand.previewKey]) };
}
export function stage(c, stage, details = {}) {
  Object.assign(c.record, { stage, error: null, resume: null, ...details });
  c.write("state.json", c.record);
  c.log(stage);
}
export async function prepare(c, command, expected, retry = false) {
  const a = authored(c);
  const inv = inventory(c, a.brand.config.voice, a.script.blocks);
  if (command === "estimate" || command === "prepare") {
    let preview;
    if (command === "prepare") {
      const { storyboardPreview } = await import("./storyboard.mjs");
      preview = await storyboardPreview(c, a);
      assertCurrent(c);
    }
    if (c.record.stage !== "delivered" || inv.summary.calls)
      stage(c, "authored", { inputs: a.fingerprint });
    return {
      ...(preview && {
        status: "authored",
        ...preview,
        profileApproved: a.brand.config.approvedPreview === a.brand.previewKey,
      }),
      ...inv.summary,
      motion: motionPlan(a.storyboard.scenes, a.script.blocks),
    };
  }
  if (command === "narrate" && inv.summary.calls) {
    ensure(
      a.brand.config.approvedPreview === a.brand.previewKey,
      "Approve profile sample first",
    );
    ensure(
      c.record.inputs === a.fingerprint,
      "Check authoring changes and estimate",
    );
    await inv.produce(client(a.brand.config.voice), expected, retry);
    stage(c, "narrated", {
      cost:
        inv.summary.spent +
        inv.missing.reduce((sum, r) => sum + inv.ledger.entries[r.key].cost, 0),
    });
    return { issued: inv.summary.calls, credits: c.record.cost };
  }
  ensure(!inv.summary.calls, "Missing narration. Run estimate.");
  return { ...a, resolved: inv.resolved, summary: inv.summary };
}
