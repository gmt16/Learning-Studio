import fs from "node:fs";
import { ensure } from "../../next-lesson/scripts/io.mjs";
import { state } from "../schemas/v1.mjs";
import { lessonFiles, nextMode, open } from "./course.mjs";
import { authored } from "./author.mjs";
import { creditStatus } from "./voice.mjs";

// Never use start() here. Even selecting an existing lesson can update its source.
export function status(input, { checklist, id } = {}) {
  const c = open(input, checklist);
  ensure(
    id === undefined || !c.explicit || id === c.explicit,
    "HTML and lesson ID must agree",
  );
  const target = id ?? c.explicit;
  const items = c.list.items.filter(
    (item) => target === undefined || item.id === target,
  );
  ensure(items.length || target === undefined, "Unknown lesson ID");
  const lessons = items.map((item) => {
    const row = { id: item.id, lesson: item.topic };
    try {
      const { file, read } = lessonFiles(c, item.id);
      const saved = c.maybe(file("state.json"));
      const record = saved === undefined ? undefined : state.parse(saved);
      if (record) {
        ensure(
          record.id === item.id &&
            record.checklist === c.io.relative(c.io.checklist),
          "Lesson or checklist mismatch",
        );
        row.human = record.human;
        row.spent = record.cost ?? 0;
      }
      row.stage =
        record?.stage ?? (item.checked ? "not_started" : "unavailable");
      if (fs.existsSync(file("run.lock"))) return { ...row, busy: true };
      if (!item.checked) return { ...row, next: null };
      row.next = nextMode(record);
      if (record?.stage === "blocked") row.resume = record.resume;
      if (row.next === "finish") {
        const lesson = {
          ...c,
          record,
          file,
          read,
          source: read("source.json"),
        };
        const a = authored(lesson);
        Object.assign(
          row,
          creditStatus(lesson, a.brand.config.voice, a.script.blocks),
        );
        row.profileApproved =
          a.brand.config.approvedPreview === a.brand.previewKey;
        if (record.inputs !== a.fingerprint) row.inputsChanged = true;
      }
      return row;
    } catch (e) {
      return {
        ...row,
        stage: row.stage ?? "invalid",
        next: row.next ?? null,
        issue: e.message.slice(0, 300),
      };
    }
  });
  const counts = {};
  let spent = 0,
    estimate = 0,
    estimatedLessons = 0;
  for (const row of lessons) {
    counts[row.stage] = (counts[row.stage] ?? 0) + 1;
    spent += row.spent ?? 0;
    if (row.estimate !== undefined) {
      estimate += row.estimate;
      estimatedLessons++;
    }
  }
  return {
    status: "status",
    total: lessons.length,
    counts,
    spent,
    estimate,
    estimatedLessons,
    nextPrepare: lessons.find((row) => row.next === "prepare")?.id ?? null,
    nextFinish: lessons.find((row) => row.next === "finish")?.id ?? null,
    lessons,
  };
}
