import fs from "node:fs";
import path from "node:path";
import ff from "@ffmpeg-installer/ffmpeg";
import { ensure } from "../../next-lesson/scripts/io.mjs";
import { exec, inspect, draw, hash, media } from "./media.mjs";

export function auditVideo(file, d) {
  const p = inspect(file);
  const v = p.streams.find((x) => x.codec_type === "video"),
    a = p.streams.find((x) => x.codec_type === "audio");
  ensure(
    v?.width === 1920 &&
      v.height === 1080 &&
      v.codec_name === "h264" &&
      v.field_order === "progressive" &&
      v.pix_fmt === "yuv420p" &&
      v.r_frame_rate === "30/1" &&
      v.avg_frame_rate === "30/1" &&
      +v.nb_frames === d.frames,
    "Invalid video or frame count",
  );
  ensure(
    [v.color_transfer, v.color_primaries, v.color_space].every(
      (x) => x === "bt709",
    ),
    "Expected Rec. 709",
  );
  ensure(
    a?.codec_name === "aac" &&
      a.sample_rate === "48000" &&
      Math.abs(+a.duration - d.duration) < 0.05 &&
      Math.abs(+v.duration - d.duration) < 0.034,
    "Audio/video duration or codec mismatch",
  );
  const log = exec(ff.path, [
    "-nostats",
    "-hide_banner",
    "-xerror",
    "-i",
    file,
    "-vf",
    "blackdetect=d=0.1:pix_th=0.025",
    "-af",
    "silencedetect=noise=-47dB:d=1.8,volumedetect",
    "-f",
    "null",
    "-",
  ]).stderr.toString();
  const black = log.match(/black_start:.+/g) || [];
  const gaps = [...log.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
  const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  const unexpected = gaps.filter(
    (t, i) =>
      !d.silences.some(
        ([x, y]) => x - 0.8 < t && (ends[i] ?? d.duration) < y + 0.8,
      ),
  );
  const peak = Number(log.match(/max_volume: ([-.\d]+) dB/)?.[1]);
  ensure(
    !black.length && !unexpected.length && peak < 0 && peak > -30,
    "Check black frames, silence or clipping " +
      JSON.stringify({ black, unexpected, peak }),
  );
  return {
    codec: v.codec_name,
    frames: +v.nb_frames,
    dimensions: [v.width, v.height],
    fps: v.avg_frame_rate,
    audio: a.codec_name,
    hz: a.sample_rate,
    seconds: +a.duration,
    peak,
    gaps,
    unexpected,
    black,
  };
}
export async function thumbnail(c, a, d, dir) {
  const art = a.meta.thumbnailArt;
  const assets = { ...a.brand.assets };
  let file;
  if (art) {
    const f = c.io.local(c.p(art.path), c.p("assets"));
    ensure(
      /\.(svg|png|jpe?g|webp)$/.test(f) && c.io.digest(f) === art.hash,
      "Check thumbnail resource",
    );
    file = "thumb" + path.extname(f);
    assets[file] = f;
  }
  const data = {
    ...d,
    frames: 1,
    groups: [],
    scenes: [
      {
        id: "cover",
        start: 0,
        kind: "title",
        layout: "thumbnail",
        events: [],
        file,
        lines: a.meta.thumbnail,
      },
    ],
  };
  const temp = c.file("previews/cover");
  const dest = path.join(dir, "thumbnail.png");
  const key = hash([data.scenes, d.profile, a.brand.digests, art]);
  const cached = path.join(temp, key + ".png");
  if (!fs.existsSync(cached)) {
    await draw({ data, assets, cache: temp, frames: [0] });
    media(
      "-i",
      path.join(temp, "0.jpg"),
      "-vf",
      "scale=1280:720",
      "-frames:v",
      "1",
      cached,
    );
  }
  fs.copyFileSync(cached, dest);
  const image = inspect(dest).streams[0];
  ensure(
    image.width * 9 === image.height * 16 &&
      image.codec_name === "png" &&
      fs.statSync(dest).size < 2e6,
    "Invalid thumbnail",
  );
}
export function montage(out, d, previews) {
  const points = ["hook", "explain", "practice", "answer", "review", "end"]
    .map((kind) => d.scenes.find((s) => s.kind === kind))
    .filter(Boolean)
    .map((s) => Math.floor((s.start + s.speechEnd) * 15));
  const select = points.map((i) => "eq(n\\," + i + ")").join("+");
  media(
    "-i",
    out,
    "-vf",
    "select=" + select + ",scale=640:360,tile=2x3",
    "-frames:v",
    "1",
    path.join(previews, "review.jpg"),
  );
  return points;
}
