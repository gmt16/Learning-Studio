// A course object. Coordinates are relative to the host center.
function makeObject(x, y, name, active) {
  const stroke = active ? palette.mint : palette.muted;
  return `<g transform="translate(${x} ${y})">
    <rect x="-236" y="-73" width="472" height="146" rx="26" fill="${palette.surface}" stroke="${stroke}" stroke-width="4"/>
    ${[-28, 14]
      .map(
        (
          top,
        ) => `<rect x="-191" y="${top}" width="81" height="25" rx="6" fill="${stroke}"/>
      <circle cx="-172" cy="${top + 12}" r="6" fill="${palette.background}"/>`,
      )
      .join("")}
    <text x="52" y="18" font-size="48" fill="${palette.text}">${name}</text>
  </g>`;
}
