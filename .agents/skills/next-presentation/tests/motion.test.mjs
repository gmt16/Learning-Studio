import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import { libraryIO as lib } from "../../next-lesson/scripts/io.mjs";
import { createMotion } from "../animations/motion.mjs";
import { library } from "../scripts/library.mjs";
import { open } from "../scripts/course.mjs";
import { identity } from "../scripts/brand.mjs";
import {
  clipWindows,
  motionPlan,
  motionReport,
} from "../scripts/motion-review.mjs";
import { checklist, config } from "./fixture.mjs";

const demo = {
  kind: "explain",
  id: "demo",
  layout: "art",
  start: 5,
  speechEnd: 25,
  end: 25,
  events: [{ time: 8 }, { time: 22 }],
  motion: { change: "Move VM", cues: [1] },
};

test("seekable motion follows absolute narration cues in scene-local seconds", () => {
  const m = createMotion();
  const start = m.cue(demo, 1);
  assert.equal(start, 17);
  assert.throws(() => m.cue(demo, 2), /Missing motion cue/);
  assert.deepEqual(
    [25, 18, 12, 18].map((t) => m.progress(t, start, 2)),
    [1, 0.5, 0, 0.5],
  );
  assert.equal(m.grow(96, 128, 0.5), 112);
  assert.deepEqual(m.move([0, 3], [2, 1], 0.5), [1, 2]);
  const points = [
    [1, 0],
    [1, 0],
    [1, 4],
    [7, 4],
  ];
  assert.deepEqual(m.travel(points, 0.5), [2, 4]);
  assert.deepEqual(m.transfer(points, 0.5, 1), [
    { position: [2, 4], opacity: 1 },
  ]);
  assert.ok(m.transfer(points, 1).every((p) => p.opacity === 0));
  assert.deepEqual(
    [1, 3, 5].map((t) => m.outage(t, 2, 4)),
    ["online", "offline", "restored"],
  );
  assert.deepEqual(m.reveal(1, 0, 3, 1, 1), [1, 0, 0]);
  assert.equal(m.connection(0.6)["stroke-dashoffset"], 0.4);
  assert.equal(
    m.camera([10, 20], 2, 0.5),
    "translate(10 20) scale(1.5) translate(-10 -20)",
  );
});

test("the plan distinguishes clocks, unplanned art, templates and explanations", () => {
  const scenes = [
    demo,
    { ...demo, kind: "practice" },
    { ...demo, kind: "review", end: 29 },
    { ...demo, id: "old", motion: undefined },
    { ...demo, kind: "answer", layout: "flow", motion: undefined },
  ];
  const plan = motionPlan(scenes);
  assert.equal(plan.teaching, 3);
  assert.equal(plan.planned, 1);
  assert.equal(plan.percent, 33);
  assert.deepEqual(plan.unplannedArt, ["old"]);
  assert.equal(clipWindows(scenes).length, 2);
  const special = {
    ...demo,
    id: "pick",
    kind: "hook",
    motion: { ...demo.motion, preview: true },
  };
  const clips = clipWindows([...scenes, demo, special]);
  assert.equal(clips.length, 3);
  assert.equal(clips[0].scene, "pick");
  assert.equal(clips[0].start, Math.round((22 - 0.65) * 30));
  assert.ok(clips.every((c) => c.start + c.length * 3 <= 25 * 30));
});

test("a moving read-only recap still flags the missing write before and after render", () => {
  const block = {
    id: "recap",
    display: "Then write and read back a file.",
    pause: 0.5,
  };
  const recap = {
    ...demo,
    id: "recap",
    block: block.id,
    kind: "review",
    events: [
      { anchor: "write", time: 8 },
      { anchor: "read back", time: 8.48 },
    ],
  };
  const expected = [{ scene: "recap", missing: ["write"] }];
  assert.deepEqual(motionPlan([recap], [block]).writeRead, expected);
  const samples = Buffer.alloc(50 * 192 * 64);
  samples.fill(255, 18 * 192 * 64);
  const report = motionReport([recap], samples, [block]);
  assert.ok(report.rows[0].changedSamples > 0);
  assert.deepEqual(report.plan.writeRead, expected);
  assert.ok(report.rows[0].check);
  assert.deepEqual(motionPlan([recap], [{ ...block, pause: 5 }]).writeRead, []);
  assert.deepEqual(
    motionPlan([recap], [{ ...block, display: "Only read back a file." }])
      .writeRead,
    [],
  );
  recap.motion = { ...demo.motion, cues: [0, 1], previewCue: 0 };
  assert.deepEqual(motionPlan([recap], [block]).writeRead[0].missing, []);
  const earlier = [1, 2, 3].map((id) => ({
    ...demo,
    id,
    motion: { ...demo.motion, preview: true },
  }));
  const clips = clipWindows([...earlier, recap]);
  assert.equal(clips.length, 3);
  const clip = clips.find((c) => c.scene === recap.id);
  assert.ok(clip.start / 30 < 8 && (clip.start + clip.length * 3) / 30 > 10.51);
});

test("a declared animation can still be flagged, and pauses do not count", () => {
  const pixels = 192 * 64;
  const samples = Buffer.alloc(50 * pixels);
  const scenes = [
    demo,
    { ...demo, id: "text", layout: "steps", motion: undefined },
    { ...demo, kind: "review", end: 33 },
    { ...demo, kind: "practice" },
  ];
  const initial = motionReport(scenes, samples);
  assert.equal(initial.rows.length, 2);
  assert.ok(initial.rows[0].check);
  assert.deepEqual(initial.rows[0].holds, [{ at: 5, seconds: 20 }]);
  assert.equal(initial.rows[1].basis, "template");
  for (let i = 20; i < 50; i++)
    samples.fill(255 * (i % 2), i * pixels, (i + 1) * pixels);
  assert.deepEqual(motionReport(scenes, samples).rows[0].holds, []);
  samples.fill(0, 30 * pixels);
  assert.deepEqual(motionReport(scenes, samples).rows[0].holds, [
    { at: 15, seconds: 10 },
  ]);
});

test("spare clips capture later movements and continuous art centers on speech", () => {
  const pair = {
    ...demo,
    events: [{ time: 8 }, { time: 9.7 }],
    motion: { ...demo.motion, cues: [0, 1] },
  };
  const clips = clipWindows([pair]);
  assert.equal(clips.length, 2);
  assert.ok((clips[1].start + clips[1].length * 3) / 30 > 11.5);
  const centered = clipWindows([
    { ...demo, motion: { ...demo.motion, cues: [] } },
  ]);
  assert.equal(centered[0].start / 30, 13.5);
});

test("course dependencies are scoped, verified and invalidate only their consumers", (t) => {
  const folder = fs.mkdtempSync(path.join(lib.root, "video-motion-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  lib.writeText(path.join(folder, "checklist.md"), checklist);
  const c = open(folder);
  assert.deepEqual(library(c).items, []);
  lib.writeJSON(c.p("brand/identity.json"), config);
  const items = ["host", "move", "independent"].map((id) => {
    const object = id === "host";
    const file =
      "assets/" + (object ? "objects" : "animations") + "/" + id + ".js";
    lib.writeText(
      c.p(file),
      object ? "function makeObject(){return 1}" : "window.makeArt=()=>()=>{};",
    );
    return {
      id,
      version: 1,
      origin: "test",
      meaning: id,
      license: "local",
      variants: [id],
      path: file,
      hash: lib.digest(c.p(file)),
      ...(object ? {} : { objects: id === "move" ? ["host"] : [] }),
    };
  });
  const save = () =>
    lib.writeJSON(c.p("assets/catalog.json"), { version: 1, items });
  save();
  const brand = () => identity(c, new Set(["move", "independent"]));
  const before = brand();
  assert.equal(library(c).items.length, 3);
  lib.writeText(c.p(items[0].path), "function makeObject(){return 2}");
  assert.throws(brand, /Resource changed/);
  assert.equal(identity(c, new Set(["independent"])).catalog.items.length, 1);
  items[0].hash = lib.digest(c.p(items[0].path));
  save();
  const after = brand();
  assert.notEqual(after.digests["move.js"], before.digests["move.js"]);
  assert.equal(
    after.digests["independent.js"],
    before.digests["independent.js"],
  );
  assert.equal(after.previewKey, before.previewKey);
  items[1].objects = ["absent"];
  save();
  assert.throws(brand, /Missing course object/);
});
