import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { draw, encode, media, inspect, tools, root } from "./media.mjs";
import { open } from "./course.mjs";
import { identity } from "./brand.mjs";
import { ensure } from "../../next-lesson/scripts/io.mjs";
process.chdir(root);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "video-doctor-"));
try {
  const arg = process.argv[2],
    c = arg && open(arg),
    brand = c && identity(c);
  const volume = fs.statfsSync(c?.io.root || root);
  const info = {
    node: process.version,
    tools: tools(),
    memory: os.totalmem(),
    cpu: os.cpus()[0].model,
    space: volume.bavail * volume.bsize,
    fonts: brand?.fonts,
    credential: !!process.env.ELEVENLABS_API_KEY,
  };
  ensure(info.space > 500e6, "Insufficient free space");
  if (c) {
    const test = c.p("doctor-" + process.pid);
    fs.writeFileSync(test, "ok", { flag: "wx" });
    fs.unlinkSync(test);
  }
  if (process.argv.includes("--online")) {
    const { client } = await import("./voice.mjs");
    info.account = await client(brand.config.voice).check();
  }
  delete process.env.ELEVENLABS_API_KEY;
  const audio = path.join(dir, "sound.pcm"),
    out = path.join(dir, "test.mp4");
  fs.writeFileSync(
    audio,
    media("-f", "lavfi", "-i", "sine=d=1:r=48000", "-f", "s16le", "-").stdout,
  );
  const data = {
    frames: 30,
    scenes: [
      {
        id: "sample",
        layout: "steps",
        kind: "explain",
        title: "Sequence",
        lines: ["One", "Two"],
        events: [],
        start: 0,
      },
    ],
    fonts: brand?.fonts || [],
    groups: [],
    course: "Sample",
    id: "A",
    profile: brand && {
      palette: brand.config.palette,
      channel: brand.config.channel,
      logo: brand.logo,
    },
  };
  await draw({ data, assets: brand?.assets, cache: dir, frames: [0, 15, 29] });
  await encode(
    Array.from({ length: 30 }, (_, i) =>
      path.join(dir, (i < 15 ? 0 : i < 29 ? 15 : 29) + ".jpg"),
    ),
    audio,
    out,
  );
  info.streams = inspect(out).streams.map((s) => s.codec_name);
  console.log(info);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
