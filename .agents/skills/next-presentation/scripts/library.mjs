import fs from "node:fs";
import { Script } from "node:vm";
import { ensure } from "../../next-lesson/scripts/io.mjs";
import { catalog } from "../schemas/v1.mjs";
import { createVisual } from "../animations/visual-v1.mjs";
import { createMotion } from "../animations/motion.mjs";

export function library(c) {
  const list = catalog.parse(
    c.maybe(c.p("assets/catalog.json")) ?? { version: 1, items: [] },
  );
  for (const dir of ["objects", "animations"]) {
    const folder = c.io.local(c.p("assets/" + dir), c.p("assets"));
    fs.mkdirSync(folder, { recursive: true });
  }
  return {
    global: Object.keys(createMotion()),
    visual: { "studio-v1": Object.keys(createVisual()) },
    direction: fs.existsSync(c.p("assets/visual-design.md"))
      ? c.io.relative(c.p("assets/visual-design.md"))
      : undefined,
    catalog: c.io.relative(c.p("assets/catalog.json")),
    items: list.items.map(
      ({ id, version, meaning, variants, path, objects, visual }) => ({
        id,
        version,
        meaning,
        variants,
        path,
        objects,
        visual,
      }),
    ),
  };
}

// Assemble trusted course code as text. It only runs in the offline renderer.
export function bundleAnimation(entry, objects, palette, read) {
  const parts = [
    '(() => { "use strict";',
    "const motion = (" + createMotion.toString() + ")();",
    "const palette = " + JSON.stringify(palette) + ";",
    "const objects = Object.create(null);",
  ];
  // Opt in per animation. Keep legacy bundles byte-for-byte stable.
  if (entry.visual === "studio-v1")
    parts.push("const visual = (" + createVisual.toString() + ")();");
  for (const object of objects) {
    ensure(
      object.path.startsWith("assets/objects/") &&
        object.path.endsWith(".js") &&
        !object.objects,
      "Expected a course object: " + object.id,
    );
    parts.push(
      "{",
      read(object),
      "objects[" + JSON.stringify(object.id) + "] = makeObject;",
      "}",
    );
  }
  parts.push(read(entry), "})();");
  const source = parts.join("\n");
  // Check syntax before synthesis without executing imported course code.
  new Script(source, { filename: entry.path });
  return Buffer.from(source);
}
