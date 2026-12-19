import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { runInNewContext } from "node:vm";
import { createVisual } from "../animations/visual-v1.mjs";
import { bundleAnimation } from "../scripts/library.mjs";
import { clipWindows } from "../scripts/motion-review.mjs";
import { catalog } from "../schemas/v1.mjs";
import { config } from "./fixture.mjs";

test("paths, packets, projections and labels work at arbitrary seek positions", () => {
  const v = createVisual();
  assert.deepEqual(v.arc([0, 0], [100, 0], 20, 0.5), [50, -20]);
  assert.deepEqual(v.project([10, 20], 8, 0.5), [18, 16]);
  assert.deepEqual(v.bezier([0, 0], [1, 1], [2, 1], [3, 0], 1), [3, 0]);
  const sample = (u) => v.packets((x) => [x, 0], u, 5);
  assert.ok(sample(0).every((p) => p.opacity === 0));
  assert.ok(sample(1).every((p) => p.opacity === 0));
  assert.ok(sample(0.5).some((p) => p.opacity === 1));
  assert.match(v.text(0, 0, "<b>&", 20, "red"), /&lt;b&gt;&amp;/);
  assert.doesNotMatch(v.materials() + v.box(0, 0, 20, 10, 3), /NaN|undefined/);
});

test("a later preview event is selected by event index and the first remains eligible", () => {
  const scene = {
    id: "demo",
    kind: "explain",
    layout: "art",
    start: 0,
    speechEnd: 28,
    end: 28,
    events: [1, 5, 10, 22].map((time) => ({ time })),
    motion: { cues: [1, 3], previewCue: 3 },
  };
  const clips = clipWindows([scene]);
  assert.equal(clips[0].start, Math.round((22 - 0.65) * 30));
  assert.equal(clips[1].start, Math.round((5 - 0.65) * 30));
  assert.equal(
    clipWindows([{ ...scene, motion: { cues: [0, 3], previewCue: 0 } }])[0]
      .start,
    11,
  );
});

test("SVG helpers are optional, version checked and available in object scope", () => {
  const entry = {
    id: "compute",
    path: "assets/animations/compute.js",
    version: 1,
    meaning: "migration",
    variants: ["demo"],
    origin: "test",
    license: "local",
    hash: "example",
    objects: ["host"],
  };
  const parse = (e) => catalog.parse({ version: 1, items: [e] });
  assert.throws(() => parse({ ...entry, visual: "missing" }));
  assert.throws(() =>
    parse({ ...entry, visual: "studio-v1", objects: undefined }),
  );
  const host = { id: "host", path: "assets/objects/host.js" };
  const read = (e) =>
    fs.readFileSync(
      new URL("../animations/examples/" + e.id + ".js", import.meta.url),
      "utf8",
    );
  const pack = (e) =>
    bundleAnimation(e, [host], config.palette, read).toString();
  assert.doesNotMatch(pack(entry), /const visual =/);
  const window = {};
  runInNewContext(pack(parse({ ...entry, visual: "studio-v1" }).items[0]), {
    window,
  });
  const node = {};
  const frame = window.makeArt(
    { querySelector: () => node },
    { scene: { start: 1, title: "Move", events: [{ time: 3 }] } },
  );
  frame(3.1);
  const halfway = node.innerHTML;
  frame(5);
  assert.notEqual(node.innerHTML, halfway);
  frame(0);
  frame(3.1);
  assert.equal(node.innerHTML, halfway);
  assert.match(halfway, /Host A/);
  assert.doesNotMatch(halfway, /NaN|undefined/);
});

test("layered compute and transfer examples preserve endpoints across seeks", () => {
  const read = (e) =>
    fs.readFileSync(
      new URL("../animations/examples/" + e.id + ".js", import.meta.url),
      "utf8",
    );
  for (const [id, labels] of Object.entries({
    layers: ["VM A", "VM B"],
    download: ["Downloading", "Download complete"],
    compute: ["Host A", "Host B"],
  })) {
    const host = { id: "host", path: "assets/objects/host.js" };
    const window = {},
      node = {};
    const source = bundleAnimation(
      { id, path: id + ".js", visual: "studio-v1" },
      id === "download" ? [] : [host],
      config.palette,
      read,
    );
    runInNewContext(source.toString(), { window });
    const scene = {
      title: "Test",
      start: 0,
      events: (id === "layers" ? [0, 2, 4] : [0, 4]).map((time) => ({ time })),
    };
    const draw = window.makeArt({ querySelector: () => node }, { scene });
    draw(3);
    const moving = node.innerHTML;
    assert.ok(moving.includes(labels[0]));
    if (id === "download") assert.match(moving, /clipPath id="received"/);
    if (id === "compute") assert.match(moving, /url\(#sv-lid\)/);
    draw(6);
    assert.ok(node.innerHTML.includes(labels[1]));
    assert.notEqual(node.innerHTML, moving);
    draw(0);
    assert.notEqual(node.innerHTML, moving);
    draw(3);
    assert.equal(node.innerHTML, moving);
    assert.doesNotMatch(moving, /NaN|undefined|Infinity/);
  }
});
