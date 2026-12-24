import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Piece } from "../../shared/cards";
import { Neighbour } from "./Neighbour";
import { tear, type Box } from "./tear";

type Props = {
  pieces: Piece[];
  /** Places on the card that got through. */
  heard: number[];
  /** Changes when a new reading starts, so the wall is papered over again. */
  reading: string;
  as?: "h1" | "p";
  onPunch?: () => void;
  children?: React.ReactNode;
};

/**
 * Wallpaper with a sentence printed on it. Words that got through tear holes,
 * and through the holes you see the room next door.
 */
export function Wall({ pieces, heard, reading, as: Text = "p", onPunch, children }: Props) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const wall = useRef<HTMLDivElement>(null);
  const [boxes, setBoxes] = useState<Record<number, Box>>({});
  const text = pieces.map((p) => p.text).join(" ");

  useLayoutEffect(() => {
    const measure = () => {
      const frame = wall.current!.getBoundingClientRect();
      const found: Record<number, Box> = {};
      wall.current!.querySelectorAll<HTMLElement>("[data-word]").forEach((el) => {
        const r = el.getBoundingClientRect();
        // The line box is taller than the letters, so trim it to the letters.
        found[Number(el.dataset.word)] = { x: r.x - frame.x, y: r.y - frame.y + r.height * 0.14, w: r.width, h: r.height * 0.76 };
      });
      setBoxes(found);
    };
    measure();
    void document.fonts.ready.then(() => wall.current && measure());
    const watcher = new ResizeObserver(measure);
    watcher.observe(wall.current!);
    return () => watcher.disconnect();
  }, [text]);

  const known = useRef({ reading, count: heard.length });
  useEffect(() => {
    if (known.current.reading === reading && heard.length > known.current.count) onPunch?.();
    known.current = { reading, count: heard.length };
  }, [reading, heard.length, onPunch]);

  const tears = useMemo(
    () => heard.filter((i) => boxes[i]).map((i) => ({ i, ...tear(boxes[i], pieces.find((p) => p.index === i)!.text) })),
    [heard, boxes, pieces],
  );

  return (
    <div className="wall" ref={wall}>
      <Neighbour />
      <svg className="paper" aria-hidden="true">
        <defs>
          <pattern id={`${id}print`} width="132" height="176" patternUnits="userSpaceOnUse">
            <Ear x={0} y={0} />
            <Ear x={66} y={88} flip />
          </pattern>
          <mask id={`${id}holes`} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <rect width="100%" height="100%" fill="#fff" />
            {tears.map((t) => (
              <path key={`${reading}${t.i}`} className="burst" d={t.hole} fill="#000" />
            ))}
          </mask>
        </defs>
        <g mask={`url(#${id}holes)`}>
          <rect width="100%" height="100%" className="paper-base" />
          <rect width="100%" height="100%" fill={`url(#${id}print)`} />
          {tears.map((t) => (
            <g key={`${reading}${t.i}`} className="burst">
              {t.cracks.map((d) => (
                <path key={d} d={d} className="crack" />
              ))}
              <path d={t.paper} className="torn" />
            </g>
          ))}
        </g>
        {tears.map((t) => (
          <g key={`${reading}${t.i}`} className="flecks">
            {t.flecks.map((f, k) => (
              <path
                key={k}
                d={`M${f.x} ${f.y - f.r}l${f.r} ${f.r * 1.6}h${-f.r * 1.8}z`}
                style={{ "--turn": `${f.turn}deg`, "--late": `${k * 25}ms` } as React.CSSProperties}
              />
            ))}
          </g>
        ))}
      </svg>
      <div className="on-wall">
        <Text className="secret">
          {pieces.map((p, k) => (
            <span key={k}>
              {p.index === null ? (
                p.text
              ) : (
                <span data-word={p.index} className={heard.includes(p.index) ? "word through" : "word"}>
                  {p.text}
                </span>
              )}{" "}
            </span>
          ))}
        </Text>
        {children}
      </div>
    </div>
  );
}

/** The wallpaper's motif: an ear in a leafy frame. */
function Ear({ x, y, flip = false }: { x: number; y: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x + 33} ${y + 44})${flip ? " scale(-1 1)" : ""}`} className="motif">
      <path d="M-11 -3C-11 -14 -5 -20 2 -20S14 -14 14 -5C14 3 9 5 7 9S6 14 5 17 0 23 -4 22-9 18-9 15" />
      <path d="M-4 -3C-4 -8 -1 -12 2 -12S8 -9 8 -5 2 -1 2 5" />
      <path d="M0 -40C-6 -33 -6 -30 0 -25 6 -30 6 -33 0 -40ZM0 40C-6 33-6 30 0 26 6 30 6 33 0 40Z" className="leaf" />
      <path d="M-14 -30C-26 -22 -28 -8 -22 2M-14 32C-26 26 -28 16 -23 8M14 -30C26 -22 28 -8 22 2M14 32C26 26 28 16 23 8" />
    </g>
  );
}
