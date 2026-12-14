import fs from "node:fs";
import path from "node:path";
import { draw, encode, inspect, media, meter, pcm, root } from "./media.mjs";
import { group } from "./timeline.mjs";
import { ensure, libraryIO, createIO } from "../../next-lesson/scripts/io.mjs";
process.chdir(root);
const [course, art, audio, alignment, font, mono] = process.argv.slice(2);
const io = createIO(libraryIO.local(course));
const dest = io.local(".work/next-presentation/prototypes/export");
fs.mkdirSync(dest, { recursive: true });
const stop = meter(dest);
const track = pcm(io.local(audio));
const duration = track.length / 96000,
  frames = Math.ceil(duration * 30);
const { words } = io.readJSON(alignment);
ensure(
  words.length > 0 && Math.abs(words.at(-1).end - duration) < 0.12,
  "Check fixture timings",
);
const data = {
  frames,
  groups: group(words),
  fonts: ["a.ttf", "b.ttf"],
  scenes: [{ layout: "art", file: "art.js", start: 0 }],
};
const indices = Array.from({ length: frames }, (_, i) => i);
await draw({
  data,
  assets: {
    "art.js": io.local(art),
    "a.ttf": io.local(font),
    "b.ttf": io.local(mono),
  },
  cache: dest,
  frames: indices,
});
const sound = path.join(dest, "voice.pcm"),
  out = path.join(dest, "sample.mp4");
fs.writeFileSync(sound, track);
await encode(
  indices.map((i) => path.join(dest, i + ".jpg")),
  sound,
  out,
);
const info = inspect(out);
media(
  "-i",
  out,
  "-vf",
  "select=eq(n\\," + (frames - 1) + ")",
  "-frames:v",
  "1",
  path.join(dest, "last.png"),
);
const report = {
  ...stop(out),
  duration,
  words: words.length,
  frames,
  video: info.streams[0].nb_frames,
  codec: info.streams[0].codec_name,
};
io.writeJSON(path.join(dest, "report.json"), report);
console.log(report);
