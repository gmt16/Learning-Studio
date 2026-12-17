import assert from "node:assert/strict";
import test from "node:test";
import { applyQuestionClock } from "../scripts/author.mjs";
import { keys } from "../scripts/timeline.mjs";

const scene = (kind, extra = {}) => ({
  id: kind,
  block: kind,
  kind,
  layout: "steps",
  title: "Choose an action",
  lines: ["First", "Second"],
  events: [],
  ...extra,
});

test("the course clock follows questions and timed recall only", () => {
  const board = {
    scenes: [
      scene("practice", {
        layout: "compare",
        prompt: "What would you choose?",
      }),
      scene("answer"),
      scene("review"),
      scene("review", { block: "summary" }),
      scene("end", { layout: "end" }),
      scene("practice", { layout: "art", asset: "original-clock" }),
    ],
  };
  const script = {
    blocks: [
      { id: "practice", pause: 5 },
      { id: "review", pause: 3 },
      { id: "summary", pause: 2 },
      { id: "answer", pause: 4 },
    ],
  };
  const original = structuredClone(board);
  applyQuestionClock(board, script, undefined);
  assert.deepEqual(board, original);
  applyQuestionClock(board, script, "timer");
  assert.deepEqual(
    board.scenes.map((s) => s.asset),
    ["timer", undefined, "timer", undefined, undefined, "original-clock"],
  );
  assert.equal(board.scenes[0].layout, "art");
  assert.equal(board.scenes[0].prompt, "What would you choose?");
  assert.deepEqual(board.scenes.at(-1), original.scenes.at(-1));
});

test("a clock advances every frame through speech and the pause before a page turn", () => {
  const board = {
    scenes: [
      scene("practice", {
        start: 0,
        speechEnd: 2,
        end: 8,
        turn: { start: 7, titleStart: 7.4 },
      }),
    ],
  };
  applyQuestionClock(
    board,
    { blocks: [{ id: "practice", pause: 5 }] },
    "timer",
  );
  const frames = keys({ ...board, groups: [], frames: 240 });
  assert.deepEqual(
    frames.slice(0, 210),
    Array.from({ length: 210 }, (_, i) => i),
  );
  assert.ok(frames.length < 240);
});

test("the clock keeps space for the question and does not silently discard an illustration", () => {
  for (const extra of [
    { lines: Array(5).fill("Fact") },
    { asset: "diagram" },
  ]) {
    assert.throws(
      () =>
        applyQuestionClock(
          { scenes: [scene("practice", extra)] },
          { blocks: [] },
          "timer",
        ),
      /clock/,
    );
  }
});
