import fs from "node:fs";
import { draw } from "./media.mjs";
import { thumbnail } from "./quality.mjs";

// Illustrative cue spacing belongs only to the storyboard. Never write a timeline.
function layout({ storyboard, script, brand, source }) {
  let cursor = 0;
  const shots = [];
  const scenes = storyboard.scenes.map((scene, i) => {
    const start = cursor;
    const events = scene.events.map((event, j) => ({
      ...event,
      time: start + 1 + 2 * j,
    }));
    const speechEnd = start + Math.max(6, events.length * 2 + 2);
    const pause = script.blocks[i].pause;
    cursor = speechEnd + Math.ceil(pause);
    const frames = [];
    if (scene.motion || events.length) {
      frames.push(start + 0.1);
      for (const event of events) frames.push(event.time + 0.9);
    }
    frames.push(speechEnd - 0.5);
    if (pause >= 3) frames.push(speechEnd + 0.5);
    shots.push(frames.map((seconds) => Math.round(seconds * 30)));
    return {
      ...scene,
      start,
      speechEnd,
      end: cursor,
      events,
      file: brand.catalog.items.find((asset) => asset.id === scene.asset)?.file,
    };
  });
  const data = {
    scenes,
    frames: cursor * 30,
    groups: [],
    guides: true,
    safe: storyboard.safe,
    fonts: brand.fonts,
    id: source.id,
    course: source.course.title,
    previous: source.previous,
    next: source.next,
    profile: {
      palette: brand.config.palette,
      channel: brand.config.channel,
      logo: brand.logo,
    },
  };
  return { data, shots };
}

const escape = (s) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

function page({ source, script }, scenes, shots, image) {
  const nav = [];
  const cards = scenes.map((scene, i) => {
    const block = script.blocks[i];
    const chapter = scene.chapter && escape(scene.chapter);
    if (chapter) nav.push(`<a href="#c${i}">${chapter}</a>`);
    const frames = shots[i];
    const active = frames.length - (block.pause >= 3 ? 2 : 1);
    const gallery = frames
      .map(
        (frame, j) =>
          `<img ${j === active ? "" : "hidden"} loading="lazy" alt="${escape(scene.title)} · ${j + 1}" src="data:image/jpeg;base64,${image(frame)}">`,
      )
      .join("");
    return `${chapter ? `<h2 id="c${i}">${chapter}</h2>` : ""}
      <article><figure>${gallery}
        ${
          frames.length > 1
            ? `<footer><button onclick="step(this,-1)">← Previous</button>
          <output>${active + 1} / ${frames.length}</output><button onclick="step(this,1)">Next →</button></footer>`
            : ""
        }
      </figure><section><small>${i + 1} / ${scenes.length} · ${escape(scene.kind)}</small>
        <h3>${escape(scene.title)}</h3><p>${escape(block.display)}</p>
        ${block.pause >= 3 ? `<strong>Think for ${block.pause} seconds.</strong>` : ""}
        ${block.spoken !== block.display ? `<details><summary>Pronunciation</summary>${escape(block.spoken)}</details>` : ""}
      </section></article>`;
  });
  return `<!doctype html><html lang="en-US"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escape(source.topic)} · Storyboard</title>
    <style>
      body{background:#081b33;color:#f1f5f9;font:17px/1.55 system-ui;margin:auto;max-width:1360px;padding:4vw}
      article{display:grid;grid-template-columns:56% 1fr;align-items:center;margin:22px 0;background:#102c4c;border-radius:14px;overflow:hidden}
      figure,h3{margin:0}img{width:100%;vertical-align:top}section{padding:24px;overflow-wrap:anywhere}
      nav,footer{display:flex;gap:16px;align-items:center;flex-wrap:wrap}footer{justify-content:center;padding:10px}
      button,summary{cursor:pointer}button{background:#72e8c4;color:#081b33;border:0;border-radius:6px;padding:8px 14px}
      h1,h2,h3{line-height:1.2}h2{margin-top:48px}h3{margin-top:8px}small,strong{color:#72e8c4}
      small{text-transform:uppercase;letter-spacing:.08em}a,summary{color:#8bceff}
      @media(max-width:820px){article{grid-template-columns:1fr}}
    </style><body><small>${escape(source.course.title)} · Storyboard</small>
    <h1>${escape(source.topic)}</h1><p>Silent layout preview. Frame spacing is provisional. Narration and captions will set the final timing.</p>
    <nav>${nav.join("")}</nav>${cards.join("")}
    <script>function step(button,delta){
      const figure=button.closest("figure"), frames=[...figure.querySelectorAll("img")];
      const next=(frames.findIndex(f=>!f.hidden)+delta+frames.length)%frames.length;
      frames.forEach((f,i)=>f.hidden=i!==next);
      figure.querySelector("output").textContent=(next+1)+" / "+frames.length;
    }</script></body></html>`;
}

export async function storyboardPreview(c, a) {
  const { data, shots } = layout(a);
  const cache = c.file("previews/layout");
  await draw({ data, assets: a.brand.assets, cache, frames: shots.flat() });
  await thumbnail(c, a, data, cache);
  const output = c.file("previews/Storyboard.html");
  const image = (frame) =>
    fs.readFileSync(c.file("previews/layout/" + frame + ".jpg"), "base64");
  c.io.writeText(output, page(a, data.scenes, shots, image));
  return {
    storyboard: c.io.relative(output),
    thumbnail: c.io.relative(c.file("previews/layout/thumbnail.png")),
    scenes: shots.length,
    frames: shots.flat().length,
  };
}
