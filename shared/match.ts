const NUMBERS: Record<string, string> = { "11": "eleven", "2": "two", "2x": "twice" };

/** Makes "Neighbor's," and "neighbors" the same word. */
export function plain(word: string): string {
  const w = word.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
  return NUMBERS[w] ?? w;
}

const stem = (w: string) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w);

/** True when `a` becomes `b` with one letter added, dropped or changed. */
function oneLetterApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const restA = a.slice(i);
  const restB = b.slice(i);
  return restA.slice(1) === restB || restA === restB.slice(1) || restA.slice(1) === restB.slice(1);
}

/** Close enough that a person would say the word was heard. Short words must match exactly. */
export function sameWord(heard: string, printed: string): boolean {
  const a = stem(plain(heard));
  const b = stem(plain(printed));
  if (!a || !b) return false;
  return a === b || (a.length >= 6 && b.length >= 6 && oneLetterApart(a, b));
}

/** Which of the card's words appear in what was heard. Everything else is ignored. */
export function wordsHeard(heard: string[], printed: string[]): number[] {
  return printed.flatMap((p, i) => (heard.some((h) => sameWord(h, p)) ? [i] : []));
}
