import { ensure } from "../../next-lesson/scripts/io.mjs";

// Alignment emits one word per non-whitespace span, including attached punctuation.
export function anchorIndices(block, events) {
  const words = [...block.display.matchAll(/\S+/gu)];
  let previous = -1;
  return events.map(({ anchor, occurrence = 1 }) => {
    const pattern = new RegExp(
      "(?<![\\p{L}\\d])" + RegExp.escape(anchor) + "(?![\\p{L}\\d])",
      "giu",
    );
    const match = [...block.display.matchAll(pattern)][occurrence - 1];
    ensure(match, "Missing anchor " + block.id + " / " + anchor);
    const index = words.findIndex(
      (w) => w.index <= match.index && match.index < w.index + w[0].length,
    );
    ensure(index >= 0, "Missing anchor " + block.id + " / " + anchor);
    ensure(index >= previous, "Anchor order " + block.id);
    previous = index;
    return index;
  });
}

export function timedEvents(block, events, words) {
  return anchorIndices(block, events).map((index, i) => {
    ensure(
      Number.isFinite(words[index]?.start),
      "Missing anchor timing " + block.id,
    );
    return { ...events[i], time: words[index].start };
  });
}
