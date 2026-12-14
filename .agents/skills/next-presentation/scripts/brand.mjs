import fs from "node:fs";
import path from "node:path";
import { ensure, createIO, libraryIO } from "../../next-lesson/scripts/io.mjs";
import { profile, catalog } from "../schemas/v1.mjs";
import { hash } from "./media.mjs";
const allowed = /\.(ttf|woff2?|otf|png|webp|jpe?g|mp3|wav|txt|mp4|svg)$/i;
export function adopt(c, folder, palette) {
  const from = createIO(libraryIO.local(folder));
  const source = from.local("identity.json");
  const incoming = profile.parse(from.readJSON(source));
  if (palette) incoming.palette = palette;
  const base = c.p("brand");
  return c.io.locked(c.p("identity.lock"), () => {
    ensure(
      !fs.existsSync(c.p("brand/identity.json")),
      "Identity exists. Revise it explicitly.",
    );
    const entries = fs.readdirSync(from.root, {
      recursive: true,
      withFileTypes: true,
    });
    for (const e of entries) {
      if (!e.isFile() || !allowed.test(e.name)) continue;
      const file = from.local(path.join(e.parentPath, e.name));
      const name = from.relative(file);
      if (!/^(fonts|logos|intro|audio)\//.test(name)) continue;
      const out = c.io.local(path.join(base, name), base);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      if (!fs.existsSync(out))
        fs.copyFileSync(file, out, fs.constants.COPYFILE_EXCL);
      ensure(c.io.digest(out) === from.digest(file), "Brand conflict: " + name);
    }
    delete incoming.approvedPreview;
    c.io.writeJSON(c.p("brand/identity.json"), incoming);
    if (!fs.existsSync(c.p("assets/catalog.json")))
      c.io.writeJSON(c.p("assets/catalog.json"), { version: 1, items: [] });
    return { status: "preview_required" };
  });
}
export function identity(c, used) {
  const base = c.p("brand");
  const config = profile.parse(c.io.readJSON(c.p("brand/identity.json")));
  const file = (name) => c.io.local(path.join(base, name), base);
  const assets = {},
    digests = {};
  function add(name, f) {
    ensure(fs.statSync(f).isFile(), "Missing resource " + name);
    assets[name] = f;
    digests[name] = c.io.digest(f);
    return name;
  }
  const fonts = config.fonts.map((f, i) =>
    add("font" + i + path.extname(f), file(f)),
  );
  const logo =
    config.logo && add("logo" + path.extname(config.logo), file(config.logo));
  const music = config.music && file(config.music);
  if (music) digests.music = c.io.digest(music);
  const branding = { ...digests };
  const list = catalog.parse(c.io.readJSON(c.p("assets/catalog.json")));
  if (used) list.items = list.items.filter((a) => used.has(a.id));
  for (const a of list.items) {
    const f = c.io.local(c.p(a.path), c.p("assets"));
    ensure(c.io.digest(f) === a.hash, "Resource changed: " + a.id);
    ensure(/\.(js|png|jpe?g|svg|webp)$/.test(a.path), "Unsupported art");
    a.file = add(a.id + path.extname(f), f);
  }
  // The approved hook contains no chapter turn. Its selection only affects
  // the full lesson, where the timeline and the PCM enter the render key.
  const { approvedPreview, chapterTurns, ...rest } = config;
  return {
    config,
    assets,
    fonts,
    logo,
    music,
    catalog: list,
    digests,
    previewKey: hash([rest, branding]),
  };
}
