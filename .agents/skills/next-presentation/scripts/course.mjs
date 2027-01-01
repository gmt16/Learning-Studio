import path from "node:path";
import fs from "node:fs";
import { parse } from "parse5";
import { inspectChecklist } from "../../next-lesson/scripts/checklist.mjs";
import { topic } from "../../next-lesson/scripts/context.mjs";
import {
  courseIO,
  libraryIO as lib,
  safeName,
  ensure,
  sha256,
} from "../../next-lesson/scripts/io.mjs";
import { state } from "../schemas/v1.mjs";
import { hash } from "./media.mjs";
export const prefix = ".work/next-presentation";
export const files = [
  "presentation.mp4",
  "thumbnail.png",
  "captions.en-US.srt",
  "transcript.en-US.txt",
  "youtube.md",
  "references.md",
];
export function open(input, checklist) {
  const target = lib.local(input);
  const html = /\.html?$/i.test(input);
  let name = target;
  if (html && !checklist) {
    let dir = path.dirname(target);
    while (dir !== lib.root && !fs.existsSync(path.join(dir, "checklist.md")))
      dir = path.dirname(dir);
    ensure(dir !== lib.root, "Specify --checklist");
    name = path.join(dir, "checklist.md");
  } else if (checklist) name = lib.local(checklist);
  else if (fs.statSync(target).isDirectory())
    name = path.join(target, "checklist.md");
  const io = courseIO(name),
    list = inspectChecklist(io.checklist);
  if (checklist && !html)
    ensure(target === io.root || target === name, "Checklist outside course");
  const seen = new Set();
  for (const item of list.items) {
    const lower = item.id.toLowerCase();
    ensure(
      lower !== "next-presentation" &&
        safeName(item.id) === item.id &&
        !seen.has(lower),
      "Presentation namespace conflict: " + item.id,
    );
    seen.add(lower);
    item.path = io.relative(io.local(item.html_path));
  }
  const matches = html
    ? list.items.filter((i) => !path.relative(io.local(i.path), target))
    : [];
  ensure(
    !html || matches.length === 1,
    "HTML must match exactly one published destination",
  );
  const base = io.local(prefix);
  if (fs.existsSync(base)) {
    ensure(
      fs.statSync(base).isDirectory() && fs.realpathSync(base) === base,
      "Invalid workspace",
    );
    ensure(
      fs
        .readdirSync(base)
        .every((f) =>
          [
            "assets",
            "brand",
            "prototypes",
            "lessons",
            "urls.json",
            "identity.lock",
            "reservation.lock",
            "workspace.json",
          ].includes(f),
        ),
      "Unknown workspace collision",
    );
  }
  const p = (f) => io.local(path.join(base, f), base);
  const maybe = (f) =>
    fs.existsSync(io.local(f)) ? io.readJSON(f) : undefined;
  return { io, list, p, maybe, explicit: matches[0]?.id };
}
function readHTML(html) {
  const doc = parse(html),
    passages = [],
    listedGoals = [],
    references = [];
  const attr = (n, a) => n.attrs?.find((x) => x.name === a)?.value;
  const clean = (s) => s.replace(/\s+/g, " ").trim();
  let answers;
  function visit(n, owner) {
    if (n.nodeName === "#text") return n.value;
    const tag = n.tagName,
      key = attr(n, "id");
    if (
      tag === "script" &&
      key === "answer-data" &&
      attr(n, "type") === "application/json"
    ) {
      try {
        answers = JSON.parse(n.childNodes[0].value);
      } catch {}
    }
    if (["script", "style", "template", "noscript"].includes(tag)) return "";
    const children = n.childNodes || [];
    const parts = children.map((x) => visit(x, key || owner));
    const content = parts.join("");
    if (tag === "ul" || tag === "ol") {
      const siblings = n.parentNode.childNodes;
      const heading = siblings
        .slice(0, siblings.indexOf(n))
        .findLast((x) => x.tagName);
      if (
        /^h[1-6]$/.test(heading?.tagName) &&
        /^(learning )?objectives:?$/i.test(
          clean(heading.childNodes.map((x) => x.value || "").join("")),
        )
      )
        children.forEach((x, i) => {
          if (x.tagName === "li" && clean(parts[i]))
            listedGoals.push(clean(parts[i]));
        });
    }
    if (tag === "section" && clean(content))
      passages.push({
        id: /^[\w-]+$/.test(key || "") ? key : "section-" + passages.length,
        text: clean(content),
      });
    const url = attr(n, "href");
    if (tag === "a" && /^https?:\/\//.test(url)) {
      const known = references.find((r) => r.url === url);
      if (/^r\d+$/.test(owner) && known)
        Object.assign(known, { id: owner, title: clean(content) });
      else if (!known)
        references.push({
          id: /^r\d+$/.test(owner) ? owner : "link-" + references.length,
          title: clean(content),
          url,
        });
    }
    return [
      "li",
      "p",
      "div",
      "br",
      "section",
      "td",
      "th",
      "pre",
      "h1",
      "h2",
      "h3",
      "dt",
      "dd",
    ].includes(tag)
      ? " " + content + " "
      : content;
  }
  const content = clean(visit(doc));
  ensure(content, "Empty HTML");
  passages.unshift({ id: "document", text: content });
  return { passages, references, answers, listedGoals };
}
export function snapshot(c, item) {
  const { io, list } = c;
  ensure(item?.checked, "Select an [X] lesson");
  ensure(
    /\.html?$/i.test(item.path) &&
      !/^(\.work|Presentations)\//i.test(item.path),
    "Invalid published path",
  );
  const html = io.readText(item.path),
    digest = io.digest(item.path);
  const ctx = topic(io.checklist, item.id);
  const index = list.items.indexOf(item);
  const neighbor = (i) => (i ? { id: i.id, topic: i.topic } : null);
  const field = (k) =>
    ctx.general_guidance.match(new RegExp("^" + k + ": (.*)", "mi"))?.[1];
  const selection = {
    checklist: io.relative(io.checklist),
    id: item.id,
    topic: item.topic,
    module: item.section,
    scope: item.metadata,
    course: ctx.course,
    guidance: ctx.general_guidance,
    audience: field("Audience"),
    prerequisites: field("Prerequisites"),
    dependencies: ctx.referenced_topics.map(neighbor),
    previous: neighbor(list.items[index - 1]),
    next: neighbor(list.items[index + 1]),
    path: item.path,
    hash: digest,
  };
  let review, lesson;
  const reviewFile = ".work/" + item.id + "/review.json";
  try {
    const recorded = c.maybe(reviewFile);
    if (recorded !== undefined) {
      review = recorded?.sha256?.html;
      ensure(
        typeof review === "string" && /^[a-f0-9]{64}$/i.test(review),
        "Invalid sha256.html",
      );
      review = review.toLowerCase();
    }
  } catch (cause) {
    throw new Error(
      "Cannot verify " +
        reviewFile +
        ". Restore the recorded review before production.",
      { cause },
    );
  }
  try {
    lesson = c.maybe(".work/" + item.id + "/lesson.json");
  } catch {}
  const { listedGoals, ...content } = readHTML(html);
  ensure(io.digest(item.path) === digest, "Source changed");
  const goals = listedGoals.length
    ? listedGoals
    : Array.isArray(lesson?.objectives)
      ? lesson.objectives.filter(
          (x) => typeof x === "string" && content.passages[0].text.includes(x),
        )
      : [];
  return {
    version: 1,
    ...selection,
    selectionHash: hash(selection),
    review,
    objectives: goals,
    objectiveOrigin: listedGoals.length
      ? "HTML objective list"
      : goals.length
        ? "HTML matched lesson.json"
        : "Inspect HTML",
    ...content,
  };
}
export function valid(c, delivery) {
  try {
    return (
      delivery &&
      files.every(
        (f) => c.io.digest(path.join(delivery.path, f)) === delivery.hashes[f],
      )
    );
  } catch {
    return false;
  }
}
export function bindingPath(chat) {
  ensure(chat, "Provide a stable chat key");
  return ".work/next-presentation-bindings/" + sha256(chat) + ".json";
}
// A chat remembers its last selection. The lesson owns the production state.
export function lessonSelection(c, id, binding) {
  ensure(id === undefined || id, "Specify a nonempty lesson ID");
  ensure(
    id === undefined || !c.explicit || id === c.explicit,
    "HTML and lesson ID must agree",
  );
  const key = lib.relative(c.io.checklist);
  const bound = fs.existsSync(lib.local(binding))
    ? lib.readJSON(binding)
    : undefined;
  const remembered = bound?.key === key ? bound.id : undefined;
  return { key, remembered, target: id ?? c.explicit ?? remembered };
}
export function lessonFiles(c, id) {
  const dir = c.p("lessons/" + id);
  const file = (name) => c.io.local(path.join(dir, name), dir);
  return { file, read: (name) => c.io.readJSON(file(name)) };
}

// Queue modes never infer an explicit lesson from a previous chat selection.
export function nextMode(record) {
  switch (record?.stage) {
    case undefined:
    case "reserved":
      return "prepare";
    case "blocked":
      return record.inputs && record.resume !== "prepare"
        ? "finish"
        : "prepare";
    case "authored":
    case "narrated":
    case "composed":
    case "validated":
      return "finish";
    case "delivered":
      return null;
    default:
      throw Error("Unknown presentation stage");
  }
}

export function start(
  input,
  {
    id,
    checklist,
    chat = process.env.CODEX_THREAD_ID,
    revise = false,
    mode,
  } = {},
) {
  const binding = bindingPath(chat);
  return lib.locked(binding + ".lock", () => {
    const c = open(input, checklist),
      { io, p, maybe, list } = c;
    const selection = lessonSelection(c, id, binding);
    const { key, remembered } = selection;
    const target = mode ? (id ?? c.explicit) : selection.target;
    return io.locked(p("reservation.lock"), () => {
      const pending = [],
        status = (item) => maybe(p("lessons/" + item.id + "/state.json"));
      let selected = target
        ? list.items.find((x) => x.id === target)
        : undefined;
      if (mode) {
        ensure(["prepare", "finish"].includes(mode), "Unknown mode");
        const eligible = (item) => {
          const old = status(item);
          return (
            item.checked &&
            nextMode(old) === mode &&
            !fs.existsSync(lessonFiles(c, item.id).file("run.lock"))
          );
        };
        if (!target) {
          selected = list.items.find(eligible);
          if (!selected) return { status: "nothing_to_" + mode };
        } else {
          ensure(selected, "Unknown lesson ID");
          const old = status(selected);
          ensure(
            eligible(selected) ||
              (mode === "prepare" &&
                old?.stage === "authored" &&
                !fs.existsSync(lessonFiles(c, selected.id).file("run.lock"))),
            "Lesson unavailable for --" +
              mode +
              ": " +
              (old?.stage ?? "not started"),
          );
        }
      } else if (!target)
        for (const i of list.items) {
          const old = status(i);
          if (old) {
            if (old.delivery) {
              try {
                if (
                  !valid(c, old.delivery) ||
                  !i.checked ||
                  old.delivery.source !== snapshot(c, i).selectionHash ||
                  old.delivery.brand !==
                    hash(maybe(p("brand/identity.json")) || null)
                )
                  pending.push(i.id);
              } catch {
                pending.push(i.id);
              }
            }
            continue;
          }
          if (i.checked && !selected) selected = i;
        }
      if (!selected && !target)
        return { status: "all_reserved_or_delivered", pending };
      ensure(selected, "Unknown lesson ID");
      const source = snapshot(c, selected),
        dir = "lessons/" + selected.id + "/";
      const { file, read } = lessonFiles(c, selected.id);
      const write = (f, x) => io.writeJSON(file(f), x);
      const old = status(selected);
      if (!old)
        ensure(
          !fs.existsSync(p(dir)) ||
            !fs.readdirSync(p(dir)).some((n) => n !== "source.json"),
          "Inspect pre-existing lesson workspace before reserving",
        );
      ensure(!old || old.id === selected.id, "Lesson ID changed");
      ensure(!old || old.checklist === source.checklist, "Checklist changed");
      const previous = maybe(file("source.json"));
      ensure(!old || previous, "Restore the prior source snapshot");
      const changed =
        previous && previous.selectionHash !== source.selectionHash;
      const brand = hash(maybe(p("brand/identity.json")) || null);
      const stale =
        changed ||
        (old?.delivery &&
          old.stage === "delivered" &&
          brand !== old.delivery.brand);
      const remember = () => {
        if (remembered !== selected.id)
          lib.writeJSON(binding, { key, id: selected.id });
      };
      if (stale && !revise) {
        remember();
        return {
          status: "revision_required",
          id: selected.id,
          html: [previous.hash, source.hash],
          changed: source.passages
            .filter((x) => !previous.passages.some((y) => hash(x) === hash(y)))
            .map((x) => x.id),
          scope: previous.scope !== source.scope,
          title: previous.topic !== source.topic,
          profile: brand !== old?.delivery?.brand,
        };
      }
      const record = old
        ? state.parse(old)
        : {
            version: 1,
            id: selected.id,
            chat,
            checklist: source.checklist,
            revision: 1,
            stage: "reserved",
            human: "pending",
          };
      if (revise && (stale || record.stage === "delivered")) {
        ensure(!fs.existsSync(file("run.lock")), "Production active");
        write("history/" + record.revision + ".json", {
          record,
          source: previous,
        });
        Object.assign(record, {
          revision: record.revision + 1,
          stage: "reserved",
          human: "pending",
          approval: null,
        });
      }
      if (!previous || changed || hash(previous) !== hash(source))
        write("source.json", source);
      if (!old || revise) write("state.json", record);
      remember();
      const log = (message) => {
        const f = file("log.md");
        io.writeText(
          f,
          (fs.existsSync(f) ? io.readText(f) : "# Presentation\n") +
            "\n- " +
            new Date().toISOString() +
            " " +
            message +
            "\n",
        );
      };
      if (!old || revise) log("Reserved revision " + record.revision);
      return {
        ...c,
        record,
        source,
        file,
        read,
        write,
        log,
        brand,
        pending,
        summary: {
          ...(mode && { mode, id: selected.id }),
          status: record.stage,
          lesson: selected.topic,
          revision: record.revision,
          workspace: lib.relative(p(dir)),
          pending,
          reviewMismatch: !!source.review && source.review !== source.hash,
        },
      };
    });
  });
}
export function assertCurrent(c) {
  const live = open(c.io.checklist);
  const snap = snapshot(
    live,
    live.list.items.find((i) => i.id === c.record.id),
  );
  ensure(
    snap.selectionHash === c.source.selectionHash &&
      hash(snap.objectives) === hash(c.source.objectives),
    "Source changed during production",
  );
  ensure(
    !snap.review ||
      snap.review === snap.hash ||
      c.maybe(c.file("reconciliation.json"))?.accepted ===
        hash([snap.hash, snap.review]),
    "Reconcile HTML and reviewed version before production: " +
      hash([snap.hash, snap.review]),
  );
}
