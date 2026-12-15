import test from "node:test";
import assert from "node:assert/strict";
import { compose, keys } from "../scripts/timeline.mjs";

const hz = 48000;
function lesson(mode) {
  const blocks = ["intro", "detail", "question", "review", "end"].map(
    (id, i) => ({
      id,
      display: id,
      pause: i === 2 ? 4 : 0.38,
    }),
  );
  const scenes = blocks.map(({ id }, i) => ({
    id,
    block: id,
    kind: ["hook", "explain", "practice", "review", "end"][i],
    chapter: ["Start", undefined, "Question", "Review"][i],
    events: [{ anchor: id, focus: 0 }],
  }));
  const resolved = {};
  for (const { id } of blocks) {
    resolved[id] = {
      track: Buffer.alloc(10 * hz * 2),
      duration: 10,
      words: [{ word: id, start: 0.1, end: 9.98 }],
    };
  }
  return {
    source: { course: { title: "Demo" } },
    brand: { config: { chapterTurns: mode }, catalog: { items: [] } },
    storyboard: { scenes },
    script: { blocks },
    resolved,
  };
}
// Simulate the short two-tone burst between words in an otherwise quiet gap.
function burst(buffer, at, low = 660, high = 1320, ms = 80) {
  for (let i = 0; i < ms * 48; i++) {
    const phase = (2 * Math.PI * i) / hz;
    buffer.writeInt16LE(
      Math.round(2800 * Math.sin(low * phase) + 4300 * Math.sin(high * phase)),
      2 * (at + i),
    );
  }
}
test("suppress only the isolated dual tone and preserve the cached speech and all sample positions", () => {
  const a = lesson();
  const original = a.resolved.intro.track;
  burst(original, hz + 137);
  burst(original, 2 * hz, 0, 1320);
  burst(original, 3 * hz, 660, 1320, 150);
  burst(original, 4 * hz, 190, 380);
  burst(original, 5 * hz);
  burst(original, 5 * hz + 48 * 80, 240, 480);
  const before = Buffer.from(original);
  const { track, data } = compose(a);
  assert.ok(track.subarray(2 * hz, 2 * (hz + 4200)).every((x) => !x));
  assert.deepEqual(original, before);
  assert.deepEqual(
    track.subarray(3 * hz, original.length),
    original.subarray(3 * hz),
  );
  assert.equal(data.audioRepairs.length, 1);
  assert.equal(data.audioRepairs[0].block, "intro");
  a.storyboard.scenes[0].cleanBeeps = false;
  assert.deepEqual(compose(a).track.subarray(0, original.length), before);
});
test("turns play only between chapters, after captions and thinking time, on the speech clock", () => {
  const a = lesson();
  const { data, track, srt } = compose(a);
  const [intro, detail, question, review, end] = data.scenes;
  assert.equal(intro.turn, undefined);
  assert.equal(detail.turn.title, "Question");
  assert.equal(detail.turn.number, 2);
  assert.equal(question.turn.title, "Review");
  assert.equal(review.turn, undefined);
  assert.equal(end.turn, undefined);
  assert.ok(Math.abs(question.turn.start - question.speechEnd - 4) < 1e-6);
  assert.ok(Math.abs(question.end - question.turn.titleStart - 1.2) < 1e-6);
  assert.equal(data.chapters[2].time, Math.floor(question.turn.start));
  assert.equal(data.groups[3][0].start, review.start + 0.1);
  assert.equal(review.events[0].time, review.start + 0.1);
  assert.equal(data.duration - data.endStart, 15);
  const frames = keys(data).filter(
    (i) => i / 30 >= detail.turn.start && i / 30 < detail.end,
  );
  assert.equal(frames.length, 13); // 12 moving frames and one still
  const sound = track.subarray(
    Math.round(detail.turn.start * hz) * 2,
    Math.round(detail.end * hz) * 2,
  );
  assert.ok(sound.some((x) => x));
  assert.ok(sound.subarray(12 * 1600 * 2).every((x) => !x));
  assert.deepEqual(track, compose(a).track);
  const silent = compose(lesson("silent"));
  assert.equal(silent.srt, srt);
  assert.ok(silent.track.every((x) => !x));
  const off = compose(lesson("off"));
  assert.ok(!off.data.scenes.some((s) => s.turn));
  assert.equal(data.frames - off.data.frames, 96);
});
test("reading time scales with the heading while the page sweep stays fixed", () => {
  for (const [title, frames] of [
    ["Review", 36],
    ["Read the workload request", 52],
    ["Kubernetes troubleshooting", 51],
    ["From a missing Pod to a worker", 78],
    ["A very long title with many more words than usual", 78],
  ]) {
    const a = lesson();
    a.storyboard.scenes[2].chapter = title;
    const { data, track } = compose(a);
    const [, detail, next] = data.scenes;
    const { start, titleStart } = detail.turn;
    assert.equal(Math.round((titleStart - start) * hz), 12 * 1600);
    assert.equal(Math.round((next.start - titleStart) * hz), frames * 1600);
    const hold = track.subarray(
      Math.round(titleStart * hz) * 2,
      Math.round(next.start * hz) * 2,
    );
    assert.ok(hold.every((x) => !x));
    assert.deepEqual(
      keys(data).filter((i) => i / 30 >= titleStart && i / 30 < next.start),
      [Math.ceil(titleStart * 30)],
    );
    assert.equal(data.groups[2][0].start, next.start + 0.1);
    assert.equal(next.events[0].time, next.start + 0.1);
  }
});
