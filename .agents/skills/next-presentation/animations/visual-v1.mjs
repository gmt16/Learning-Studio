// Frozen v1 API. Publish future incompatible geometry under a new version.
export function createVisual() {
  // Self-contained for offline bundling. All coordinates are in diagram space.
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const mix = (a, b, u) => a + (b - a) * clamp(u);
  const easeIn = (u) => clamp(u) ** 3;
  const easeOut = (u) => 1 - (1 - clamp(u)) ** 3;
  const easeInOut = (u) =>
    clamp(u) ** 3 * (10 + clamp(u) * (-15 + 6 * clamp(u)));
  const stagger = (u, i, count, overlap = 0.45) =>
    clamp(u * (1 + (count - 1) * (1 - overlap)) - i * (1 - overlap));
  const escape = (value) =>
    String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const group = (x, y, body, scale = 1, opacity = 1) =>
    `<g transform="translate(${x} ${y}) scale(${scale})" opacity="${clamp(opacity)}">${body}</g>`;
  const rect = (x, y, w, h, r, fill, stroke = "none", width = 1) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
  const ellipse = (x, y, rx, ry, fill, stroke = "none", width = 1) =>
    `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
  const path = (d, stroke, width = 2, fill = "none") =>
    `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const text = (
    x,
    y,
    s,
    size,
    color,
    weight = 600,
    anchor = "middle",
    mono = false,
  ) =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}" font-family="${mono ? "JetBrains Mono" : "Inter"}, sans-serif" letter-spacing="${mono ? 1 : -0.6}">${escape(s)}</text>`;
  const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
  function gradient(id, colors, axis = "y") {
    const radial = axis === "radial",
      tag = radial ? "radialGradient" : "linearGradient";
    const stops = colors
      .map((c, i) => {
        const [fill, opacity = 1] = Array.isArray(c) ? c : [c];
        return `<stop offset="${i / (colors.length - 1)}" stop-color="${fill}" stop-opacity="${opacity}"/>`;
      })
      .join("");
    return `<${tag} id="${id}" ${radial ? "" : `x2="${axis === "x" ? 1 : 0}" y2="${axis === "x" ? 0 : 1}"`}>${stops}</${tag}>`;
  }
  function materials() {
    return (
      gradient("sv-steel", ["#8dacbc", "#436378", "#263f55", "#4d7588"]) +
      gradient("sv-lid", ["#a9c7d2", "#5b849b", "#87adbf"], "x") +
      gradient("sv-side", ["#345465", "#152e42"]) +
      gradient("sv-glass", [
        ["#80e6ff", 0.36],
        ["#154b67", 0.9],
        ["#072b44", 0.95],
      ]) +
      gradient(
        "sv-shade",
        [
          ["#010d1f", 0.88],
          ["#010d1f", 0.48],
          ["#010d1f", 0],
        ],
        "radial",
      ) +
      gradient(
        "sv-light",
        [
          ["#deffff", 0.88],
          ["#88ffef", 0.35],
          ["#63fbd0", 0],
        ],
        "radial",
      )
    );
  }
  const shadow = (x, y, w, h, a = 1) =>
    group(x, y, ellipse(0, 0, w / 2, h / 2, "url(#sv-shade)"), 1, a);
  const glow = (x, y, r, level = 1) =>
    group(x, y, ellipse(0, 0, r, r, "url(#sv-light)"), 1, level);
  const project = ([x, y], z, slope = 0.55) => [x + z, y - z * slope];
  function box(
    x,
    y,
    w,
    h,
    d,
    {
      face = "url(#sv-steel)",
      top = "url(#sv-lid)",
      side = "url(#sv-side)",
      edge = "#b1dbe8",
      slope = 0.55,
    } = {},
  ) {
    const [X, Y] = project([x, y], d, slope);
    return (
      path(`M${x} ${y}L${X} ${Y}h${w}L${x + w} ${y}Z`, edge, 1.5, top) +
      path(
        `M${x + w} ${y}L${X + w} ${Y}v${h}L${x + w} ${y + h}Z`,
        edge,
        1.5,
        side,
      ) +
      rect(x, y, w, h, 2, face, edge, 1.5)
    );
  }
  const cylinder = (x, y, w, h, ry, front, top, edge) =>
    path(
      `M${x - w / 2} ${y}v${h}a${w / 2} ${ry} 0 0 0 ${w} 0v${-h}`,
      edge,
      2,
      front,
    ) + ellipse(x, y, w / 2, ry, top, edge, 2);
  const clip = (id, x, y, w, h, body) =>
    `<clipPath id="${id}">${rect(x, y, w, h, 0, "white")}</clipPath><g clip-path="url(#${id})">${body}</g>`;
  function bezier(a, b, c, d, u) {
    const t = clamp(u),
      s = 1 - t;
    return a.map(
      (v, i) =>
        s * s * s * v +
        3 * s * s * t * b[i] +
        3 * s * t * t * c[i] +
        t * t * t * d[i],
    );
  }
  const arc = ([x, y], [X, Y], lift, u) => [
    mix(x, X, u),
    mix(y, Y, u) - 4 * lift * clamp(u) * (1 - clamp(u)),
  ];
  const packets = (curve, u, count, overlap = 0.8) =>
    Array.from({ length: count }, (_, i) => {
      const t = stagger(u, i, count, overlap);
      return { t, point: curve(t), opacity: clamp(Math.min(t, 1 - t) * 14) };
    });
  const pan = ([x, y], zoom, u, depth = 1) =>
    `translate(${x * clamp(u) * depth} ${y * clamp(u) * depth}) scale(${mix(1, zoom, u)})`;
  return {
    clamp,
    mix,
    easeIn,
    easeOut,
    easeInOut,
    stagger,
    escape,
    group,
    rect,
    ellipse,
    path,
    text,
    repeat,
    gradient,
    materials,
    shadow,
    glow,
    project,
    box,
    cylinder,
    clip,
    bezier,
    arc,
    packets,
    pan,
  };
}
