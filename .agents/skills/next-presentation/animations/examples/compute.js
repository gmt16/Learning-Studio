// In the animation catalog entry set visual to studio-v1 and objects to ["host"].
window.makeArt = function compute(root, { scene }) {
  const {
    text: tx,
    group: g,
    rect: r,
    path: p,
    arc,
    cylinder,
    shadow,
    materials,
  } = visual;
  const { text, mint, focus, warning } = palette;
  // One cue moves the VM. With two cues, copy memory before handing off execution.
  const start = motion.cue(scene, 0);
  const handoff = scene.events.length > 1 ? motion.cue(scene, 1) : start;
  root.innerHTML = `<svg width="1920" height="1080"><defs>${materials()}</defs>
 ${tx(1810, 91, "Simulation", 32, warning, 630, "end")}
 ${tx(960, 215, scene.title, 68, text)}
 ${p("M400 564H262V733H1658V564H1520", focus, 5)}
 ${shadow(960, 803, 650, 87)}
 ${visual.repeat(3, (i) =>
   g(
     960,
     725 - i * 39,
     cylinder(0, 0, 364, 36, 26, "url(#sv-side)", "#376075", focus) +
       r(-19, 38, 38, 6, 3, mint) +
       visual.glow(0, 42, 16, 0.7),
   ),
 )}
 ${tx(960, 849, "Shared datastore", 42, text)}
 ${handoff > start ? p("M655 521H1265l-19 -14M1265 521l-19 14", focus, 4) : ""}
 <g id="action"></g></svg>`;
  const stage = root.querySelector("#action");
  return (seconds) => {
    const u = motion.progress(seconds, handoff, 1.65);
    const stream =
      handoff > start
        ? visual
            .packets(
              (t) => [655 + 610 * t, 521],
              motion.progress(seconds, start, handoff - start),
              12,
            )
            .map(({ point: [x, y], opacity }) =>
              g(
                x,
                y,
                visual.glow(0, 0, 25) +
                  visual.box(-14, -8, 21, 17, 8, { face: mint }),
                1,
                opacity,
              ),
            )
            .join("")
        : "";
    const [x, y] = arc([400, 388], [1520, 388], 70, u);
    stage.innerHTML =
      stream +
      objects.host({ x: 400, y: 492, name: "Host A", active: u < 1 }) +
      objects.host({ x: 1520, y: 492, name: "Host B", active: u === 1 }) +
      g(
        x,
        y,
        r(-142, -55, 300, 105, 20, "#235770", mint, 2) +
          r(-155, -44, 300, 105, 20, "url(#sv-glass)", mint, 3) +
          p("M-105 -12l34 21 -34 21Z", mint, 2, mint) +
          tx(12, 26, "VM", 50, text),
      );
  };
};
