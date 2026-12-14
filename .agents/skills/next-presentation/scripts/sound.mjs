// Mono signed 16-bit PCM. Operate on decoded copies only, before music or effects.
const rate = 48000;
const step = rate / 200; // 5 ms

// Fraction of energy in the two partials of a short electronic chirp. Require
// both to persist, not just a high peak in a vowel or a single sustained note.
function dualTone(track, offset) {
  const size = step * 4;
  let energy = 0;
  for (let i = 0; i < size; i++)
    energy += track.readInt16LE(2 * (offset + i)) ** 2;
  if (energy < size * (32768 * 10 ** (-33 / 20)) ** 2) return false;
  function fraction(hz) {
    let real = 0,
      imag = 0;
    for (let i = 0; i < size; i++) {
      const angle = (2 * Math.PI * hz * i) / rate;
      const sample = track.readInt16LE(2 * (offset + i));
      real += sample * Math.cos(angle);
      imag += sample * Math.sin(angle);
    }
    return (2 * (real * real + imag * imag)) / (size * energy);
  }
  const low = fraction(660),
    high = fraction(1320);
  return low > 0.09 && high > 0.25 && low + high > 0.56;
}

export function cleanBeeps(track, enabled = true) {
  const spans = [];
  if (!enabled) return { track, spans };
  const limit = step * (32768 * 10 ** (-45 / 20)) ** 2;
  let quiet = 0,
    onset;
  for (let i = 0; i + step <= track.length / 2; i += step) {
    let power = 0;
    for (let j = i; j < i + step; j++) power += track.readInt16LE(2 * j) ** 2;
    if (power > limit) {
      if (quiet >= 6) onset = i;
      quiet = 0;
      continue;
    }
    // Only an isolated 70–105 ms burst with room for fades on both sides.
    if (++quiet !== 4 || onset === undefined) continue;
    const start = onset,
      end = i - 3 * step;
    onset = undefined;
    if (end - start < 14 * step || end - start > 21 * step) continue;
    if (dualTone(track, start + step) && dualTone(track, start + 5 * step))
      spans.push({
        start: (start - 5 * step) / rate,
        end: (end + 3 * step) / rate,
      });
  }
  if (!spans.length) return { track, spans };
  const copy = Buffer.from(track);
  for (const span of spans) {
    const start = Math.round(span.start * rate),
      end = Math.round(span.end * rate);
    for (let i = start; i < end; i++) {
      const gain = Math.max(0, 1 - Math.min(i - start, end - i - 1) / step);
      copy.writeInt16LE(Math.round(track.readInt16LE(2 * i) * gain), 2 * i);
    }
  }
  return { track: copy, spans };
}

// Deterministic filtered noise with a soft flick and a longer paper sweep.
// Keep the rest of the title hold silent. No pitch, music file or API call.
export function pageTurn(silent) {
  const audio = Buffer.alloc(33 * 1600 * 2); // 1.1 s at 30 fps
  if (silent) return audio;
  let seed = 47,
    fast = 0,
    slow = 0;
  for (let i = 0; i < 0.38 * rate; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2 ** 31 - 1;
    fast += (noise - fast) * (0.42 - t * 0.75);
    slow += (noise - slow) * 0.065;
    const flick = 0.42 * Math.exp(-(((t - 0.07) / 0.017) ** 2));
    const sweep = Math.sin((Math.PI * t) / 0.38) ** 3;
    audio.writeInt16LE(
      Math.round(1750 * (fast - slow) * (flick + sweep)),
      i * 2,
    );
  }
  return audio;
}
