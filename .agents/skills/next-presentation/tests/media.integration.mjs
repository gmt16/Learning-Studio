import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { libraryIO as lib, sha256 } from "../../next-lesson/scripts/io.mjs";
import { start, valid } from "../scripts/course.mjs";
import { cleanup } from "../scripts/cleanup.mjs";
import { identity } from "../scripts/brand.mjs";
import { library } from "../scripts/library.mjs";
import { authored } from "../scripts/author.mjs";
import { inventory } from "../scripts/voice.mjs";
import { produce } from "../scripts/production.mjs";
import { compose } from "../scripts/timeline.mjs";
import { draw, media, root, inspect } from "../scripts/media.mjs";
import { checklist, html, config } from "./fixture.mjs";

process.chdir(root);
delete process.env.ELEVENLABS_API_KEY;
test("comparison headings share a row and each wrapped line is centered", async (t) => {
  const cache = fs.mkdtempSync(path.join(lib.root, "comparison-"));
  t.after(() => fs.rmSync(cache, { recursive: true, force: true }));
  const scene = {
    id: "compare",
    kind: "explain",
    layout: "compare",
    title: "Storage",
    start: 0,
    speechEnd: 2,
    end: 2,
    events: [{ time: 1, focus: 2 }],
    lines: [
      "Plan · One site",
      "Plan · Four verified storage pools",
      "Plan · Local disk",
      "Plan · Tasks and maintenance mode",
    ],
  };
  const data = {
    frames: 60,
    scenes: [scene],
    course: "Test",
    id: "01",
    fonts: [],
    groups: [],
  };
  await draw({ data, cache, frames: [30] });
  // Measure visible ink in a real frame at the focus transition. Ignore the grid
  // and dividers. Number, underline, heading and value each occupy separate bands.
  const pixels = media(
    "-i",
    path.join(cache, "30.jpg"),
    "-vf",
    "format=gray",
    "-f",
    "rawvideo",
    "-",
  ).stdout;
  const columns = [330, 750, 1170, 1590].map((center) => {
    const bands = [];
    for (let y = 300; y < 810; y++) {
      for (let x = center - 204; x < center + 204; x++) {
        if (pixels[y * 1920 + x] < 135) continue;
        if (!bands.length || y > bands.at(-1).bottom + 2)
          bands.push({ top: y, left: x, right: x });
        const band = bands.at(-1);
        band.bottom = y;
        band.left = Math.min(band.left, x);
        band.right = Math.max(band.right, x);
      }
    }
    for (const band of bands)
      assert.ok(
        Math.abs((band.left + band.right) / 2 - center) < 9,
        JSON.stringify(band),
      );
    return bands;
  });
  assert.deepEqual(
    columns.map((bands) => bands.length),
    [4, 5, 4, 5],
  );
  for (const bands of columns)
    assert.ok(Math.abs(bands[2].top - columns[0][2].top) <= 1);
});

test("offline synthetic cut, simulated end screen, promotion and URL-only revision", async (t) => {
  const folder = fs.mkdtempSync(path.join(lib.root, "synthetic-video-"));
  const chat = randomUUID();
  t.after(() => {
    fs.rmSync(folder, { recursive: true, force: true });
    fs.rmSync(
      lib.local(".work/next-presentation-bindings/" + sha256(chat) + ".json"),
      { force: true },
    );
  });
  lib.writeText(path.join(folder, "checklist.md"), checklist);
  lib.writeText(path.join(folder, "First/intro - First steps.html"), html);
  lib.writeText(path.join(folder, "Second/finish - Last steps.html"), html);
  const c = start(folder, { chat });
  lib.writeJSON(c.p("brand/identity.json"), config);
  library(c);
  const items = ["host", "compute"].map((id) => {
    const group = id === "host" ? "objects" : "animations";
    const file = "assets/" + group + "/" + id + ".js";
    fs.copyFileSync(
      path.join(root, "animations/examples", id + ".js"),
      c.p(file),
    );
    return {
      id,
      version: 1,
      meaning: id,
      variants: [id],
      path: file,
      origin: "Example",
      license: "Original",
      hash: lib.digest(c.p(file)),
      ...(id === "compute" ? { objects: ["host"], visual: "studio-v1" } : {}),
    };
  });
  lib.writeJSON(c.p("assets/catalog.json"), { version: 1, items });
  lib.writeJSON(c.p("brand/identity.json"), {
    ...config,
    approvedPreview: identity(c).previewKey,
  });
  const kinds = [
    "hook",
    "title",
    "objectives",
    "context",
    "explain",
    "practice",
    "answer",
    "review",
    "end",
  ];
  const blocks = kinds.map((id) => ({
    id,
    intent: "Count",
    display: "Count",
    spoken: "Count",
    pronunciation: {},
    goals: ["count"],
    pause: id === "practice" ? 3 : 0,
    evidence: ["document"],
  }));
  const scenes = kinds.map((id, i) => ({
    id,
    block: id,
    kind: id,
    title: "Count circles",
    lines: ["One", "Two"],
    simulation: id === "practice",
    layout: id === "end" ? "end" : "steps",
    events: [],
    chapter: { hook: "Start", practice: "Practice", review: "Review" }[id],
  }));
  Object.assign(
    scenes.find((s) => s.id === "explain"),
    {
      layout: "art",
      simulation: true,
      asset: "compute",
      events: [{ anchor: "Count", focus: 0 }],
      motion: {
        change: "VM moves",
        fixed: "Datastore",
        cues: [0],
        previewCue: 0,
      },
    },
  );
  c.write("objectives.json", {
    version: 1,
    items: [
      {
        id: "count",
        goal: "Count circles",
        passages: ["document"],
        explain: ["explain"],
        visual: ["explain"],
        practice: ["practice"],
        review: ["review"],
      },
    ],
  });
  c.write("script.json", { version: 1, sourceHash: c.source.hash, blocks });
  c.write("storyboard.json", {
    version: 1,
    scenes,
    safe: {
      left: [130, 305, 742, 418],
      right: [1048, 305, 742, 418],
      caption: [96, 880, 1728, 115],
    },
  });
  c.write("metadata.json", {
    version: 1,
    titles: ["Count circles", "Count"],
    description: "Test",
    keywords: ["circles"],
    playlist: "Shape",
    comment: "How many?",
    thumbnail: ["Count"],
  });
  const board = c.read("storyboard.json");
  const plan = board.scenes.find((s) => s.id === "explain").motion;
  plan.previewCue = 1;
  c.write("storyboard.json", board);
  assert.throws(() => authored(c), /ordered event indices/);
  plan.previewCue = 0;
  c.write("storyboard.json", board);
  const run = (...args) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [path.join(root, "scripts/workflow.mjs"), ...args, "--chat", chat],
        { encoding: "utf8", windowsHide: true },
      ),
    );
  const prepared = run("estimate", folder, "intro", "--prepare");
  assert.equal(prepared.status, "authored");
  assert.equal(prepared.scenes, kinds.length);
  assert.ok(prepared.frames > prepared.scenes);
  assert.equal(prepared.calls, 1);
  assert.equal(prepared.estimate, 5);
  assert.equal(prepared.profileApproved, true);
  const page = c.io.readText(prepared.storyboard);
  assert.match(page, /data:image\/jpeg;base64,/);
  assert.match(page, /href="#c7"/);
  assert.match(page, /Think for 3 seconds/);
  assert.equal(inspect(c.io.local(prepared.thumbnail)).streams[0].width, 1280);
  for (const file of [
    "audio",
    "timeline.json",
    "captions",
    "scenes",
    "candidates",
  ])
    assert.equal(fs.existsSync(c.file(file)), false);
  const progress = run(folder, "--status");
  assert.equal(progress.estimate, 5);
  assert.equal(progress.nextPrepare, "finish");
  assert.equal(progress.nextFinish, "intro");
  assert.equal(run("start", folder, "--finish").id, "intro");
  assert.equal(
    run("estimate", folder, "intro", "--finish").plan,
    prepared.plan,
  );
  assert.equal(run("start", folder, "--prepare").id, "finish");
  Object.assign(c.record, c.read("state.json"));
  let a = authored(c);
  assert.equal(a.brand.catalog.items.length, 2);
  // All nine blocks share one request. Finish should reuse it without a key.
  const cache = inventory(c, config.voice, blocks);
  cache.import(cache.missing[0], {
    audio_base64: media(
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=400:r=48000:d=4",
      "-f",
      "mp3",
      "-",
    ).stdout.toString("base64"),
    alignment: {
      characters: [..."Count"],
      character_start_times_seconds: [0.05, 0.8, 1.6, 2.4, 3.2],
      character_end_times_seconds: [0.8, 1.6, 2.4, 3.2, 3.95],
    },
  });
  const cached = run(folder, "intro", "--status");
  assert.equal(cached.estimatedLessons, 1);
  assert.equal(cached.estimate, 0);
  assert.equal(cached.lessons[0].reused, 1);
  assert.equal(run("estimate", folder, "intro", "--finish").calls, 0);
  assert.ok(run("compose", folder, "intro", "--finish").duration > 36);
  assert.equal(c.read("state.json").stage, "composed");
  assert.equal(run("start", folder, "--finish").id, "intro");
  a.resolved = {};
  a.summary = { spent: 0 };
  for (const id of kinds) {
    const duration =
      id === "review" ? 10 : ["practice", "answer"].includes(id) ? 5 : 2;
    const track = media(
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=400:r=48000:d=" + duration,
      "-f",
      "s16le",
      "-",
    ).stdout;
    a.resolved[id] = {
      track,
      duration,
      words: [{ word: "Count", start: 0.05, end: duration - 0.1 }],
    };
  }
  const { data } = compose(a);
  assert.equal(data.duration - data.endStart, 15);
  assert.equal(data.scenes.at(-1).start, data.endStart);
  assert.ok(data.duration > 25);
  const sample = await produce(c, a, "preview");
  assert.equal(sample.clips.length, 1);
  const clip = c.io.local(sample.clips[0].file);
  const streams = inspect(clip).streams;
  assert.equal(streams[0].width, 960);
  assert.equal(streams[0].nb_frames, "20");
  assert.equal(streams[1].codec_type, "audio");
  await produce(c, a, "render");
  const first = await produce(c, a, "deliver");
  assert.equal(first.status, "review_sample");
  assert.equal(first.motion.planned, 1);
  const report = c.read("motion-review.json");
  assert.equal(report.rows[0].basis, "sampled");
  assert.ok(report.rows[0].changedSamples > 0);
  assert.equal(report.renderKey, first.renderKey);
  assert.equal(report.rows[0].plan.fixed, "Datastore");
  const review = c.file("content-review.md");
  c.io.writeText(review, first.renderKey);
  assert.equal((await produce(c, a, "deliver")).status, "review_sample");
  c.io.writeText(review, "Synthetic test " + first.reviewKey);
  await produce(c, a, "deliver");
  const before = c.record.delivery;
  assert.match(
    c.io.readText(path.join(before.path, "references.md")),
    /host \(host, v1\)/,
  );
  c.write("metadata.json", { ...a.meta, thumbnail: ["Count again"] });
  a = { ...a, ...authored(c) };
  const cover = await produce(c, a, "deliver");
  assert.equal(cover.status, "review_sample");
  assert.equal(cover.renderKey, first.renderKey);
  assert.notEqual(cover.thumbnailHash, first.thumbnailHash);
  assert.notEqual(cover.reviewKey, first.reviewKey);
  assert.ok(valid(c, before));
  c.io.writeText(review, "Synthetic test " + cover.reviewKey);
  await produce(c, a, "deliver");
  const old = c.record.delivery.hashes;
  assert.equal(old["thumbnail.png"], cover.thumbnailHash);
  assert.doesNotMatch(
    c.io
      .readText(path.join(c.record.delivery.path, "youtube.md"))
      .split("## Creator notes")[0],
    /LESSON_URL/,
  );
  assert.equal(c.record.human, "pending");
  assert.ok(valid(c, c.record.delivery));
  c.io.writeJSON(c.p("urls.json"), { finish: "https://youtu.be/example" });
  await produce(c, a, "deliver");
  assert.deepEqual(
    Object.keys(old).filter((k) => old[k] !== c.record.delivery.hashes[k]),
    ["youtube.md"],
  );
  const delivered = await produce(c, a, "deliver");
  assert.equal(delivered.reused, true);
  const preview = cleanup(folder, { chat, dryRun: true });
  assert.ok(preview.files > 1);
  assert.equal(cleanup(folder, { chat, dryRun: false }).files, preview.files);
  assert.ok(valid(c, c.record.delivery));
  const approved = await produce(c, a, "approve", delivered.digest);
  assert.equal(approved.human, "approved");
  assert.equal(approved.reused, true);
});
