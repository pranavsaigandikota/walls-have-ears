/**
 * The secrets people read out. Stars mark the ten words that count.
 * They are picked so that hearing one tells you little about the next:
 * if a word shows up on the other side, it had to come through the wall.
 */
const written = [
  ["waffles", "I told *Grandma* the *purple* *lamp* was *broken*, but I *traded* it for *eleven* *frozen* *waffles* and a *borrowed* *canoe*."],
  ["pigeons", "I wear your *yellow* *slippers* on the *balcony* every *Thursday* and *teach* *pigeons* to *steal* *garlic* from the *neighbor's* *window*."],
  ["casserole", "The *casserole* you *loved* was *cat* *food*, *ketchup* and *crushed* *pretzels*, and I *served* it to your *boss* *twice*."],
  ["accordion", "I *failed* my *driving* *test* by *parking* on a *wedding* *cake*, then *blamed* the *accordion* *player's* *horse*."],
  ["cheese", "My *gym* *bag* is *full* of *cheese*, and I *nap* in the *library* *basement* behind the *Swedish* *cookbook* *shelf*."],
  ["trampoline", "I *sold* your *guitar* to a *magician* and *bought* a *used* *trampoline*, which is *hidden* under the *blue* *kitchen* *rug*."],
] as const;

/** One printed word. `index` is its place among the ten that count, or null for filler. */
export type Piece = { text: string; index: number | null };
export type Card = { id: string; text: string; pieces: Piece[]; words: string[] };

export const COUNTED = 10;

function parse(id: string, marked: string): Card {
  const words: string[] = [];
  const pieces = marked.split(" ").map((raw): Piece => {
    const hit = raw.match(/^\*(.+)\*([.,]?)$/);
    if (!hit) return { text: raw, index: null };
    words.push(hit[1]);
    return { text: hit[1] + hit[2], index: words.length - 1 };
  });
  return { id, text: pieces.map((p) => p.text).join(" "), pieces, words };
}

export const CARDS: Card[] = written.map(([id, marked]) => parse(id, marked));
export const cardById = (id: string) => CARDS.find((c) => c.id === id);
