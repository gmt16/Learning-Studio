import React, { useState, useLayoutEffect, useRef } from "react";
import {
  AbsoluteFill,
  Composition,
  registerRoot,
  useCurrentFrame,
  staticFile,
  delayRender,
  continueRender,
  cancelRender,
} from "remotion";
import { Scene } from "./Scene";
type Word = { word: string; start: number; end: number };
type Data = {
  frames: number;
  groups: Word[][];
  fonts: string[];
  art?: string;
  scenes: any[];
  profile: any;
  course: string;
  id: string;
};
function Art({ scene, time, lesson }: { scene: any; time: number; lesson: string }) {
  const name = scene.file;
  const ref = useRef<HTMLDivElement>(null);
  const render = useRef<((t: number) => void) | null>(null);
  const [handle] = useState(() => delayRender("Course art"));
  const now = useRef(time);
  now.current = time;
  useLayoutEffect(() => {
    const script = document.createElement("script");
    script.src = staticFile(name);
    script.onload = () => {
      try {
        render.current = ((window as any).makeArt || (window as any).makeTech)(
          ref.current,
          { scene, lesson },
        );
        render.current!(now.current);
        continueRender(handle);
      } catch (e) {
        cancelRender(e as Error);
      }
    };
    script.onerror = () => cancelRender(Error("Missing course art"));
    document.head.appendChild(script);
    return () => script.remove();
  }, [name, handle]);
  useLayoutEffect(() => {
    render.current?.(time);
  }, [time]);
  return <AbsoluteFill ref={ref} />;
}
function PageTurn({
  turn,
  progress,
  palette: p,
}: {
  turn: { title: string; number: number };
  progress: number;
  palette: Record<string, string>;
}) {
  // Uncover a stationary page from the right, then hold the heading still.
  const u = Math.min(1, progress);
  const x = 2140 - 2500 * u * u * (3 - 2 * u);
  const title = Array.from(turn.title);
  const sheet = "M-96 -118 H34 L96 -56 V118 H-96 Z";
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          clipPath: `polygon(${x + 180}px 0, 100% 0, 100% 100%, ${x}px 100%)`,
          background: `radial-gradient(ellipse at 20% 50%, ${p.surface}, transparent 72%), ${p.background}`,
          justifyContent: "center",
        }}
      >
        <svg width="1920" height="1080" style={{ position: "absolute" }}>
          <defs>
            <pattern
              id="grid-turn"
              width="208"
              height="100"
              patternUnits="userSpaceOnUse"
            >
              <path d="M0 0L208 100M208 0L0 100" stroke={p.focus} />
            </pattern>
          </defs>
          <rect
            width="100%"
            height="100%"
            fill="url(#grid-turn)"
            opacity=".1"
          />
          <g
            transform="translate(270 528)"
            stroke={p.focus}
            strokeWidth="3"
            strokeLinejoin="round"
          >
            <path
              d={sheet}
              transform="translate(-32 24)"
              fill={p.background}
              opacity=".5"
            />
            <path d={sheet} transform="translate(-16 12)" fill={p.background} />
            <path d={sheet} fill={p.surface} stroke={p.mint} />
            <path d="M34 -118 V-56 H96 Z" fill={p.mint} stroke={p.mint} />
            <text
              y="45"
              textAnchor="middle"
              fontFamily='"JetBrains Mono", monospace'
              fontSize={turn.number < 100 ? 94 : 62}
              fontWeight="700"
              fill={p.mint}
              stroke="none"
            >
              {String(turn.number).padStart(2, "0")}
            </text>
          </g>
        </svg>
        <div
          data-fit=""
          style={{
            margin: "0 128px 0 450px",
            fontSize: title.length <= 32 ? 88 : title.length <= 54 ? 72 : 54,
            lineHeight: 1.18,
            fontWeight: 710,
            letterSpacing: "-.03em",
            textWrap: "balance",
            overflowWrap: "anywhere",
          }}
        >
          {title.length > 90
            ? title.slice(0, 89).join("").trimEnd() + "…"
            : turn.title}
        </div>
      </AbsoluteFill>
      <div
        style={{
          position: "absolute",
          left: x - 160,
          width: 162,
          height: "100%",
          transformOrigin: "bottom",
          transform: `matrix(1, 0, ${-180 / 1080}, 1, 0, 0)`,
          background: `linear-gradient(90deg, ${p.background}, ${p.surface} 50%, ${p.focus} 93%, ${p.mint})`,
          boxShadow: "-24px 0 42px #0005",
        }}
      />
    </AbsoluteFill>
  );
}
function Lesson({ data }: { data: Data }) {
  const t = useCurrentFrame() / 30;
  const [ready, setReady] = useState(false);
  const [handle] = useState(() => delayRender("Typography"));
  useLayoutEffect(() => {
    Promise.all(
      data.fonts.map(async (file, i) => {
        const font = new FontFace(
          i ? "JetBrains Mono" : "Inter",
          `url("${staticFile(file)}")`,
          { weight: "100 900" },
        );
        document.fonts.add(await font.load());
      }),
    )
      .then(() => setReady(true))
      .catch(cancelRender);
  }, [handle]);
  useLayoutEffect(() => {
    if (!ready) return;
    for (const el of document.querySelectorAll<HTMLElement>("[data-fit]")) {
      const r = el.getBoundingClientRect();
      if (
        r.left < 80 ||
        r.right > 1840 ||
        r.bottom > 999 ||
        r.top < 38 ||
        el.scrollWidth > el.clientWidth + 2 ||
        r.top + el.scrollHeight > 999 ||
        el.scrollHeight >
          el.clientHeight +
            Math.max(
              15,
              Math.ceil(parseFloat(getComputedStyle(el).fontSize) * 0.15),
            )
      ) {
        cancelRender(
          Error(
            "Text outside safe area: " +
              el.innerText.slice(0, 70) +
              " " +
              [
                r.left,
                r.top,
                r.right,
                r.bottom,
                el.scrollWidth,
                el.clientWidth,
                el.scrollHeight,
                el.clientHeight,
              ].join("/"),
          ),
        );
        return;
      }
    }
    continueRender(handle);
  }, [ready, t]);
  const scene = data.scenes.findLast((s) => s.start <= t);
  const words = data.groups.findLast((g) => t >= g[0].start);
  const p = data.profile?.palette;
  return (
    <AbsoluteFill
      style={{
        background: p?.background || "#081B33",
        fontFamily: "Inter, Arial, sans-serif",
        color: p?.text || "white",
      }}
    >
      {scene?.layout === "art" ? (
        <Art key={scene.id} scene={scene} lesson={data.id} time={t - scene.start} />
      ) : (
        <Scene {...{ scene, data, t }} />
      )}
      {scene?.layout === "art" && data.course && (
        <div
          style={{
            position: "absolute",
            left: 108,
            top: 62,
            fontSize: 30,
            fontWeight: 600,
          }}
        >
          {data.course}　 /　{data.id}
        </div>
      )}
      {scene?.turn && t >= scene.turn.start && t < scene.end && (
        <PageTurn
          turn={scene.turn}
          progress={
            (t - scene.turn.start) / (scene.turn.titleStart - scene.turn.start)
          }
          palette={p}
        />
      )}
      {words && t < words.at(-1)!.end + 0.12 && (
        <div
          style={{
            position: "absolute",
            top: 880,
            height: 103,
            width: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            data-fit=""
            style={{
              display: "flex",
              borderRadius: 22,
              padding: "12px 23px",
              background: "#030e1cef",
              fontSize: 48,
              fontWeight: 600,
              lineHeight: 1.36,
              letterSpacing: -0.9,
              whiteSpace: "nowrap",
            }}
          >
            {words.map((w, i) => {
              const active = t >= w.start && t < w.end;
              return (
                <span
                  key={i}
                  style={{
                    padding: "0 .148em",
                    borderRadius: 11,
                    background: active ? p?.mint || "#75ebcc" : undefined,
                    color: active ? "#061d35" : "white",
                  }}
                >
                  {w.word}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
}
registerRoot(() => (
  <Composition
    id="Lesson"
    component={Lesson as React.FC<any>}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={30}
    calculateMetadata={({ props }) => ({
      durationInFrames: (props.data as Data).frames,
    })}
  />
));
