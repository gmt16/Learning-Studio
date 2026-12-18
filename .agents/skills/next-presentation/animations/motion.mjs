// Self-contained so the exact implementation can travel with each opted-in asset.
export function createMotion() {
  const clamp = (x) => Math.max(0, Math.min(1, x));
  function progress(seconds, start, duration = 0.8) {
    if (!(duration > 0) || !Number.isFinite(start))
      throw Error("Invalid motion interval");
    const t = clamp((seconds - start) / duration);
    return t * t * (3 - 2 * t);
  }
  function cue(scene, index) {
    const event = scene.events[index];
    if (!event) throw Error("Missing motion cue " + index + " in " + scene.id);
    return event.time - scene.start;
  }
  const grow = (from, to, u) => from + (to - from) * clamp(u);
  const move = (from, to, u) => from.map((v, i) => grow(v, to[i], u));
  // Walk polyline segments at equal speed per unit of distance.
  function travel(points, u) {
    if (points.length < 2)
      throw Error("Provide a path with at least two points");
    const lengths = points
      .slice(1)
      .map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]));
    let left = clamp(u) * lengths.reduce((a, b) => a + b, 0);
    for (const [i, size] of lengths.entries()) {
      if (size && left <= size)
        return move(points[i], points[i + 1], left / size);
      left -= size;
    }
    return points.at(-1);
  }
  function transfer(points, u, count = 3) {
    return Array.from({ length: count }, (_, i) => {
      const phase = (1 + (count - 1) * 0.24) * clamp(u) - i * 0.24;
      return {
        position: travel(points, phase),
        opacity: clamp(Math.min(phase, 1 - phase) * 8),
      };
    });
  }
  function state(seconds, initial, transitions) {
    return transitions.findLast(([at]) => seconds >= at)?.[1] ?? initial;
  }
  function outage(seconds, failure, recovery) {
    return state(seconds, "online", [
      [failure, "offline"],
      [recovery, "restored"],
    ]);
  }
  function reveal(seconds, start, count, gap = 0.35, duration = 0.45) {
    return Array.from({ length: count }, (_, i) =>
      progress(seconds, start + i * gap, duration),
    );
  }
  function connection(u) {
    return {
      pathLength: 1,
      "stroke-dasharray": 1,
      "stroke-dashoffset": 1 - clamp(u),
    };
  }
  function camera([x, y], zoom, u) {
    return (
      "translate(" +
      x +
      " " +
      y +
      ") scale(" +
      grow(1, zoom, u) +
      ") translate(" +
      -x +
      " " +
      -y +
      ")"
    );
  }
  return {
    cue,
    progress,
    move,
    grow,
    travel,
    transfer,
    state,
    outage,
    reveal,
    connection,
    camera,
  };
}
