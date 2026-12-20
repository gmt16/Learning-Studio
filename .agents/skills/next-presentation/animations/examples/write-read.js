// studio-v1, objects []. The cues identify the write and the subsequent read.
window.makeArt = function writeRead(root, { scene }) {
  const { group, path, box, text, materials, clamp } = visual;
  const { warning, mint, muted } = palette;
  const [outbound, inbound] = scene.motion.cues;
  const write = motion.cue(scene, outbound);
  // Leave the received file visible before starting the return, even for
  // closely spoken verbs. Keep enough speech after the cues for both trips.
  const read = Math.max(motion.cue(scene, inbound), write + 1.2);
  const shelf = box(-174, 0, 330, 98, 28);
  const file =
    path("M-58 0V-145H18L58 -105V0Z", warning, 5, "url(#sv-glass)") +
    path("M18 -145V-105H58M-32 -72H32M-32 -42H18", warning, 6);
  root.innerHTML = `<svg width="1920" height="1080"><defs>${materials()}</defs>
    ${text(1810, 91, "Simulation", 32, warning, 630, "end")}
    ${text(960, 215, scene.title, 68, palette.text)}
    ${group(330, 548, shelf + text(0, 63, "Client", 44, palette.text))}
    ${group(1590, 548, shelf + text(0, 63, "Storage", 44, palette.text))}
    ${path("M530 451H1390M530 601H1390", muted, 4)}
    <g id="action"></g></svg>`;
  const stage = root.querySelector("#action");
  function leg(progress, reverse) {
    if (!progress) return "";
    const y = reverse ? 601 : 451;
    const color = reverse ? mint : warning;
    const origin = reverse ? 1390 : 530;
    const x = motion.grow(origin, reverse ? 530 : 1390, progress);
    const payload = box(-26, -15, 42, 36, 13, {
      face: color,
      edge: color,
      top: palette.text,
    });
    return (
      text(
        960,
        reverse ? 684 : 398,
        reverse ? "Read back" : "Write",
        44,
        color,
      ) +
      path("M" + origin + " " + y + "H" + x, color, 7) +
      path(
        reverse ? "M558 580L530 601L558 622" : "M1362 430L1390 451L1362 472",
        color,
        6,
      ) +
      group(x, y, payload, 1, clamp((1 - progress) * 15))
    );
  }
  return (seconds) => {
    const sent = motion.progress(seconds, write, 1.05);
    const returned = motion.progress(seconds, read, 1.2);
    stage.innerHTML =
      leg(sent, false) +
      group(1590, 520, file, 1, motion.progress(seconds, write + 0.98, 0.18)) +
      leg(returned, true) +
      group(330, 520, file, 1, motion.progress(seconds, read + 1.13, 0.18)) +
      (returned === 1 ? text(330, 736, "Read complete", 38, mint) : "");
  };
};
