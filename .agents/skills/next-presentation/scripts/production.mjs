import fs from "node:fs";
import path from "node:path";
import { ensure, sha256 } from "../../next-lesson/scripts/io.mjs";
import { compose, keys } from "./timeline.mjs";
import { draw, root, hash, meter, pcm, encode } from "./media.mjs";
import { stage } from "./author.mjs";
import { motionPlan, previewMotion } from "./motion-review.mjs";

function mix(track, brand) {
  const tune = brand.music && pcm(brand.music);
  const out = Buffer.alloc(track.length);
  let peak = 1;
  for (let i = 0; i < track.length; i += 2)
    peak = Math.max(peak, Math.abs(track.readInt16LE(i)));
  const gain = Math.min(1.25, 26400 / peak);
  for (let i = 0; i < track.length; i += 2) {
    const j =
      tune && i >= track.length - tune.length
        ? i - track.length + tune.length
        : i;
    const music = tune && j < tune.length ? tune.readInt16LE(j) * 0.079 : 0;
    const v = Math.round(track.readInt16LE(i) * gain + music);
    ensure(Math.abs(v) < 32767, "Mix clips");
    out.writeInt16LE(v, i);
  }
  return out;
}
export async function produce(c, a, cmd, plan) {
  ensure(
    ["compose", "preview", "render", "deliver", "approve"].includes(cmd),
    "Unknown command",
  );
  const { data, track, srt, transcript } = compose(a);
  const { assets, digests } = a.brand;
  const code = ["main.tsx", "Scene.tsx"].map((f) =>
    sha256(fs.readFileSync(path.join(root, "components", f))),
  );
  const renderKey = hash([code, data, digests, sha256(track)]);
  const cache = c.file("scenes/" + renderKey.slice(0, 16));
  fs.mkdirSync(cache, { recursive: true });
  const previews = c.file("previews");
  fs.mkdirSync(previews, { recursive: true });
  const out = path.join(cache, "master.mp4");
  const frames = keys(data);
  const info = {
    duration: data.duration,
    frames: data.frames,
    unique: frames.length,
    chapters: data.chapters,
    audioRepairs: data.audioRepairs,
    renderKey,
    motion: motionPlan(data.scenes, a.script.blocks),
  };
  c.write("timeline.json", data);
  c.io.writeText(c.file("captions/captions.en-US.srt"), srt);
  c.io.writeText(c.file("captions/transcript.en-US.txt"), transcript);
  if (cmd === "compose") {
    stage(c, "composed");
    return info;
  }
  const frame = (i) => path.join(cache, i + ".jpg");
  const manifest = path.join(cache, "render.json");
  const previous = c.maybe(manifest);
  const reuse =
    previous?.renderKey === renderKey &&
    fs.existsSync(out) &&
    previous.sha === c.io.digest(out);
  if (cmd === "preview") {
    const chosen = data.scenes.flatMap((s) => [
      Math.floor((s.start + s.speechEnd) * 15),
      ...(s.layout === "art" &&
      (s.kind === "practice" || s.kind === "review") &&
      (s.turn?.start ?? s.end) - s.speechEnd >= 3
        ? [Math.floor((s.speechEnd + (s.turn?.start ?? s.end)) * 15)]
        : []),
      ...(s.turn ? [Math.floor((s.turn.start + s.end) * 15)] : []),
    ]);
    const clips = await previewMotion(c, data, assets, track, chosen, previews);
    return { ...info, preview: chosen, clips };
  }
  ensure(
    a.brand.config.approvedPreview === a.brand.previewKey,
    "Approve the profile sample",
  );
  if (!reuse) {
    ensure(cmd === "render", "Render current inputs first");
    const stop = meter(c.io.root);
    try {
      const missing = reuseFrames(c, data, code, digests, frames, frame);
      if (missing.length) await draw({ data, assets, cache, frames: missing });
      const sequence = [];
      let n = 0;
      for (let i = 0; i < data.frames; i++) {
        if (i === frames[n + 1]) n++;
        sequence.push(frame(frames[n]));
      }
      const sound = path.join(cache, "mix.pcm");
      fs.writeFileSync(sound, mix(track, a.brand));
      await encode(sequence, sound, out);
      c.io.writeJSON(manifest, {
        ...info,
        sha: c.io.digest(out),
        performance: stop(out),
      });
    } finally {
      stop();
    }
  }
  if (cmd === "render") {
    if (!reuse || !fs.existsSync(c.file("scenes/frame-index.json")))
      indexFrames(c, data, code, digests, frames, frame);
    stage(c, "composed", { renderKey });
    return { ...info, reuse, performance: c.io.readJSON(manifest).performance };
  }
  const { deliver } = await import("./delivery.mjs");
  return deliver(c, a, {
    data,
    out,
    renderKey,
    previews,
    srt,
    transcript,
    cmd,
    plan,
  });
}
// An exact scene interval and its visible resources determine reusable frames.
// Keep the previous index intact until a complete render has passed encoding.
function sceneKeys(data, code, digests) {
  const { scenes, groups, profile, course, id, previous, next, fonts } = data;
  return scenes.map((s) =>
    hash([
      code,
      profile,
      course,
      id,
      previous,
      next,
      s,
      fonts.map((f) => digests[f]),
      digests[profile.logo],
      digests[s.file],
      groups.filter(
        (g) => g[0].start < s.end && g.at(-1).end + 0.12 >= s.start,
      ),
    ]),
  );
}
function indexFrames(c, data, code, digests, frames, frame) {
  const keys = sceneKeys(data, code, digests);
  const index = frames.map((i) => ({
    i,
    scene: keys[data.scenes.findLastIndex((s) => s.start <= i / 30)],
    file: c.io.relative(frame(i)),
    sha: c.io.digest(frame(i)),
  }));
  c.write("scenes/frame-index.json", index);
}
function reuseFrames(c, data, code, digests, frames, frame) {
  const keys = sceneKeys(data, code, digests);
  const index = new Map(
    (c.maybe(c.file("scenes/frame-index.json")) || []).map((row) => [
      row.i,
      row,
    ]),
  );
  return frames.filter((i) => {
    const row = index.get(i);
    if (
      row?.scene === keys[data.scenes.findLastIndex((s) => s.start <= i / 30)]
    ) {
      const prior = c.io.local(row.file, c.file("scenes"));
      if (fs.existsSync(prior) && c.io.digest(prior) === row.sha) {
        if (prior !== frame(i)) fs.copyFileSync(prior, frame(i));
        return false;
      }
    }
    return true;
  });
}
