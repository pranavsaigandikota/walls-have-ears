import type { Level } from "./types";

/** Things worth changing between readings. */
export const SETUPS = ["Door shut", "Door open", "Towel under the door", "Music on"] as const;

export const LEVELS: { id: Level; label: string; volume: number }[] = [
  { id: "whisper", label: "Whisper", volume: 0.12 },
  { id: "normal", label: "Normal", volume: 0.45 },
  { id: "loud", label: "Loud", volume: 1 },
];
export const volumeOf = (level: Level) => LEVELS.find((l) => l.id === level)!.volume;

const VERDICTS: [number, string][] = [
  [0, "Not one word made it."],
  [2, "Just crumbs. They'd have nothing to go on."],
  [4, "Enough to make somebody curious."],
  [6, "They'd get the gist."],
  [9, "They heard you."],
  [10, "All of it. Every word."],
];
export const verdict = (score: number) => VERDICTS.find(([most]) => score <= most)![1];
