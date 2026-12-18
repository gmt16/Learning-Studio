import fs from "node:fs";
import path from "node:path";
import { ensure } from "../../next-lesson/scripts/io.mjs";
import { authored } from "./author.mjs";
import { timedEvents } from "./anchors.mjs";
import { inventory, client } from "./voice.mjs";
import { draw, encode, hash, inspect } from "./media.mjs";
import { group, keys } from "./timeline.mjs";
import { cleanBeeps } from "./sound.mjs";

export async function profileSample(c, mode, expected, retry = false) {
  const a = authored(c);
  const brand = a.brand;
  const block = a.script.blocks[0],
    scene = a.storyboard.scenes[0];
  const inv = inventory(c, brand.config.voice, [block]);
  const hook = a.catalog.items.find((x) => x.id === scene.asset);
  const id = hash([
    brand.previewKey,
    scene,
    block,
    ...(hook?.objects ? [brand.digests[hook.file]] : []),
  ]);
  const dir = c.file("previews/trial-" + id.slice(0, 12));
  const out = path.join(dir, "preview.mp4");
  if (mode === "sample-estimate") return inv.summary;
  if (mode === "sample-narrate" && inv.summary.calls) {
    await inv.produce(client(brand.config.voice), expected, retry);
    return { issued: 1 };
  }
  ensure(!inv.summary.calls, "Estimate and authorize the short trial first");
  if (mode === "accept-profile") {
    ensure(
      expected === hash([id, c.io.digest(out)]),
      "Check the exact sample before approval",
    );
    const dest = c.p("brand/intro/preview.mp4");
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(out, dest);
    c.io.writeJSON(c.p("brand/identity.json"), {
      ...brand.config,
      approvedPreview: brand.previewKey,
    });
    return { approved: brand.previewKey };
  }
  delete process.env.ELEVENLABS_API_KEY;
  const { words, track, duration } = inv.resolved[block.id];
  const frames = Math.ceil(duration * 30);
  const events = timedEvents(block, scene.events, words);
  const data = {
    frames,
    scenes: [
      {
        ...scene,
        start: 0,
        end: duration,
        speechEnd: duration,
        events,
        file: a.catalog.items.find((x) => x.id === scene.asset)?.file,
      },
    ],
    groups: group(words, a.meta.captionTerms),
    fonts: brand.fonts,
    profile: {
      palette: brand.config.palette,
      channel: brand.config.channel,
      logo: brand.logo,
    },
    course: a.source.course.title,
    id: a.source.id,
  };
  const indices = keys(data);
  await draw({ data, assets: brand.assets, cache: dir, frames: indices });
  const sound = path.join(dir, "sample.pcm");
  const speech = cleanBeeps(track, scene.cleanBeeps);
  fs.writeFileSync(sound, speech.track);
  await encode(
    Array.from({ length: frames }, (_, i) =>
      path.join(dir, indices.findLast((n) => n <= i) + ".jpg"),
    ),
    sound,
    out,
  );
  ensure(+inspect(out).streams[0].nb_frames === frames, "Incomplete preview");
  return {
    preview: c.io.relative(out),
    digest: hash([id, c.io.digest(out)]),
    audioRepairs: speech.spans.map((span) => ({ block: block.id, ...span })),
  };
}
