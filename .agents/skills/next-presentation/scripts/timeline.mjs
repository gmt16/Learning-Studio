import { timedEvents } from "./anchors.mjs";
import { cleanBeeps, pageTurn } from "./sound.mjs";
import { ensure } from "../../next-lesson/scripts/io.mjs";
const pad = (n) => String(n).padStart(2, "0");
export function stamp(t, srt = false) {
  const ms = Math.round(t * 1000);
  const sec = srt ? Math.floor(ms / 1000) : Math.floor(t);
  return (
    (srt || sec >= 3600 ? pad(Math.floor(sec / 3600)) + ":" : "") +
    pad(Math.floor(sec / 60) % 60) +
    ":" +
    pad(sec % 60) +
    (srt ? "," + String(ms % 1000).padStart(3, "0") : "")
  );
}
function termBoundaries(words, terms) {
  const inside = new Set();
  if (!terms?.length) return inside;
  const normalize = (s) =>
    s.toLowerCase().replace(/^[("“]+|[.,;:!?)"”]+$/gu, "");
  const tokens = words.map((w) => normalize(w.word));
  for (const phrase of terms) {
    const parts = phrase.trim().split(/\s+/u).map(normalize);
    for (let i = 0; i <= tokens.length - parts.length; i++) {
      if (parts.every((part, k) => part === tokens[i + k]))
        for (let k = 1; k < parts.length; k++) inside.add(i + k);
    }
  }
  return inside;
}
export function group(words, terms) {
  const inside = termBoundaries(words, terms);
  // Score whole phrases so a greedy line break cannot strand the final word.
  // A real pause is a hard boundary. Keep the original word objects and times.
  const cost = Array(words.length + 1).fill(Infinity);
  const next = [];
  cost[words.length] = 0;
  for (let i = words.length - 1; i >= 0; i--) {
    let length = 0,
      crossings = 0;
    for (let j = i; j < Math.min(i + 7, words.length); j++) {
      const w = words[j];
      length += w.word.length + (j === i ? 0 : 1);
      if (j > i && (length > 44 || w.start - words[j - 1].end > 0.4)) break;
      const count = j - i + 1;
      const sentence = /[.?!;:]["”’)]?$/.test(w.word);
      const boundary =
        sentence || j === words.length - 1
          ? 0
          : /,$/.test(w.word)
            ? 1
            : /^(a|an|the|of|to|and|for|in|with|on)$/i.test(w.word)
              ? 6
              : 3;
      const score =
        cost[j + 1] +
        (inside.has(j + 1) ? 50 : 0) +
        boundary +
        crossings * 8 +
        (count === 1 ? 30 : 0) +
        (w.end - words[i].start < 1 ? 12 : 0) +
        (count - 5) ** 2 / 4;
      if (score < cost[i]) {
        cost[i] = score;
        next[i] = j + 1;
      }
      if (sentence) crossings++;
    }
  }
  const groups = [];
  for (let i = 0; i < words.length; i = next[i])
    groups.push(words.slice(i, next[i]));
  return groups;
}
export function chapters(scenes, duration) {
  const result = [];
  for (const [i, s] of scenes.entries()) {
    if (!s.chapter) continue;
    const time = Math.floor(scenes[i - 1]?.turn?.start ?? s.start);
    if (s.chapter === "Review")
      while (result.length > 1 && time - result.at(-1).time < 10) result.pop();
    if (time - (result.at(-1)?.time ?? -10) >= 10 && duration - time >= 10)
      result.push({ time, title: s.chapter });
  }
  ensure(
    result.length >= 3 &&
      result[0].time === 0 &&
      result.some((c) => c.title === "Review"),
    "Review chapter and at least three 10s chapters required",
  );
  return result;
}
function titleFrames(title) {
  // Allow a glance at the new page, then about three words per second.
  // Long technical terms can need more time than the word count suggests.
  const words = title.trim().split(/\s+/u).length;
  const reading = Math.max(
    10 * words,
    Math.ceil(Array.from(title).length * 1.5),
  );
  return Math.min(78, Math.max(36, 12 + reading));
}
// Apply reviewed block-relative times before deriving captions and motion cues.
// Leave the provider response and the verified alignment cache untouched.
export function alignedWords(block, recording) {
  const timing = block.wordTiming;
  if (!timing) return recording.words;
  ensure(
    timing.audioHash === recording.hash &&
      timing.words.length === recording.words.length,
    "Stale word timing for " + block.id,
  );
  let last = 0;
  return timing.words.map(([word, start, end], i) => {
    ensure(
      word === recording.words[i].word &&
        start >= last &&
        start < end &&
        end <= recording.duration,
      "Invalid word timing for " + block.id + " at word " + (i + 1),
    );
    last = end;
    return { word, start, end };
  });
}

export function compose(a) {
  const { brand, source, script, storyboard, resolved } = a;
  const scenes = [],
    audioRepairs = [],
    groups = [],
    silences = [],
    parts = [];
  let samples = 0,
    chapter = 0;
  const turnSound =
    brand.config.chapterTurns === "off"
      ? null
      : pageTurn(brand.config.chapterTurns === "silent");
  const transcript = [];
  for (const [i, b] of script.blocks.entries()) {
    const s = storyboard.scenes[i],
      r = resolved[b.id];
    const start = samples / 48000;
    const words = alignedWords(b, r).map((w) => ({
      word: w.word,
      start: w.start + start,
      end: w.end + start,
    }));
    ensure(
      words.map((w) => w.word).join(" ") === b.display &&
        r.track.length === Math.round(r.duration * 48000) * 2,
      "Speech mismatch " + b.id,
    );
    transcript.push(b.display);
    const events = timedEvents(b, s.events, words);
    ensure(
      events.every((e, i) => !i || e.time >= events[i - 1].time),
      "Anchor order " + s.id,
    );
    const speech = cleanBeeps(r.track, s.cleanBeeps);
    for (const span of speech.spans) {
      audioRepairs.push({
        block: b.id,
        start: start + span.start,
        end: start + span.end,
      });
    }
    parts.push(speech.track);
    samples += r.track.length / 2;
    const speechEnd = samples / 48000;
    if (s.chapter) chapter++;
    const next = storyboard.scenes[i + 1];
    const turning = turnSound && next?.chapter && next.kind !== "end";
    const pause = Math.max(
      Math.round(b.pause * 48000),
      turning ? 9600 : 0, // clear the last caption before turning
      s.kind === "end" ? 15 * 48000 - r.track.length / 2 : 0,
    );
    if (pause > 0) {
      parts.push(Buffer.alloc(pause * 2));
      samples += pause;
      silences.push([speechEnd, samples / 48000]);
    }
    let turn;
    if (turning) {
      const start = samples / 48000;
      parts.push(turnSound);
      samples += turnSound.length / 2;
      turn = {
        start,
        titleStart: samples / 48000,
        title: next.chapter,
        number: chapter + 1,
      };
      const hold = titleFrames(turn.title) * 1600;
      parts.push(Buffer.alloc(hold * 2));
      samples += hold;
      silences.at(-1)[1] = samples / 48000;
    }
    const file = brand.catalog.items.find((x) => x.id === s.asset)?.file;
    scenes.push({
      ...s,
      turn,
      start,
      speechEnd,
      end: samples / 48000,
      frame: Math.ceil(start * 30),
      events,
      file,
    });
    groups.push(...group(words, a.meta?.captionTerms));
  }
  const frames = Math.ceil(samples / 1600),
    duration = frames / 30;
  const endStart = duration - 15;
  ensure(
    endStart >= scenes.at(-1).start - 1e-6 && scenes.at(-2).kind === "review",
    "Review must finish before end screen",
  );
  let last = 0;
  const srt = groups
    .map((g, i) => {
      const first = g[0].start,
        end = g.at(-1).end;
      for (const w of g) {
        ensure(
          w.start + 0.002 >= last && w.end > w.start && w.end <= duration,
          "Caption overlap near " + stamp(w.start),
        );
        last = w.end;
      }
      return `${i + 1}\n${stamp(first, true)} --> ${stamp(end, true)}\n${g.map((w) => w.word).join(" ")}\n`;
    })
    .join("\n");
  const data = {
    version: 1,
    frames,
    duration,
    scenes,
    groups,
    chapters: chapters(scenes, duration),
    endStart,
    silences,
    audioRepairs,
    safe: storyboard.safe,
    fonts: brand.fonts,
    profile: {
      palette: brand.config.palette,
      channel: brand.config.channel,
      logo: brand.logo,
    },
    course: source.course.title,
    id: source.id,
    previous: source.previous,
    next: source.next,
  };
  return {
    data,
    track: Buffer.concat(parts, frames * 3200),
    srt,
    transcript: transcript.join("\n\n") + "\n",
  };
}
// Sample motion at 30 fps. Holds share a frame until a cue, word or countdown changes.
export function keys(data) {
  const result = [];
  let prev = "";
  for (let i = 0; i < data.frames; i++) {
    const t = i / 30,
      s = data.scenes.findLast((s) => s.start <= t);
    const g = data.groups.findLast((g) => g[0].start <= t);
    const ev = s.events.findLast((e) => e.time <= t);
    const active = g?.find((w) => t >= w.start && t < w.end);
    const holdEnd = s.turn?.start ?? s.end;
    const turning = s.turn && t >= holdEnd;
    const motion = turning
      ? t < s.turn.titleStart
      : s.layout === "art" || (ev && t - ev.time < 0.34);
    const state = JSON.stringify([
      s.id,
      motion ? i : turning ? "title" : ev?.time,
      g && t < g.at(-1).end + 0.12 ? g[0].start : null,
      active?.start,
      t >= s.speechEnd && t < holdEnd && holdEnd - s.speechEnd >= 3
        ? Math.ceil(holdEnd - t)
        : null,
    ]);
    if (state !== prev) result.push(i);
    prev = state;
  }
  return result;
}
