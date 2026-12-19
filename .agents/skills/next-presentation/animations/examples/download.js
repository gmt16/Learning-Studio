// studio-v1 with objects []. Events mark the start and completion of a download.
window.makeArt = function download(root, { scene }) {
  const {
    text: tx,
    group: g,
    path,
    box,
    shadow,
    clip,
    packets,
    materials,
    glow,
    clamp,
  } = visual;
  const { text, warning, muted, focus, mint } = palette;
  const start = motion.cue(scene, 0),
    duration = motion.cue(scene, 1) - start;
  const outline = "M-94 -112H29L94 -47V112H-94Z";
  const file =
    path(outline, focus, 3, "url(#sv-glass)") +
    path("M29 -111V-47H93", focus, 4, focus) +
    path("M-56 -9H54M-56 22H54M-56 53H4", text, 10);
  const base = shadow(0, 153, 342, 58) + box(-152, 129, 269, 25, 39);
  root.innerHTML = `<svg width="1920" height="1080"><defs>${materials()}</defs>
   ${tx(1810, 91, "Simulation", 32, warning, 630, "end")}
   ${tx(960, 215, scene.title, 68, text)}
   ${g(377, 510, base + file + tx(0, 243, "Source file", 46, text))}
   ${g(1543, 510, base + path(outline, muted, 2))}
   ${path("M527 510H1393l-22 -18M1393 510l-22 18", focus, 5)}
   <g id="action"></g></svg>`;
  const stage = root.querySelector("#action");
  return (seconds) => {
    const u = motion.progress(seconds, start, duration);
    const train = packets((t) => [536 + 844 * t, 510], u, 13, 0.75);
    const flow = train
      .map(({ point: [x, y], opacity }) =>
        g(
          x,
          y,
          glow(0, 0, 42, 0.58) +
            box(-20, -10, 31, 25, 11, {
              face: warning,
              side: "#b27330",
              top: "#ffe7b0",
            }),
          1,
          opacity,
        ),
      )
      .join("");
    // With 13 packets and 75% overlap the first arrival is one quarter of the way through.
    const received = clamp((u - 0.25) / 0.75);
    const edge = 116 - 232 * received;
    const target =
      clip("received", -99, edge, 198, 232 * received, file) +
      (received > 0 && received < 1
        ? path(`M-112 ${edge}h224`, warning, 5)
        : "") +
      tx(
        0,
        243,
        u === 1 ? "Download complete" : u > 0 ? "Downloading" : "Destination",
        46,
        u === 1 ? mint : text,
      );
    stage.innerHTML = flow + g(1543, 510, target);
  };
};
