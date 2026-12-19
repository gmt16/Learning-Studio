// studio-v1 with objects ["host"]. Events introduce the hypervisor, VM A and VM B.
window.makeArt = function layers(root, { scene }) {
  const {
    text: tx,
    group: g,
    rect,
    box,
    repeat,
    path,
    materials,
    glow,
  } = visual;
  const { text, warning, focus, mint } = palette;
  const times = [0, 1, 2].map((i) => motion.cue(scene, i));
  root.innerHTML = `<svg width="1920" height="1080"><defs>${materials()}</defs>
  ${tx(1810, 91, "Simulation", 32, warning, 630, "end")}
  ${tx(960, 215, scene.title, 68, text)}
  ${g(960, 696, objects.host({ x: 0, y: 0, active: true, name: "" }), 1.42)}
  <g id="action"></g></svg>`;
  const stage = root.querySelector("#action");
  const workload = (x, name, color, u) =>
    g(
      x,
      470 - 104 * u,
      path("M-88 62V139M88 62V139", color, 2) +
        rect(-147, -68, 312, 139, 15, palette.surface, color, 2) +
        rect(-159, -58, 312, 139, 15, "url(#sv-glass)", color, 3) +
        glow(-116, -22, 19, 0.7) +
        rect(-122, -28, 12, 12, 6, color) +
        tx(0, 0, name, 43, text) +
        tx(0, 54, "Running", 32, color),
      1,
      u,
    );
  return (seconds) => {
    const [layer, a, b] = times.map((at) => motion.progress(seconds, at, 1.1));
    stage.innerHTML =
      workload(771, "VM A", mint, a) +
      workload(1149, "VM B", focus, b) +
      g(
        960,
        628 - 84 * layer,
        box(-361, 0, 658, 62, 64, {
          face: "#104057",
          top: "#2b8396",
          edge: focus,
        }) +
          repeat(16, (i) =>
            path(
              `M${-327 + i * 39} -8h23l23 -13h-23Z`,
              "none",
              0,
              i < 4 + 6 * (a + b) ? mint : palette.surface,
            ),
          ) +
          tx(-27, 45, "Hypervisor", 43, text),
        1,
        layer,
      );
  };
};
