// Conceptual migration, with one event at the narrated transfer.
window.makeArt = (root, { scene }) => {
  const start = motion.cue(scene, 0);
  const p = palette;
  const width = 1060;
  root.innerHTML = `<svg width="1920" height="1080" font-weight="600" text-anchor="middle">
    <defs>
      <linearGradient id="store" x2="0" y2="1">
        <stop stop-color="${p.surface}"/><stop offset="1" stop-color="${p.background}"/>
      </linearGradient>
    </defs>
    <text x="1800" y="94" text-anchor="end" font-size="32" fill="${p.warning}">Simulation</text>
    <text x="960" y="202" font-size="72" fill="${p.text}">Only the compute host changes</text>
    <path d="M430 336H1490" fill="none" stroke="${p.focus}" stroke-width="5" stroke-dasharray="12 14"/>
    <path d="M430 562V740H1490V562" fill="none" stroke="${p.muted}" stroke-width="5"/>
    <path d="M656 691V779a304 32 0 0 0 608 0V691" stroke="${p.focus}" stroke-width="4" fill="url(#store)"/>
    <ellipse cx="960" cy="691" rx="304" ry="32" fill="${p.surface}" stroke="${p.focus}" stroke-width="4"/>
    <text x="960" y="776" font-size="43" fill="${p.text}">Shared datastore</text>
    <g id="hosts"></g>
    <g id="vm">
      <rect x="-123" y="-51" width="246" height="102" rx="22" fill="${p.mint}"/>
      <path d="M-88 -20L-52 0L-88 20Z" fill="${p.background}"/>
      <text x="23" y="17" font-size="51" fill="${p.background}">VM</text>
    </g>
  </svg>`;
  const vm = root.querySelector("#vm");
  const hosts = root.querySelector("#hosts");
  return (seconds) => {
    const u = motion.progress(seconds, start, 1.45);
    vm.setAttribute(
      "transform",
      "translate(" + motion.grow(430, 430 + width, u) + " 336)",
    );
    hosts.innerHTML =
      objects.host(430, 508, "Host A", u < 1) +
      objects.host(1490, 508, "Host B", u === 1);
  };
};
