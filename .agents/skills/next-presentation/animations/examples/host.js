// Course object for a studio-v1 animation.
function makeObject({ x, y, name, active }) {
  const {
    group: g,
    box,
    rect: r,
    repeat,
    shadow,
    glow,
    path: p,
    text: tx,
  } = visual;
  const color = active ? palette.mint : palette.muted;
  const bay = (i) =>
    g(
      -237 + 82 * i,
      17,
      r(0, 0, 73, 64, 5, "#091e32", "#8dabbc", 2) +
        repeat(6, (j) => r(10 + j * 9, 7, 4, 33, 2, "#34536a")) +
        r(8, 47, 39, 6, 2, "#56849c") +
        r(53, 47, 10, 6, 2, color) +
        glow(58, 50, 16, active ? 0.63 : 0),
    );
  return g(
    x,
    y,
    shadow(0, 108, 710, 99) +
      box(-261, 0, 464, 100, 64) +
      r(-252, 8, 447, 82, 6, "#102736") +
      repeat(4, bay) +
      p("M132 35a21 21 0 1 0 22 0M143 26v23", color, 5) +
      tx(-20, 164, name, 44, palette.text),
  );
}
