import { describe, expect, it } from "vitest";
import { CARDS, COUNTED } from "../shared/cards";
import { sameWord, wordsHeard } from "../shared/match";

describe("cards", () => {
  it("each has ten counted words and no leftover stars", () => {
    for (const c of CARDS) {
      expect(c.words, c.id).toHaveLength(COUNTED);
      expect(c.text).not.toContain("*");
    }
  });

  it("no counted word can be mistaken for another on the same card", () => {
    for (const c of CARDS)
      c.words.forEach((w, i) => expect(wordsHeard([w], c.words), `${c.id}: ${w}`).toEqual([i]));
  });

  it("filler words never score", () => {
    for (const c of CARDS) {
      const filler = c.pieces.filter((p) => p.index === null).map((p) => p.text);
      expect(wordsHeard(filler, c.words), c.id).toEqual([]);
    }
  });

  it("no card gives away words from a different card", () => {
    for (const a of CARDS) for (const b of CARDS) if (a !== b) expect(wordsHeard(a.words, b.words), `${a.id}/${b.id}`).toEqual([]);
  });
});

describe("matching", () => {
  it("ignores case, punctuation, possessives and plurals", () => {
    expect(sameWord("Grandma,", "Grandma")).toBe(true);
    expect(sameWord("neighbors", "neighbor's")).toBe(true);
    expect(sameWord("waffle", "waffles")).toBe(true);
    expect(sameWord("11", "eleven")).toBe(true);
  });

  it("does not stretch to words that only sound a bit alike", () => {
    expect(sameWord("damp", "lamp")).toBe(false);
    expect(sameWord("rag", "rug")).toBe(false);
    expect(sameWord("parked", "parking")).toBe(false);
    expect(sameWord("", "rug")).toBe(false);
  });

  it("scores a mangled hearing", () => {
    const c = CARDS[0];
    expect(wordsHeard("grandma something purple lamb trade for a frozen canoe".split(" "), c.words)).toEqual([0, 1, 6, 9]);
  });
});
