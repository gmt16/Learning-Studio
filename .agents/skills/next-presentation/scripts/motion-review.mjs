import fs from "node:fs";
import path from "node:path";
import { ensure } from "../../next-lesson/scripts/io.mjs";
import { draw, encode, media } from "./media.mjs";

const teaching = (s) => ["explain", "answer"].includes(s.kind);
const seconds = (t) => Math.round(t * 100) / 100;
const eligible = (s) =>
  s.layout === "art" &&
  (teaching(s) ||
    s.kind === "hook" ||
    s.kind === "context" ||
    (s.kind === "review" && (s.turn?.start ?? s.end) - s.speechEnd < 3));

export function motionPlan(scenes) {
  const lessons = scenes.filter(teaching);
  const planned = lessons.filter((s) => s.layout === "art" && s.motion);
  const percent = lessons.length
    ? Math.round((100 * planned.length) / lessons.length)
    : null;
  return {
    teaching: lessons.length,
    planned: planned.length,
    percent,
    ...(percent !== null && percent < 60
      ? {
          suggestion:
            "Review opportunities to show a mechanism or state change. Keep purposeful holds.",
        }
      : {}),
    unplannedArt: lessons
      .filter((s) => s.layout === "art" && !s.motion)
      .map((s) => s.id),
  };
}

export function clipWindows(scenes) {
  const priority = (s) =>
    s.motion?.preview || s.motion?.previewCue != null
      ? 0
      : s.motion && teaching(s)
        ? 1
        : teaching(s)
          ? 2
          : 3;
  const ordered = scenes
    .filter(eligible)
    .sort((a, b) => priority(a) - priority(b));
  const clips = [];
  function add(s, index) {
    if (clips.length >= 3) return;
    const first = Math.ceil(s.start * 30);
    const end = Math.floor(s.speechEnd * 30);
    if (end - first < 3) return;
    const length = Math.min(30, Math.floor((end - first) / 3));
    const cue = s.events[index]?.time;
    const target = cue == null ? (s.start + s.speechEnd) / 2 - 1.5 : cue - 0.65;
    const start = Math.max(
      first,
      Math.min(end - length * 3, Math.round(target * 30)),
    );
    if (
      clips.some(
        (c) =>
          c.scene === s.id &&
          (Math.abs(start - c.start) < 15 ||
            (cue * 30 >= c.start && cue * 30 + 45 <= c.start + c.length * 3)),
      )
    )
      return;
    clips.push({ scene: s.id, start, length });
  }
  const primary = (s) =>
    s.motion ? (s.motion.previewCue ?? s.motion.cues[0]) : 0;
  for (const s of ordered) add(s, primary(s));
  // Fill spare slots with later actions that lack time to settle in the first clip.
  for (const s of ordered)
    for (const i of s.motion?.cues ?? []) if (i !== primary(s)) add(s, i);
  return clips;
}

export async function previewMotion(c, data, assets, track, chosen, previews) {
  const clips = clipWindows(data.scenes);
  const frames = clips.map(({ start, length }) =>
    Array.from({ length }, (_, i) => start + 3 * i),
  );
  const tmp = fs.mkdtempSync(path.join(previews, "motion-"));
  const jpg = (i) => path.join(tmp, i + ".jpg");
  try {
    await draw({
      data: { ...data, guides: true },
      assets,
      cache: tmp,
      frames: [...new Set([...chosen, ...frames.flat()])].sort((a, b) => a - b),
    });
    for (const i of chosen)
      fs.copyFileSync(jpg(i), path.join(previews, i + ".jpg"));
    const results = [];
    for (const [i, { scene, start, length }] of clips.entries()) {
      const audio = path.join(tmp, "clip.pcm");
      fs.writeFileSync(
        audio,
        track.subarray(start * 3200, (start + length * 3) * 3200),
      );
      const out = c.file("previews/motion-" + (i + 1) + ".mp4");
      await encode(frames[i].map(jpg), audio, out, { preview: true });
      results.push({
        scene,
        at: seconds(start / 30),
        file: c.io.relative(out),
      });
    }
    return results;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
}

// A coarse screen for stillness. A changed pixel cannot prove teaching value.
// Only measure the diagram band. Exclude captions, header, turns and recall.
export const reportVersion = 1;
const pixels = 192 * 64;
export function motionReport(scenes, samples) {
  const rows = [];
  for (const s of scenes.filter((s) => teaching(s) || eligible(s))) {
    const row = {
      id: s.id,
      at: seconds(s.start),
      layout: s.layout,
      plan: s.motion ?? null,
      holds: [],
    };
    const hold = (start, end) => {
      if (end - start >= 8)
        row.holds.push({ at: seconds(start), seconds: seconds(end - start) });
    };
    if (s.layout !== "art") {
      // Template cues only change text focus. Do not count them as object motion.
      row.basis = "template";
      hold(s.start, s.speechEnd);
    } else {
      row.basis = "sampled";
      row.changedSamples = 0;
      let since = s.start,
        previous;
      for (let i = Math.ceil(2 * s.start); i / 2 < s.speechEnd; i++) {
        const frame = samples.subarray(i * pixels, (i + 1) * pixels);
        ensure(frame.length === pixels, "Missing motion sample for " + s.id);
        if (previous) {
          let changed = 0;
          for (let j = 0; j < pixels; j++)
            if (Math.abs(frame[j] - previous[j]) >= 18) changed++;
          if (changed >= 24) {
            row.changedSamples++;
            hold(since, (i - 1) / 2);
            since = i / 2;
          }
        }
        previous = frame;
      }
      hold(since, s.speechEnd);
      if (s.motion && row.changedSamples === 0)
        row.check = "No visible change detected for planned motion";
    }
    rows.push(row);
  }
  return { version: reportVersion, plan: motionPlan(scenes), rows };
}

export function auditMotion(out, data) {
  const samples = data.scenes.some(eligible)
    ? media(
        "-i",
        out,
        "-an",
        "-vf",
        "fps=2:start_time=0:round=up,crop=1728:576:96:280,scale=192:64,format=gray",
        "-f",
        "rawvideo",
        "-",
      ).stdout
    : Buffer.alloc(0);
  return motionReport(data.scenes, samples);
}
