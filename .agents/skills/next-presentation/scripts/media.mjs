import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync, spawn } from "node:child_process";
import { pipeline } from "node:stream/promises";
import ff from "@ffmpeg-installer/ffmpeg";
import probe from "@ffprobe-installer/ffprobe";
import { ensure, sha256 } from "../../next-lesson/scripts/io.mjs";
export const root = path.resolve(import.meta.dirname, "..");
function mediaEnv(env = process.env) {
  return Object.fromEntries(
    Object.entries(env).filter(
      ([key]) => key.toUpperCase() !== "ELEVENLABS_API_KEY",
    ),
  );
}
export function exec(bin, args, options = {}) {
  const r = spawnSync(bin, args, {
    windowsHide: true,
    maxBuffer: 128 * 1024 * 1024,
    ...options,
    env: mediaEnv(options.env),
  });
  if (r.status !== 0)
    throw Error(r.error?.message || r.stderr.toString().slice(-1500));
  return r;
}
export const media = (...args) =>
  exec(ff.path, ["-hide_banner", "-loglevel", "error", "-y", ...args]);
export const inspect = (file) =>
  JSON.parse(
    exec(probe.path, [
      "-v",
      "error",
      "-of",
      "json",
      "-show_format",
      "-show_streams",
      file,
    ]).stdout,
  );
export const pcm = (file) =>
  media("-i", file, "-vn", "-ar", "48000", "-ac", "1", "-f", "s16le", "-")
    .stdout;
export function tools() {
  const versions = [ff, probe].map(
    (t) => exec(t.path, ["-version"]).stdout.toString().split("\n")[0],
  );
  media(
    "-f",
    "lavfi",
    "-i",
    "color=s=64x64:r=30:d=0.2",
    "-f",
    "lavfi",
    "-i",
    "sine=d=0.2",
    "-vf",
    "blackdetect",
    "-af",
    "silencedetect,volumedetect",
    "-c:v",
    "libx264",
    "-c:a",
    "aac",
    "-f",
    "null",
    "-",
  );
  return versions;
}
export function meter(folder) {
  const start = Date.now(),
    disk = () => {
      const s = fs.statfsSync(folder);
      return s.bavail * s.bsize;
    };
  const initial = disk(),
    ram = os.freemem();
  let peak = 0,
    min = initial,
    system = 0;
  const sample = () => {
    min = Math.min(min, disk());
    peak = Math.max(peak, process.memoryUsage().rss);
    system = Math.max(system, ram - os.freemem());
  };
  const timer = setInterval(sample, 400).unref();
  return (file) => {
    clearInterval(timer);
    if (!file) return;
    sample();
    return {
      seconds: (Date.now() - start) / 1000,
      peakNodeBytes: peak,
      systemRamDeltaPeak: system,
      volumeUsageDeltaPeak: initial - min,
      bytes: fs.statSync(file).size,
      free: disk(),
    };
  };
}
export async function encode(files, audio, out, { preview = false } = {}) {
  const fps = preview ? "10" : "30";
  const args = [
    "-v",
    "error",
    "-y",
    "-f",
    "image2pipe",
    "-framerate",
    fps,
    "-vcodec",
    "mjpeg",
    "-i",
    "-",
    "-f",
    "s16le",
    "-ar",
    "48000",
    "-ac",
    "1",
    "-i",
    audio,
    "-vf",
    "scale=" +
      (preview ? "960:540:" : "") +
      "in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p",
    "-c:v",
    "libx264",
    "-threads",
    "5",
    "-crf",
    "16",
    "-preset",
    "veryfast",
    "-r",
    fps,
    "-g",
    "60",
    "-colorspace",
    "bt709",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-ar",
    "48000",
    "-movflags",
    "+faststart",
    out,
  ];
  const child = spawn(ff.path, args, {
    env: mediaEnv(),
    windowsHide: true,
    stdio: ["pipe", "ignore", "pipe"],
  });
  let log = "";
  child.stderr.on("data", (b) => {
    log = (log + b).slice(-1500);
  });
  const done = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) =>
      code ? reject(Error(log || "Encoding failed")) : resolve(),
    );
  });
  async function* frames() {
    let prev, buffer;
    for (const f of files) {
      if (f !== prev) {
        buffer = fs.readFileSync(f);
        prev = f;
      }
      yield buffer;
    }
  }
  await Promise.all([done, pipeline(frames(), child.stdin)]);
}
export async function draw({
  data,
  assets = {},
  cache,
  frames,
  concurrency = 2,
}) {
  delete process.env.ELEVENLABS_API_KEY;
  const { bundle } = await import("@remotion/bundler");
  const { selectComposition, renderFrames } =
    await import("@remotion/renderer");
  fs.mkdirSync(cache, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "np-"));
  try {
    const publicDir = path.join(tmp, "assets");
    fs.mkdirSync(publicDir);
    for (const [name, file] of Object.entries(assets)) {
      ensure(path.basename(name) === name, "Unsafe asset");
      if (Buffer.isBuffer(file))
        fs.writeFileSync(path.join(publicDir, name), file);
      else fs.copyFileSync(file, path.join(publicDir, name));
    }
    const serveUrl = await bundle({
      entryPoint: path.join(root, "components/main.tsx"),
      rootDir: root,
      outDir: path.join(tmp, "bundle"),
      publicDir,
      enableCaching: false,
    });
    const args = {
      serveUrl,
      inputProps: { data },
      logLevel: "error",
      id: "Lesson",
    };
    const composition = await selectComposition(args);
    let count = 0;
    await renderFrames({
      ...args,
      composition,
      concurrency,
      frames,
      outputDir: null,
      imageFormat: "jpeg",
      jpegQuality: 96,
      onStart: () => {},
      onFrameUpdate: () => {},
      onFrameBuffer: (buf, i) => {
        const file = path.join(cache, i + ".jpg");
        fs.writeFileSync(file + ".tmp", buf);
        fs.renameSync(file + ".tmp", file);
        count++;
      },
    });
    ensure(count === frames.length, "Incomplete frames");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
}
export const hash = (o) => sha256(JSON.stringify(o));
