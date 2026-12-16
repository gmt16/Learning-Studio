import fs from "node:fs";
import path from "node:path";
import {
  ensure,
  libraryIO as lib,
  safeName,
} from "../../next-lesson/scripts/io.mjs";
import { state } from "../schemas/v1.mjs";
import { bindingPath, open, valid } from "./course.mjs";

// Only visit the two levels written by production.mjs. Never follow a
// junction to another render, lesson or asset folder.
function collect(scenes) {
  const targets = [];
  if (!fs.existsSync(scenes)) return targets;
  ensure(fs.realpathSync(scenes) === scenes, "Unexpected scenes link");
  for (const dir of fs.readdirSync(scenes, { withFileTypes: true })) {
    if (!dir.isDirectory() || !/^[a-f0-9]{16}$/.test(dir.name)) continue;
    const cache = path.join(scenes, dir.name);
    ensure(fs.realpathSync(cache) === cache, "Unexpected render link");
    for (const entry of fs.readdirSync(cache, { withFileTypes: true })) {
      if (!entry.isFile() || !/^(?:\d+\.jpg|mix\.pcm)$/.test(entry.name))
        continue;
      const file = path.join(cache, entry.name);
      const stat = fs.lstatSync(file);
      if (stat.isFile() && stat.nlink === 1)
        targets.push({ file, size: stat.size });
    }
  }
  return targets;
}

// Never call start() here. It can reserve a lesson or refresh a snapshot.
export function cleanup(
  input,
  { id, checklist, chat = process.env.CODEX_THREAD_ID, dryRun = true } = {},
) {
  const c = open(input, checklist);
  const { io } = c;
  const binding = bindingPath(chat);
  ensure(
    fs.existsSync(lib.local(binding)),
    "Resume the original presentation chat",
  );
  const bound = lib.readJSON(binding);
  const item = c.list.items.find((i) => i.id === bound.id);
  ensure(
    item &&
      bound.key === lib.relative(io.checklist) &&
      (id === undefined || id === item.id) &&
      (!c.explicit || c.explicit === item.id),
    "Chat, course, HTML and lesson ID must agree",
  );
  const lesson = c.p("lessons/" + item.id);
  ensure(fs.realpathSync(lesson) === lesson, "Unexpected lesson link");
  const file = (name) => io.local(path.join(lesson, name), lesson);
  const lock = file("run.lock");
  ensure(!fs.existsSync(lock), "Production active");

  function run() {
    const record = state.parse(io.readJSON(file("state.json")));
    ensure(
      record.chat === chat &&
        record.id === item.id &&
        record.checklist === io.relative(io.checklist) &&
        record.stage === "delivered" &&
        !fs.existsSync(file("promotion.json")),
      "Cleanup requires a completed delivery in the original chat",
    );
    ensure(
      record.delivery?.path === "Presentations/" + safeName(item.topic) &&
        valid(c, record.delivery),
      "Check the six delivered files before cleanup",
    );
    const targets = collect(file("scenes"));
    const bytes = targets.reduce((sum, t) => sum + t.size, 0);
    if (!dryRun) {
      for (const { file } of targets) fs.unlinkSync(file);
    }
    return {
      status: dryRun ? "dry_run" : "cleaned",
      id: item.id,
      files: targets.length,
      ...(dryRun ? { reclaimableBytes: bytes } : { removedBytes: bytes }),
    };
  }
  return dryRun ? run() : io.locked(lock, run);
}
