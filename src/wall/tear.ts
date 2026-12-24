export type Box = { x: number; y: number; w: number; h: number };

/** The same word always tears the same way. */
function dice(seed: string) {
  let n = 2166136261;
  for (const c of seed) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return () => {
    n = Math.imul(n ^ (n >>> 15), 2246822507);
    n = Math.imul(n ^ (n >>> 13), 3266489909);
    return ((n ^= n >>> 16) >>> 0) / 4294967296;
  };
}

type Point = [number, number];
const path = (points: Point[]) => `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`;

export type Tear = { hole: string; paper: string; cracks: string[]; flecks: { x: number; y: number; r: number; turn: number }[] };

/** A ragged hole around a word, the torn paper edge around that, and a few cracks. */
export function tear({ x, y, w, h }: Box, seed: string): Tear {
  const roll = dice(seed);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const a = w / 2 + h * 0.2;
  const b = h * 0.66;
  const steps = Math.max(18, Math.round((a + b) / 9));
  const hole: Point[] = [];
  const paper: Point[] = [];
  for (let i = 0; i < steps; i++) {
    const t = ((i + roll() * 0.7) / steps) * Math.PI * 2;
    // A squarish oval, so wide words don't lose their corners.
    const c = Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** 0.62;
    const s = Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** 0.62;
    const jag = 0.93 + roll() * 0.17;
    const rim = h * (0.05 + roll() * 0.13);
    hole.push([cx + c * a * jag, cy + s * b * jag]);
    paper.push([cx + c * (a * jag + rim), cy + s * (b * jag + rim)]);
  }
  const cracks = Array.from({ length: 4 }, (_, i) => {
    const t = (i / 4 + roll() * 0.2 + 0.06) * Math.PI * 2;
    let [px, py] = [cx + Math.cos(t) * a, cy + Math.sin(t) * b];
    let d = `M${px.toFixed(1)} ${py.toFixed(1)}`;
    let lean = t;
    for (let k = 0; k < 3; k++) {
      lean += (roll() - 0.5) * 1.3;
      px += Math.cos(lean) * h * 0.24;
      py += Math.sin(lean) * h * 0.24;
      d += `L${px.toFixed(1)} ${py.toFixed(1)}`;
    }
    return d;
  });
  const flecks = Array.from({ length: 7 }, () => ({
    x: cx + (roll() - 0.5) * 2 * a,
    y: cy + (roll() - 0.2) * b,
    r: h * (0.05 + roll() * 0.08),
    turn: Math.round(roll() * 360),
  }));
  return { hole: path(hole), paper: path(paper), cracks, flecks };
}
