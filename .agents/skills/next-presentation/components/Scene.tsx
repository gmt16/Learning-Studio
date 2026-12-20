import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";

type Props = { scene: any; data: any; t: number };
const mono = '"JetBrains Mono", monospace';
const fallback = {
  background: "#081B33",
  text: "#f1f5f9",
  surface: "#102c4c",
  mint: "#72e8c4",
  muted: "#a9bed4",
  focus: "#56b4ff",
  warning: "#ffca68",
};
function Unit({
  color,
  step,
  active,
}: {
  color: string;
  step: number;
  active: boolean;
}) {
  return (
    <svg
      width="310"
      height="300"
      viewBox="-160 -166 320 310"
      style={{ filter: active ? "drop-shadow(0 0 24px " + color + "55)" : "" }}
    >
      <path
        d="M-142 47 0 -21 142 47V66L0 134 -142 66Z"
        fill="#061329"
        stroke={color}
        strokeWidth="2"
      />
      <path
        d="M-142 47 0 -21 142 47 0 115Z"
        fill={color}
        fillOpacity=".14"
        stroke={color}
        strokeWidth="3"
      />
      <path
        d="M-112 46 0 -8 112 46 0 100Z"
        fill="none"
        stroke={color}
        opacity=".5"
      />
      <g
        transform="translate(0 -23)"
        stroke={color}
        strokeWidth="3"
        strokeLinejoin="round"
      >
        <path fill="#12406B" d="M-87 -65 0 -108 87 -65V31L0 74 -87 31Z" />
        <path fill={color} fillOpacity=".5" d="M-87 -65 0 -108 87 -65 0 -22Z" />
        <path fill={color} fillOpacity=".18" d="M-87 -65 0 -22V74L-87 31Z" />
        <path fill={color} d="M-35 -65 0 -82 35 -65 0 -48Z" />
        <path d="M20 3 66 -19M20 20 66 -2M20 37 66 15" opacity=".7" />
        <text
          transform="matrix(1,.48,0,1,-67,5)"
          stroke="none"
          fontWeight="700"
          fill="white"
          fontSize="38"
        >
          0{step}
        </text>
      </g>
    </svg>
  );
}
export function Scene({ scene: s, data: d, t }: Props) {
  const p = d.profile?.palette || fallback;
  const ev = s.events.findLast((e: any) => e.time <= t);
  const focus = ev?.focus ?? (s.kind === "practice" ? -1 : 0);
  const u = ev ? Math.min(1, (t - ev.time) * 3) : 1;
  const move = (i: number) => (i === focus ? -14 * (1 - u) ** 3 : 0);
  const practice = s.kind === "practice";
  const color = practice ? p.warning : s.kind === "review" ? p.mint : p.focus;
  const end = s.layout === "end",
    cover = s.layout === "title",
    thumb = s.layout === "thumbnail";
  const lines: string[] = s.lines;
  const comparison = s.layout === "compare";
  const holdEnd = s.turn?.start ?? s.end;
  const pause =
    t >= s.speechEnd && t < holdEnd && holdEnd - s.speechEnd >= 3 && !end;
  const label = s.simulation
    ? "Simulation"
    : practice
      ? "Your turn"
      : s.kind === "review"
        ? "Review"
        : s.kind === "answer"
          ? "Check your prediction"
          : "";
  const line = (text: string, i: number) => (
    <div
      key={i}
      data-fit=""
      style={{
        borderLeft: "6px solid " + (focus === i ? color : "transparent"),
        whiteSpace: "pre",
        fontSize: s.layout === "code" ? 38 : 54,
        lineHeight: 1.45,
        fontWeight: 550,
        background: focus === i ? p.surface : "transparent",
        padding: s.layout === "code" ? "7px 34px" : "18px 34px",
        color: focus === i ? p.text : p.muted,
        transform: "translateX(" + move(i) + "px)",
      }}
    >
      {s.layout !== "code" && (
        <span
          style={{ color, marginRight: 36, fontFamily: mono, fontSize: 38 }}
        >
          0{i + 1}
        </span>
      )}
      {text}
    </div>
  );
  const artwork = s.file && (
    <Img
      src={staticFile(s.file)}
      style={{ maxWidth: 680, maxHeight: 500, objectFit: "contain" }}
    />
  );
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse at 70% 55%, ${p.surface},transparent 75%),${p.background}`,
      }}
    >
      <svg
        width="1920"
        height="1080"
        style={{ position: "absolute", opacity: 0.1 }}
      >
        <defs>
          <pattern
            id="g"
            width="208"
            height="100"
            patternUnits="userSpaceOnUse"
          >
            <path d="M0 0L208 100M208 0L0 100" stroke={p.focus} />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#g)" />
      </svg>
      {!thumb && (
        <div
          style={{
            position: "absolute",
            top: 62,
            left: 112,
            right: 112,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 31,
            fontWeight: 580,
            color: p.muted,
          }}
        >
          <div data-fit="">
            {d.profile?.logo && (
              <Img
                src={staticFile(d.profile.logo)}
                style={{ height: 44, marginRight: 18 }}
              />
            )}
            {d.profile?.channel || d.course}
          </div>
          <div data-fit="" style={{ fontFamily: mono, letterSpacing: 1.6 }}>
            {label && <span style={{ color, marginRight: 56 }}>{label}</span>}
            LESSON <span style={{ color: p.focus }}>{d.id}</span>
          </div>
        </div>
      )}
      {cover || thumb ? (
        <div
          style={{
            position: "absolute",
            top: 200,
            left: 115,
            right: 115,
            height: 620,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ width: thumb ? 1120 : 1080 }}>
            <div
              style={{
                height: 10,
                width: 140,
                background: p.mint,
                marginBottom: 45,
              }}
            />
            {thumb ? (
              lines.map((l, i) => (
                <div
                  data-fit=""
                  key={i}
                  style={{
                    fontSize: 146,
                    letterSpacing: -7,
                    lineHeight: 1.18,
                    fontWeight: 810,
                    color: i ? p.mint : p.text,
                  }}
                >
                  {l}
                </div>
              ))
            ) : (
              <>
                <div
                  data-fit=""
                  style={{
                    fontSize: 88,
                    letterSpacing: -3,
                    fontWeight: 710,
                    lineHeight: 1.19,
                  }}
                >
                  {s.title}
                </div>
                <div
                  data-fit=""
                  style={{ color: p.focus, fontSize: 38, marginTop: 38 }}
                >
                  {lines[0]}
                </div>
              </>
            )}
          </div>
          {artwork || (
            <div style={{ marginRight: 150, transform: "scale(1.95)" }}>
              <Unit color={p.focus} step={1} active />
            </div>
          )}
        </div>
      ) : (
        <>
          <div
            data-fit=""
            style={{
              position: "absolute",
              top: 170,
              left: 112,
              right: 112,
              fontSize: 65,
              letterSpacing: -1.7,
              fontWeight: 690,
              whiteSpace: "nowrap",
            }}
          >
            {s.title}
          </div>
          {end ? (
            <>
              {[d.previous, d.next].map(
                (item, i) =>
                  item && (
                    <div
                      key={i}
                      style={{
                        position: "absolute",
                        top: 758,
                        left: i ? 1048 : 130,
                        width: 742,
                        textAlign: "center",
                        fontSize: 36,
                        color: p.muted,
                        fontWeight: 600,
                      }}
                    >
                      {i ? "Next" : "Previous"}　{item.id}
                    </div>
                  ),
              )}
              {d.guides &&
                ["left", "right"].map((k) => {
                  const [left, top, width, height] = d.safe[k];
                  return (
                    <div
                      key={k}
                      style={{
                        position: "absolute",
                        left,
                        top,
                        width,
                        height,
                        outline: "4px dashed white",
                        background: "#FFFFFF22",
                      }}
                    />
                  );
                })}
            </>
          ) : (
            <div
              style={{
                position: "absolute",
                top: 280,
                left: 120,
                right: 120,
                height: 536,
                display: comparison ? "grid" : "flex",
                gridTemplateColumns: comparison
                  ? `repeat(${lines.length}, minmax(0, 1fr))`
                  : undefined,
                alignContent: "center",
                alignItems: comparison ? "stretch" : "center",
                justifyContent: "center",
              }}
            >
              {s.layout === "flow" || s.layout === "compare" ? (
                lines.map((l, i) => {
                  const on = focus === i;
                  const c = on ? p.mint : s.kind === "review" ? p.focus : color;
                  const parts = l.split(" · ");
                  return (
                    <React.Fragment key={i}>
                      <div
                        style={{
                          minWidth: 0,
                          textAlign: "center",
                          ...(comparison
                            ? {
                                // Share rows so a wrapped value cannot shift its heading.
                                display: "grid",
                                gridRow: "1 / span 3",
                                gridTemplateRows: "subgrid",
                                justifyItems: "center",
                                paddingInline: 18,
                                borderLeft: i
                                  ? "2px solid color-mix(in srgb, " +
                                    p.muted +
                                    " 25%, transparent)"
                                  : undefined,
                              }
                            : {
                                display: "flex",
                                alignItems: "center",
                                flexDirection: "column",
                                justifyContent: "center",
                                flex: 1,
                                transform: "translateY(" + move(i) + "px)",
                              }),
                        }}
                      >
                        {s.layout === "flow" ? (
                          <Unit color={c} step={i + 1} active={on} />
                        ) : (
                          <div
                            style={{
                              color: c,
                              fontFamily: mono,
                              fontSize: 38,
                              borderBottom: "4px solid " + c,
                              paddingBottom: 25,
                              marginBottom: 32,
                              width: 100,
                              textAlign: "center",
                            }}
                          >
                            0{i + 1}
                          </div>
                        )}
                        <div
                          data-fit=""
                          style={{
                            textAlign: "center",
                            width: "98%",
                            textWrap: "balance",
                            fontWeight: 640,
                            fontSize: lines.length > 3 ? 38 : 48,
                            lineHeight: 1.17,
                            color: on ? p.text : p.muted,
                          }}
                        >
                          {parts[0]}
                        </div>
                        {parts[1] && (
                          <div
                            data-fit=""
                            style={{
                              width: "100%",
                              textWrap: "balance",
                              fontSize:
                                comparison && lines.length >= 4 ? 40 : 42,
                              marginTop: 19,
                              fontWeight: 560,
                              color: c,
                            }}
                          >
                            {parts[1]}
                          </div>
                        )}
                      </div>
                      {i < lines.length - 1 && s.layout === "flow" && (
                        <div
                          style={{
                            fontSize: 82,
                            color: focus > i ? p.mint : p.focus,
                          }}
                        >
                          →
                        </div>
                      )}
                    </React.Fragment>
                  );
                })
              ) : (
                <>
                  <div
                    style={{
                      width: artwork ? "55%" : "96%",
                      fontFamily: s.layout === "code" ? mono : undefined,
                    }}
                  >
                    {lines.map(line)}
                  </div>
                  {artwork}
                </>
              )}
            </div>
          )}
        </>
      )}
      {pause && (
        <div
          style={{
            position: "absolute",
            bottom: 115,
            color: p.warning,
            width: "100%",
            textAlign: "center",
            fontSize: 46,
            fontWeight: 600,
          }}
        >
          Think it through　{Math.ceil(holdEnd - t)}
        </div>
      )}
    </AbsoluteFill>
  );
}
