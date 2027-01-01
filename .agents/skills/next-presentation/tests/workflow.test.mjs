import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { libraryIO as lib, sha256 } from "../../next-lesson/scripts/io.mjs";
import { checklist, html, config } from "./fixture.mjs";
import {
  open,
  start,
  assertCurrent,
  files,
  valid,
} from "../scripts/course.mjs";
import { identity, adopt } from "../scripts/brand.mjs";
import { cleanup } from "../scripts/cleanup.mjs";
import { align, inventory, requests, reconcile, creditStatus } from "../scripts/voice.mjs";
import { status } from "../scripts/status.mjs";
import { anchorIndices, timedEvents } from "../scripts/anchors.mjs";
import { navigation, promote, recoverPromotion } from "../scripts/delivery.mjs";
import {
  alignedWords,
  keys,
  chapters,
  group,
  stamp,
} from "../scripts/timeline.mjs";
import { validate } from "../schemas/v1.mjs";
import { root, hash, media, inspect, encode } from "../scripts/media.mjs";
import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";

test("reviewed word timing follows the recording and updates caption and event times", () => {
  const recording = {
    hash: "a".repeat(64),
    duration: 1,
    words: [
      { word: "Check", start: 0, end: 0.1 },
      { word: "access.", start: 0.8, end: 0.9 },
    ],
  };
  const block = { id: "check", display: "Check access." };
  assert.equal(alignedWords(block, recording), recording.words);
  block.wordTiming = {
    audioHash: recording.hash,
    words: [
      ["Check", 0, 0.4],
      ["access.", 0.4, 0.95],
    ],
  };
  const words = alignedWords(block, recording);
  assert.equal(group(words).length, 1);
  assert.equal(timedEvents(block, [{ anchor: "access" }], words)[0].time, 0.4);
  assert.equal(recording.words[1].start, 0.8);
  assert.throws(
    () => alignedWords(block, { ...recording, hash: "b".repeat(64) }),
    /Stale/,
  );
  for (const bad of [
    ["access.", 0.3, 0.9],
    ["access.", 0.4, 1.1],
    ["other", 0.4, 0.9],
  ]) {
    block.wordTiming.words[1] = bad;
    assert.throws(() => alignedWords(block, recording), /Invalid/);
  }
});

test("caption terms preserve the original words and respect real pauses", () => {
  const words = "The team opens the blue folder then finds the document."
    .split(" ")
    .map((word, i) => ({ word, start: i * 0.32, end: i * 0.32 + 0.3 }));
  const split = (groups) => groups.some((g) => g.at(-1).word === "blue");
  assert.ok(split(group(words)));
  const terms = ["Blue folder"];
  const grouped = group(words, terms);
  assert.ok(!split(grouped));
  grouped.flat().forEach((w, i) => assert.equal(w, words[i]));
  for (const word of words.slice(5)) {
    word.start += 1;
    word.end += 1;
  }
  assert.ok(split(group(words, terms)));
});

function fixture(t, name = "checklist.md") {
  const folder = fs.mkdtempSync(path.join(lib.root, "video-test-"));
  const chats = [];
  function chat() {
    const id = randomUUID();
    chats.push(id);
    return id;
  }
  t.after(() => {
    fs.rmSync(folder, { recursive: true, force: true });
    for (const id of chats)
      fs.rmSync(
        lib.local(".work/next-presentation-bindings/" + sha256(id) + ".json"),
        { force: true },
      );
  });
  const file = path.join(folder, name);
  lib.writeText(file, checklist);
  const c = open(file);
  const [first, last] = c.list.items.slice(2).map((i) => c.io.local(i.path));
  lib.writeText(first, html);
  lib.writeText(last, html);
  return { folder, chat, file, first, last };
}
test("status is read-only and independent of chat, including alternate checklists and HTML", (t) => {
  const { folder, file, first, last, chat } = fixture(t, "topics.md");
  const owner = chat();
  const report = status(folder, { checklist: file });
  assert.deepEqual(report.counts, { unavailable: 2, not_started: 2 });
  assert.equal(report.nextPrepare, "intro");
  assert.equal(report.nextFinish, null);
  assert.equal(fs.existsSync(path.join(folder, ".work")), false);
  const c = start(last, { checklist: file, chat: owner });
  const before = c.read("source.json");
  lib.writeText(last, html.replace("Two", "Three"));
  assert.equal(status(first, { checklist: file }).total, 1);
  assert.throws(
    () => status(first, { checklist: file, id: "finish" }),
    /agree/,
  );
  assert.equal(status(last, { checklist: file }).lessons[0].stage, "reserved");
  assert.deepEqual(c.read("source.json"), before);
  assert.equal(start(folder, { checklist: file, chat: owner }).id, "finish");
});

test("queue selection skips delivered and busy lessons and never creates work on finish", (t) => {
  const { folder, first, last, chat } = fixture(t);
  const owner = chat();
  const select = (mode, id) => start(folder, { mode, id, chat: owner });
  assert.equal(select("finish").status, "nothing_to_finish");
  assert.throws(() => select("finish", "intro"), /not started/);
  assert.equal(fs.existsSync(open(folder).p("lessons/intro")), false);
  const c = select("prepare");
  assert.equal(c.record.id, "intro");
  assert.equal(
    start(folder, { mode: "prepare", chat: chat() }).record.id,
    "intro",
  );
  assert.throws(() => select("finish", "intro"), /reserved/);
  const set = (stage, extra = {}) =>
    c.write("state.json", { ...c.record, stage, inputs: "hash", ...extra });
  set("authored");
  const other = select("prepare");
  assert.equal(other.record.id, "finish");
  assert.equal(start(folder, { chat: owner }).record.id, "finish");
  assert.equal(select("finish").record.id, "intro");
  assert.equal(
    start(first, { mode: "finish", chat: chat() }).record.id,
    "intro",
  );
  assert.throws(
    () => start(last, { mode: "finish", chat: chat() }),
    /reserved/,
  );
  lib.writeText(c.file("run.lock"), "busy");
  assert.equal(select("finish").status, "nothing_to_finish");
  fs.unlinkSync(c.file("run.lock"));
  for (const stage of ["narrated", "composed", "validated", "blocked"]) {
    set(stage, { resume: "narrate" });
    assert.equal(select("finish").record.stage, stage);
  }
  set("blocked", { resume: "prepare" });
  assert.equal(select("prepare").record.id, "intro");
  set("authored");
  lib.writeText(first, html.replace("Two", "Three"));
  assert.equal(select("finish").status, "revision_required");
  set("delivered", { cost: 120 });
  assert.equal(select("finish").status, "nothing_to_finish");
  assert.throws(() => select("prepare", "intro"), /delivered/);
  assert.equal(status(folder).spent, 120);
  other.write("state.json", { ...other.record, stage: "authored" });
  assert.equal(select("prepare").status, "nothing_to_prepare");
});

test("CLI rejects conflicting modes and paid commands during preparation before reserving", (t) => {
  const { folder, chat } = fixture(t);
  const run = (...args) =>
    childProcess.spawnSync(
      process.execPath,
      [path.join(root, "scripts/workflow.mjs"), ...args, "--chat", chat()],
      { encoding: "utf8", windowsHide: true },
    );
  assert.match(
    run("start", folder, "--prepare", "--finish").stderr,
    /only one/,
  );
  for (const command of ["narrate", "sample-narrate", "render", "deliver"])
    assert.match(run(command, folder, "intro", "--prepare").stderr, /offline/);
  assert.match(run("narrate", folder, "--status").stderr, /read-only/);
  assert.equal(JSON.parse(run("start", folder, "--status").stdout).total, 4);
  assert.equal(fs.existsSync(path.join(folder, ".work")), false);
  assert.equal(
    JSON.parse(run("--finish", folder).stdout).status,
    "nothing_to_finish",
  );
  assert.equal(
    JSON.parse(run("start", folder, "--prepare").stdout).id,
    "intro",
  );
});

test("automatic, nested HTML, exact selection, reservations and revisions", (t) => {
  const { folder, chat, file, first, last } = fixture(t);
  const owner = chat();
  const c = start(folder, { chat: owner });
  assert.equal(c.record.id, "intro");
  assert.equal(c.source.next.id, "finish");
  assert.doesNotMatch(c.source.passages[0].text, /throw/);
  const second = chat();
  assert.deepEqual(start(first, { chat: second }).record, c.record);
  assert.equal(start(folder, { chat: second }).record.id, "intro");
  assert.throws(() => start(last, { chat: owner, id: "intro" }), /agree/);
  assert.throws(
    () => start(folder, { chat: chat(), id: "start" }),
    /completed|X/,
  );
  const nested = path.join(path.dirname(last), "finish", path.basename(last));
  fs.mkdirSync(path.dirname(nested));
  fs.renameSync(last, nested);
  const b = start(nested, { chat: chat() });
  assert.equal(b.record.id, "finish");
  assert.equal(
    start(folder, { chat: second, id: "finish" }).record.id,
    "finish",
  );
  assert.equal(start(folder, { chat: second }).record.id, "finish");
  assert.equal(start(folder, { chat: owner }).record.id, "intro");
  assert.equal(
    start(folder, { chat: chat() }).status,
    "all_reserved_or_delivered",
  );
  assert.equal(lib.readText(file), checklist);
  lib.writeText(first, html.replace("Two", "Three"));
  assert.throws(() => assertCurrent(c), /changed/);
  assert.equal(start(folder, { chat: owner }).status, "revision_required");
  assert.equal(start(first, { chat: second }).status, "revision_required");
  assert.equal(
    start(folder, { chat: second, revise: true }).record.revision,
    2,
  );
  assert.equal(start(folder, { chat: owner }).record.revision, 2);
  assert.deepEqual(c.read("history/1.json").record, c.record);
});
test("alternate checklist, repeated IDs, legacy relative path, review mismatch and binding", (t) => {
  const a = fixture(t, "topics.md"),
    b = fixture(t),
    chat = a.chat();
  fs.unlinkSync(a.first);
  const dest = path.join(a.folder, "Module", "custom.html");
  lib.writeText(dest, html);
  lib.writeJSON(path.join(a.folder, ".work/intro/state.json"), {
    html_path: "Module/custom.html",
  });
  lib.writeJSON(path.join(a.folder, ".work/intro/review.json"), {
    sha256: { html: sha256("old") },
  });
  const c = start(dest, { checklist: a.file, chat });
  assert.equal(c.source.path, "Module/custom.html");
  assert.throws(() => assertCurrent(c), /Reconcile/);
  const other = start(b.folder, { chat });
  assert.equal(other.record.id, "intro");
  assert.notEqual(other.summary.workspace, c.summary.workspace);
  assert.equal(
    start(a.file, { chat, id: "intro" }).source.path,
    "Module/custom.html",
  );
});
test("legacy lessons without review pass, unreadable or incomplete reviews block production", (t) => {
  const a = fixture(t);
  lib.writeText(
    a.first,
    html +
      "<h3>Learning objectives</h3><ul><li>Count <b>circles</b></li><li>Compare sizes</li></ul>",
  );
  const c = start(a.folder, { chat: a.chat() });
  assert.deepEqual(c.source.objectives, ["Count circles", "Compare sizes"]);
  assertCurrent(c);
  const file = path.join(a.folder, ".work/intro/review.json");
  for (const invalid of ["{", "null", "{}", '{"sha256":{"html":"broken"}}']) {
    lib.writeText(file, invalid);
    assert.throws(() => assertCurrent(c), /review.json/);
    assert.throws(
      () => start(a.folder, { chat: c.record.chat }),
      /review.json/,
    );
  }
  lib.writeJSON(file, { sha256: { html: c.source.hash } });
  assertCurrent(c);
});
test("media subprocesses never inherit the voice credential", async (t) => {
  const previous = process.env.ELEVENLABS_API_KEY;
  process.env.ELEVENLABS_API_KEY = "sentinel";
  const calls = [];
  function intercept(bin, args, { env }) {
    calls.push(path.basename(bin));
    assert.ok(
      env &&
        !Object.keys(env).some((k) => k.toUpperCase() === "ELEVENLABS_API_KEY"),
    );
    throw Error("intercepted");
  }
  try {
    t.mock.method(childProcess, "spawnSync", intercept);
    t.mock.method(childProcess, "spawn", intercept);
    syncBuiltinESMExports();
    assert.throws(() => media("-version"), /intercepted/);
    assert.throws(() => inspect("fixture.mp3"), /intercepted/);
    await assert.rejects(encode([], "audio", "out"), /intercepted/);
    assert.equal(calls.length, 3);
    assert.equal(process.env.ELEVENLABS_API_KEY, "sentinel");
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    if (previous === undefined) delete process.env.ELEVENLABS_API_KEY;
    else process.env.ELEVENLABS_API_KEY = previous;
  }
});
test("concurrent processes select different completed lessons", async (t) => {
  const a = fixture(t);
  const runs = await Promise.all(
    [a.chat(), a.chat()].map((chat) =>
      promisify(execFile)(process.execPath, [
        path.join(root, "scripts/workflow.mjs"),
        "start",
        a.folder,
        "--chat",
        chat,
      ]),
    ),
  );
  assert.deepEqual(
    runs.map((r) => JSON.parse(r.stdout).lesson.split(" ")[0]).sort(),
    ["finish", "intro"],
  );
});
test("brand import is independent and excludes operational records", (t) => {
  const a = fixture(t),
    b = fixture(t),
    c = open(b.folder);
  const from = path.join(a.folder, "brand");
  lib.writeJSON(path.join(from, "identity.json"), {
    ...config,
    approvedPreview: "old",
    fonts: ["fonts/sample.ttf"],
  });
  lib.writeText(path.join(from, "fonts/sample.ttf"), "mock");
  lib.writeText(path.join(from, "ledger.json"), "private");
  adopt(c, from);
  fs.unlinkSync(path.join(from, "fonts/sample.ttf"));
  const next = identity(c);
  assert.equal(next.config.approvedPreview, undefined);
  assert.equal(next.config.channel, undefined);
  assert.ok(fs.existsSync(next.assets["font0.ttf"]));
  assert.ok(!fs.existsSync(c.p("brand/ledger.json")));
});
test("navigation covers one, first, last, both and pending URL", () => {
  const a = { id: "x", topic: "x - Small" },
    b = { id: "y", topic: "y - Large" };
  assert.deepEqual(navigation({}, {}), []);
  assert.equal(navigation({ previous: a }, {})[0].side, "left");
  assert.equal(navigation({ next: b }, {})[0].side, "right");
  const links = navigation(
    { previous: a, next: b },
    { x: "https://youtu.be/example" },
  );
  assert.match(links[0].block, /youtu.be/);
  assert.match(links[1].block, /NEXT_LESSON_URL/);
  assert.throws(() => navigation({ previous: a }, { x: "file:///test" }));
});
function deliveredFixture(t) {
  const a = fixture(t);
  const chat = a.chat();
  const c = start(a.folder, { chat });
  const candidate = c.file("candidate");
  for (const f of files) lib.writeText(path.join(candidate, f), f);
  promote(c, candidate, {
    path: "Presentations/" + c.source.topic,
    source: c.source.selectionHash,
    brand: c.brand,
    hashes: Object.fromEntries(files.map((f) => [f, sha256(f)])),
  });
  return { ...a, c, original: chat };
}

test("a new chat can remaster a delivered lesson without losing history or audio records", (t) => {
  const { c, folder, first, chat, original } = deliveredFixture(t);
  const second = chat();
  c.write("audio/ledger.json", { existing: true });
  assert.equal(
    start(folder, { chat: second, id: "intro" }).record.stage,
    "delivered",
  );
  c.write("run.lock", {});
  assert.throws(() => start(first, { chat: second, revise: true }), /active/);
  fs.unlinkSync(c.file("run.lock"));
  const revised = start(first, { chat: second, revise: true });
  assert.equal(revised.record.revision, 2);
  assert.equal(revised.read("history/1.json").record.stage, "delivered");
  assert.deepEqual(revised.read("audio/ledger.json"), { existing: true });
  assert.deepEqual(start(folder, { chat: original }).record, revised.record);
});

test("manual cleanup previews and removes only this lesson's render intermediates", (t) => {
  const { c, folder, original } = deliveredFixture(t);
  const second = randomUUID();
  const cache = "scenes/0123456789abcdef/";
  const remove = [
    c.file(cache + "0.jpg"),
    c.file(cache + "mix.pcm"),
    c.file("scenes/ffffffffffffffff/1234.jpg"),
  ];
  const keep = [
    c.file(cache + "master.mp4"),
    c.file(cache + "render.json"),
    c.file(cache + "cover.jpg"),
    c.file(cache + "nested/0.jpg"),
    c.file("scenes/frame-index.json"),
    c.file("scenes/custom/1.jpg"),
    c.file("audio/ledger.json"),
    c.file("previews/0.jpg"),
    c.p("lessons/finish/" + cache + "0.jpg"),
  ];
  for (const f of [...keep, ...remove]) lib.writeText(f, "abc");
  const state = c.read("state.json");
  const cli = (...flags) =>
    childProcess.spawnSync(
      process.execPath,
      [
        path.join(root, "scripts/workflow.mjs"),
        "cleanup",
        folder,
        "intro",
        "--chat",
        second,
        ...flags,
      ],
      { encoding: "utf8", windowsHide: true },
    );
  assert.notEqual(cli("--module", "01").status, 0);
  const preview = cli("--dry-run");
  assert.equal(preview.status, 0, preview.stderr);
  assert.deepEqual(JSON.parse(preview.stdout), {
    status: "dry_run",
    id: "intro",
    files: 3,
    reclaimableBytes: 9,
  });
  assert.ok(remove.every((f) => fs.existsSync(f)));
  const result = cli();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    status: "cleaned",
    id: "intro",
    files: 3,
    removedBytes: 9,
  });
  assert.ok(remove.every((f) => !fs.existsSync(f)));
  assert.ok(keep.every((f) => lib.readText(f) === "abc"));
  assert.ok(valid(c, c.record.delivery));
  assert.deepEqual(c.read("state.json"), state);
  assert.equal(cleanup(folder, { chat: original, dryRun: false }).files, 0);
});

test("cleanup requires a clear lesson and refuses active work and broken packages", (t) => {
  const { c, folder, original: chat, last } = deliveredFixture(t);
  const frame = c.file("scenes/0123456789abcdef/0.jpg");
  lib.writeText(frame, "frame");
  const run = () => cleanup(folder, { chat, dryRun: false });
  const other = randomUUID();
  assert.throws(() => cleanup(folder, { chat: other }), /lesson ID/);
  assert.throws(() => cleanup(folder, { chat, id: "" }), /lesson ID/);
  assert.equal(cleanup(c.io.local(c.source.path), { chat: other }).id, "intro");
  assert.ok(!fs.existsSync(c.p("lessons/finish")));
  assert.throws(() => cleanup(last, { chat, id: "intro" }), /agree/);
  assert.throws(
    () => cleanup(folder, { chat, id: "finish" }),
    /completed delivery/,
  );
  for (const name of ["run.lock", "promotion.json"]) {
    c.write(name, {});
    assert.throws(run, /active|completed delivery/);
    fs.unlinkSync(c.file(name));
  }
  c.write("state.json", { ...c.record, stage: "validated" });
  assert.throws(run, /completed delivery/);
  c.write("state.json", c.record);
  lib.writeText(
    path.join(folder, c.record.delivery.path, "references.md"),
    "changed",
  );
  assert.throws(run, /six delivered files/);
  assert.equal(lib.readText(frame), "frame");
  assert.deepEqual(c.read("state.json"), c.record);
  assert.ok(!fs.existsSync(c.file("run.lock")));
});

test("promotion rolls back invalid candidate, retains exact hashes and pending review", (t) => {
  const a = fixture(t),
    c = start(a.folder, { chat: a.chat() });
  const candidate = c.file("candidate");
  const hashes = Object.fromEntries(files.map((f) => [f, sha256(f)]));
  const delivery = { path: "Presentations/sample", hashes };
  for (const f of files) lib.writeText(path.join(candidate, f), f);
  promote(c, candidate, delivery);
  assert.equal(c.record.human, "pending");
  lib.writeText(path.join(candidate, "presentation.mp4"), "bad");
  assert.throws(() => promote(c, candidate, delivery), /failed/);
  assert.ok(valid(c, delivery));
});
const block = {
  id: "cue",
  display: "It’s 2 API calls.",
  spoken: "It’s two A P I calls.",
  pronunciation: { 2: "two", API: "A P I" },
};
const alignText = (s) => ({
  characters: [...s],
  character_start_times_seconds: [...s].map((_, i) => i / 40),
  character_end_times_seconds: [...s].map((_, i) => (i + 1) / 40),
});
test("anchors select the containing display span in preview and composition", () => {
  const b = { id: "cue", display: "Use (API) “API” CPU-based call with (API)" };
  const events = [
    { anchor: "API" },
    { anchor: "API", occurrence: 2 },
    { anchor: "based" },
    { anchor: "call with" },
    { anchor: "API", occurrence: 3 },
  ];
  assert.deepEqual(anchorIndices(b, events), [1, 2, 3, 4, 6]);
  assert.deepEqual(
    timedEvents(
      b,
      events,
      Array.from({ length: 7 }, (_, start) => ({ start })),
    ).map((e) => e.time),
    [1, 2, 3, 4, 6],
  );
  assert.throws(
    () => anchorIndices(b, [{ anchor: "API", occurrence: 4 }]),
    /Missing anchor/,
  );
  assert.throws(() => anchorIndices(b, events.toReversed()), /order/);
});
test("caption balancing preserves word times, long pauses and phrase endings", () => {
  const words =
    "The worker receives instructions through the API server. It reports progress to the control plane."
      .split(" ")
      .map((word, i) => ({ word, start: i * 0.33, end: i * 0.33 + 0.3 }));
  words.push({ word: "Stop.", start: 7, end: 8 });
  const groups = group(words);
  assert.deepEqual(groups.flat(), words);
  assert.deepEqual(groups.at(-1), [words.at(-1)]);
  assert.ok(
    groups
      .slice(0, -1)
      .every(
        (g) =>
          g.length >= 2 &&
          g.length <= 7 &&
          g.map((w) => w.word).join(" ").length <= 44,
      ),
  );
  const lines = groups.map((g) => g.map((w) => w.word).join(" ")).join("\n");
  assert.match(lines, /API server/);
  assert.match(lines, /control plane/);
});
test("many-to-one alignment, punctuation, small boundary fix and truncated audio", () => {
  const a = alignText(block.spoken);
  const r = align(block, a, a.characters.length / 40 - 0.01);
  assert.equal(r.words.length, 4);
  assert.equal(r.words.at(-1).end, r.duration);
  assert.equal(r.corrections.length, 1);
  assert.equal(r.words[2].word, "API");
  assert.throws(() => align(block, a, 0.15), /truncated/);
  assert.throws(() => align(block, { ...a, characters: [] }, 1), /mismatch/);
  assert.ok(group(r.words).length);
});
test("a clipped final time requires reviewed words bound to the recording", () => {
  const b = { id: "end", display: "Go on.", spoken: "Go on.", pronunciation: {} };
  const a = alignText(b.spoken);
  const hash = "a".repeat(64);
  assert.throws(() => align(b, a, 0.075, hash), /Empty word/);
  b.wordTiming = { audioHash: hash, words: [["Go", 0, 0.03], ["on.", 0.03, 0.07]] };
  assert.throws(() => align(b, a, 0.075, "b".repeat(64)), /Stale/);
  assert.throws(() => align(b, a, 0.01, hash), /truncated/);
  const result = align(b, a, 0.075, hash);
  assert.equal(result.words[0].end, 0.03);
  assert.equal(result.words[1].start, 0.03);
  b.wordTiming.words[1][1] = 0.02;
  assert.throws(() => align(b, a, 0.075, hash), /Invalid/);
});

test("reviewed interior word must fit the gap and match the recording", () => {
  const b = { id: "gap", display: "A B C", spoken: "A B C", pronunciation: {} };
  const a = alignText(b.spoken);
  a.character_end_times_seconds[2] = a.character_start_times_seconds[2];
  const hash = "a".repeat(64);
  assert.throws(() => align(b, a, 1, hash), /Empty word/);
  b.wordTiming = { audioHash: hash, words: [["A", 0, .025], ["B", .04, .08], ["C", .1, .125]] };
  assert.throws(() => align(b, a, 1, "b".repeat(64)), /Stale/);
  assert.equal(align(b, a, 1, hash).words[1].end, .08);
  b.wordTiming.words[1][2] = .11;
  assert.throws(() => align(b, a, 1, hash), /Empty word/);
  b.wordTiming.words[1] = ["X", .04, .08];
  assert.throws(() => align(b, a, 1, hash), /Invalid/);
});
function mock(t) {
  const a = fixture(t),
    c = start(a.folder, { chat: a.chat() });
  const rows = [block, { ...block, id: "same" }];
  let count = 0;
  const load = () =>
    inventory(c, config.voice, rows, () => Buffer.alloc(96000));
  const provider = {
    check: async () => ({ remaining: 90 }),
    issue: async () => {
      count++;
      return {
        audio_base64: "YWJj",
        alignment: alignText(block.spoken),
        cost: 10,
        request: "local",
      };
    },
  };
  return { c, load, provider, count: () => count };
}
test("map order, grouped estimate, changes and v1 cache compatibility", async (t) => {
  const { c } = mock(t);
  const a = {
    id: "a",
    display: "Use API and CPU",
    spoken: "Use A P I and C P U",
    pronunciation: { API: "A P I", CPU: "C P U" },
  };
  const b = { ...a, id: "b", pronunciation: { CPU: "C P U", API: "A P I" } };
  const voice = { ...config.voice, settings: { speed: 1, stability: 0.4 } };
  const reversed = { ...voice, settings: { stability: 0.4, speed: 1 } };
  const load = (v, blocks) =>
    inventory(c, v, blocks, () => Buffer.alloc(96000));
  const first = load(voice, [a, b]);
  assert.equal(first.summary.calls, 1);
  assert.deepEqual(
    first.summary.pending.map((r) => r.blocks),
    [["a", "b"]],
  );
  assert.deepEqual(first.summary.changes, []);
  assert.equal(first.summary.characters, a.spoken.length);
  let calls = 0;
  const provider = {
    check: async () => ({ remaining: 100 }),
    issue: async () => {
      calls++;
      return {
        audio_base64: "YWJj",
        alignment: alignText(a.spoken),
        cost: 8,
        request: "local",
      };
    },
  };
  await first.produce(provider, first.summary.plan);
  const reordered = [
    { ...b, id: "a" },
    { ...a, id: "b" },
  ];
  const second = load(reversed, reordered);
  assert.equal(second.summary.calls, 0);
  await second.produce(provider, second.summary.plan);
  assert.equal(calls, 1);
  const changed = load({ ...reversed, model: "new" }, reordered);
  assert.deepEqual(
    changed.summary.changes.map((x) => x.fields),
    [["model_id"], ["model_id"]],
  );
  // Recreate a receipt and ledger written with the original JSON.stringify key.
  const { key, req } = first.missing[0];
  const oldKey = hash(req);
  const response = {
    ...c.read("audio/" + key + "/response.json"),
    key: oldKey,
  };
  fs.renameSync(c.file("audio/" + key), c.file("audio/" + oldKey));
  c.write("audio/" + oldKey + "/response.json", response);
  const entry = { ...first.ledger.entries[key], digest: hash(response) };
  delete entry.canonical;
  c.write("audio/ledger.json", { version: 1, entries: { [oldKey]: entry } });
  assert.deepEqual(creditStatus(c, reversed, reordered), {
    estimate: 0, calls: 0, reused: 1, spent: 8,
  });
  const legacy = load(reversed, reordered);
  assert.equal(legacy.summary.calls, 0);
  assert.equal(legacy.summary.spent, 8);
  assert.equal(legacy.resolved.a.key, oldKey);
  assert.equal(calls, 1);
});
for (const [outcome, cost] of [
  ["not_processed", 0],
  ["charged_no_audio", 9],
])
  test(
    "a resolved " +
      outcome +
      " requires a new plan and explicit retry, preserving costs",
    async (t) => {
      const { c, load, provider, count } = mock(t);
      const before = load();
      const key = before.missing[0].key;
      await assert.rejects(
        before.produce(
          {
            ...provider,
            issue: async () => {
              throw Error("timeout");
            },
          },
          before.summary.plan,
        ),
        /Uncertain/,
      );
      const at = before.ledger.entries[key].at;
      const resolution = {
        key,
        at,
        outcome,
        cost,
        evidence: "Confirmed in provider history",
      };
      assert.throws(
        () => reconcile(c, { ...resolution, at: "stale" }),
        /timestamp/,
      );
      assert.throws(
        () => reconcile(c, { ...resolution, cost: cost ? 0 : 1 }),
        /actual cost/,
      );
      assert.throws(
        () => reconcile(c, { ...resolution, evidence: "" }),
        /evidence/,
      );
      assert.throws(
        () =>
          inventory(c, config.voice, [
            { ...block, context: { next_text: "Changed" } },
          ]),
        /uncertain/,
      );
      reconcile(c, resolution);
      assert.throws(() => reconcile(c, resolution), /outstanding/);
      const retry = load();
      assert.equal(retry.summary.spent, cost);
      assert.equal(retry.summary.pending[0].retry, key);
      assert.notEqual(retry.summary.plan, before.summary.plan);
      await assert.rejects(
        retry.produce(provider, before.summary.plan, true),
        /Estimate changed/,
      );
      await assert.rejects(
        retry.produce(provider, retry.summary.plan),
        /--retry/,
      );
      assert.equal(count(), 0);
      await retry.produce(provider, retry.summary.plan, true);
      const after = load();
      assert.equal(after.summary.spent, cost + 10);
      assert.equal(after.summary.calls, 0);
      assert.equal(after.ledger.history[0].resolution.outcome, outcome);
      assert.equal(count(), 1);
    },
  );
test("legacy reconciled status alone cannot release spending, even after editing a request", async (t) => {
  const { c, load, provider } = mock(t);
  const req = load().missing[0].req;
  const key = hash(req),
    at = new Date().toISOString();
  c.write("audio/ledger.json", {
    version: 1,
    entries: {
      [key]: { block: "cue", at, status: "reconciled", reserved: 20 },
    },
  });
  fs.mkdirSync(c.file("audio/" + key));
  assert.throws(load, /Reconcile/);
  assert.throws(
    () =>
      inventory(c, config.voice, [
        { ...block, context: { next_text: "Changed" } },
      ]),
    /Reconcile/,
  );
  reconcile(c, {
    key,
    at,
    outcome: "charged_no_audio",
    cost: 5,
    evidence: "Provider record",
  });
  const retry = load();
  assert.equal(retry.summary.pending[0].retry, key);
  await retry.produce(provider, retry.summary.plan, true);
  assert.equal(load().summary.spent, 15);
});
test("deduplication, interruption after response, cache repair, no second charge", async (t) => {
  const { c, load, provider, count } = mock(t);
  const a = load();
  assert.equal(a.summary.calls, 1);
  await a.produce(provider, a.summary.plan);
  const key = a.missing[0].key;
  fs.unlinkSync(c.file("audio/" + key + "/original.mp3"));
  a.ledger.entries[key].status = "sent";
  c.write("audio/ledger.json", a.ledger);
  assert.throws(() => creditStatus(c, config.voice, [block]), /Recover receipt/);
  assert.equal(c.read("audio/ledger.json").entries[key].status, "sent");
  assert.equal(fs.existsSync(c.file("audio/" + key + "/original.mp3")), false);
  const b = load();
  assert.equal(b.summary.calls, 0);
  await b.produce(provider, b.summary.plan);
  assert.equal(count(), 1);
  assert.equal(b.resolved.same.words.length, 4);
  fs.unlinkSync(c.file("audio/ledger.json"));
  assert.throws(load, /ledger/);
});
for (const failure of ["timeout", "bad parameter"])
  test("no blind retry after " + failure, async (t) => {
    const { load, provider } = mock(t);
    const a = load();
    provider.issue = async () => {
      throw Error(failure);
    };
    await assert.rejects(a.produce(provider, a.summary.plan), /Uncertain/);
    assert.throws(load, /uncertain/);
  });
test("quota and unavailable voice prevent emission", async (t) => {
  const { load, provider, count } = mock(t),
    a = load();
  provider.check = async () => ({ remaining: 0 });
  await assert.rejects(a.produce(provider, a.summary.plan), /quota/);
  provider.check = async () => {
    throw Error("Unavailable voice");
  };
  await assert.rejects(a.produce(provider, a.summary.plan), /voice/);
  assert.equal(count(), 0);
});
test("speech key ignores color and URL but includes text and voice context", () => {
  const key = (v, b) => requests(v, [b])[0].key;
  assert.equal(
    key(config.voice, block),
    key({ ...config.voice, color: "red", url: "x" }, block),
  );
  assert.notEqual(
    key(config.voice, block),
    key({ ...config.voice, model: "another" }, block),
  );
  assert.notEqual(
    key(config.voice, block),
    key(config.voice, { ...block, context: { previous_text: "Hello" } }),
  );
});
test("absolute chapter and word boundaries, deterministic reverse seek", () => {
  const scenes = [0, 4, 15, 25].map((start, i) => ({
    id: i,
    start,
    chapter: i === 3 ? "Review" : "Unit",
    events: [],
    end: start + 10,
    speechEnd: start + 9,
  }));
  const data = {
    scenes,
    frames: 1350,
    groups: [
      [
        { word: "one", start: 0.1, end: 0.24 },
        { word: "two", start: 0.29, end: 0.5 },
      ],
    ],
  };
  const list = keys(data);
  assert.deepEqual(
    chapters(scenes, 45).map((x) => x.time),
    [0, 15, 25],
  );
  assert.equal(stamp(59.9999, true), "00:01:00,000");
  assert.equal(
    list.findLast((i) => i <= 9),
    9,
  );
  assert.equal(
    list.findLast((i) => i <= 4),
    3,
  );
  assert.equal(
    list.findLast((i) => i <= 9),
    9,
  );
});
test("interrupted promotion recovers when the final rename already happened", (t) => {
  const a = fixture(t),
    c = start(a.folder, { chat: a.chat() });
  const hashes = Object.fromEntries(files.map((f) => [f, sha256(f)]));
  const delivery = { path: "Presentations/first", hashes };
  for (const f of files) c.io.writeText(path.join(delivery.path, f), f);
  c.write("promotion.json", {
    delivery,
    backup: c.io.relative(c.file("history/previous")),
  });
  recoverPromotion(c);
  assert.equal(c.record.stage, "delivered");
  assert.equal(c.record.human, "pending");
  assert.equal(c.maybe(c.file("promotion.json")), undefined);
});
test("unused artwork and chapter turn settings preserve the approved hook", (t) => {
  const a = fixture(t),
    c = open(a.folder);
  lib.writeJSON(c.p("brand/identity.json"), config);
  const write = (items) =>
    lib.writeJSON(c.p("assets/catalog.json"), { version: 1, items });
  write([]);
  const before = identity(c).previewKey;
  for (const chapterTurns of ["silent", "sound", "off"]) {
    lib.writeJSON(c.p("brand/identity.json"), { ...config, chapterTurns });
    const brand = identity(c);
    assert.equal(brand.config.chapterTurns, chapterTurns);
    assert.equal(brand.previewKey, before);
  }
  lib.writeText(c.p("assets/test.svg"), "<svg/>");
  write([
    {
      id: "extra",
      version: 1,
      meaning: "shape",
      variants: ["idle"],
      path: "assets/test.svg",
      origin: "example",
      license: "synthetic",
      hash: sha256("<svg/>"),
    },
  ]);
  assert.equal(identity(c).previewKey, before);
  assert.equal(identity(c, new Set()).catalog.items.length, 0);
});
test("known errors block missing coverage, unsafe layout and ledger collisions", () => {
  const kinds = [
    "hook",
    "title",
    "objectives",
    "context",
    "explain",
    "practice",
    "review",
    "end",
  ];
  const content = {
    source: {
      hash: "abc",
      objectives: ["count"],
      passages: [{ id: "doc" }],
      references: [],
    },
    catalog: { version: 1, items: [] },
    objectives: {
      version: 1,
      items: [
        {
          id: "one",
          goal: "count",
          passages: ["doc"],
          explain: ["explain"],
          visual: ["explain"],
          practice: ["practice"],
          review: ["review"],
        },
      ],
    },
    script: {
      version: 1,
      sourceHash: "abc",
      blocks: kinds.map((id) => ({
        ...block,
        id,
        intent: "test",
        goals: ["one"],
        pause: 3,
        evidence: ["doc"],
      })),
    },
    storyboard: {
      version: 1,
      scenes: kinds.map((id) => ({
        id,
        block: id,
        chapter: id === "review" ? "Review" : id,
        kind: id,
        layout: id === "end" ? "end" : "steps",
        simulation: false,
        title: "test",
        lines: ["Count"],
        events: [],
      })),
      safe: {
        left: [130, 305, 742, 418],
        right: [1048, 305, 742, 418],
        caption: [96, 880, 1728, 115],
      },
    },
  };
  validate(content);
  const partial = structuredClone(content);
  partial.source.objectives.push("compare");
  assert.throws(() => validate(partial), /Missing source objective/);
  const revised = structuredClone(content);
  revised.objectives.items[0].goal = "Count circles";
  assert.throws(() => validate(revised), /Missing source objective/);
  revised.objectives.items[0].sourceGoal = "count";
  validate(revised);
  revised.objectives.items[0].sourceGoal = "other";
  assert.throws(() => validate(revised), /Unknown source goal/);
  for (const i of [1, 2, 3]) {
    const skipped = structuredClone(content);
    skipped.storyboard.scenes.splice(i, 1);
    skipped.script.blocks.splice(i, 1);
    assert.throws(() => validate(skipped), /Opening/);
  }
  const badAnchor = structuredClone(content);
  badAnchor.storyboard.scenes[0].events = [{ anchor: "not there", focus: 0 }];
  assert.throws(() => validate(badAnchor), /Missing anchor/);
  const coverage = structuredClone(content);
  coverage.objectives.items[0].review = ["absent"];
  assert.throws(() => validate(coverage), /Coverage/);
  const geometry = structuredClone(content);
  geometry.storyboard.safe.caption[1] = 500;
  assert.throws(() => validate(geometry), /safe area/);
  content.script.blocks[0].id = content.storyboard.scenes[0].block = "Ledger";
  assert.throws(() => validate(content), /ledger/);
});
