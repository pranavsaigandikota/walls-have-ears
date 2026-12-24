/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import rateLimiter from "@convex-dev/rate-limiter/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");

function setup() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return t;
}
type T = ReturnType<typeof setup>;

const options = { wall: "real", cardId: "waffles", level: "normal", voice: "app", change: "" } as const;

async function roomWithPhone(t: T) {
  const room = await t.mutation(api.rooms.create, {});
  const phone = (await t.mutation(api.rooms.join, { code: room.code }))!;
  return { ...room, ...phone };
}

async function readingRun(t: T) {
  const room = await roomWithPhone(t);
  const { code, hostKey, earKey } = room;
  const runId = await t.mutation(api.runs.start, { code, hostKey, ...options });
  await t.mutation(api.runs.listening, { runId, earKey });
  return { ...room, runId };
}

const latest = async (t: T, code: string) => (await t.query(api.rooms.view, { code }))!.runs.at(-1)!;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("a whole run", () => {
  test("scores only the words on the card, once each", async () => {
    const t = setup();
    const { code, hostKey, earKey, runId } = await readingRun(t);
    await t.mutation(api.runs.hear, { runId, earKey, words: ["my", "bank", "pin", "grandma"] });
    await t.mutation(api.runs.hear, { runId, earKey, words: ["Grandma", "waffle"] });
    await t.mutation(api.runs.readingOver, { code, hostKey, runId });
    await t.mutation(api.runs.earDone, { runId, earKey, words: ["I", "told", "Grandma", "the", "waffles"] });
    const run = await latest(t, code);
    expect(run.status).toBe("done");
    expect(run.heard.map((h) => h.index)).toEqual([0, 7]);
  });

  test("the finished transcript settles the score", async () => {
    const t = setup();
    const { code, hostKey, earKey, runId } = await readingRun(t);
    await t.mutation(api.runs.hear, { runId, earKey, words: ["purple", "lamp"] });
    await t.mutation(api.runs.readingOver, { code, hostKey, runId });
    await t.mutation(api.runs.earDone, { runId, earKey, words: ["purple", "canoe"] });
    expect((await latest(t, code)).heard.map((h) => h.index).sort()).toEqual([1, 9]);
  });

  test("nothing said in the room is stored unless it is on the card", async () => {
    const t = setup();
    const { earKey, runId } = await readingRun(t);
    await t.mutation(api.runs.hear, { runId, earKey, words: ["salary", "divorce", "purple"] });
    const stored = JSON.stringify(await t.run(async (ctx) => [await ctx.db.query("runs").collect(), await ctx.db.query("rooms").collect()]));
    expect(stored).not.toMatch(/salary|divorce/);
  });

  test("words that arrive before the reading starts don't count", async () => {
    const t = setup();
    const { code, hostKey, earKey } = await roomWithPhone(t);
    const runId = await t.mutation(api.runs.start, { code, hostKey, ...options });
    await t.mutation(api.runs.hear, { runId, earKey, words: ["purple"] });
    expect((await latest(t, code)).heard).toEqual([]);
  });

  test("a phone that drops out half way gives no score", async () => {
    const t = setup();
    const { code, earKey, runId } = await readingRun(t);
    await t.mutation(api.runs.earDone, { runId, earKey, words: ["purple"] });
    expect((await latest(t, code)).status).toBe("failed");
  });

  test("switching the phone off ends the reading at once", async () => {
    const t = setup();
    const { code, earKey } = await readingRun(t);
    await t.mutation(api.rooms.leave, { code, earKey });
    expect((await latest(t, code)).status).toBe("failed");
    expect((await t.query(api.rooms.view, { code }))!.earBeats).toBeNull();
  });

  test("a phone that dies is given up on", async () => {
    const t = setup();
    const { code } = await readingRun(t);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await latest(t, code)).status).toBe("failed");
  });

  test("starting again calls off the one before", async () => {
    const t = setup();
    const { code, hostKey } = await readingRun(t);
    await t.mutation(api.runs.start, { code, hostKey, ...options });
    const { runs } = (await t.query(api.rooms.view, { code }))!;
    expect(runs.map((r) => r.status)).toEqual(["failed", "opening"]);
  });
});

describe("keys", () => {
  test("the shared view gives away no keys", async () => {
    const t = setup();
    const { code, hostKey, earKey } = await readingRun(t);
    const seen = JSON.stringify(await t.query(api.rooms.view, { code }));
    expect(seen).not.toContain(hostKey);
    expect(seen).not.toContain(earKey);
  });

  test("a stranger can't start, hear, finish or delete", async () => {
    const t = setup();
    const { code, runId } = await readingRun(t);
    const hostKey = "guess";
    await expect(t.mutation(api.runs.start, { code, hostKey, ...options })).rejects.toThrow();
    await expect(t.mutation(api.rooms.remove, { code, hostKey })).rejects.toThrow();
    await t.mutation(api.runs.hear, { runId, earKey: "guess", words: ["purple"] });
    await t.mutation(api.runs.earDone, { runId, earKey: "guess", words: ["purple"] });
    const run = await latest(t, code);
    expect(run.heard).toEqual([]);
    expect(run.status).toBe("reading");
  });

  test("a second phone takes over from the first", async () => {
    const t = setup();
    const { code, earKey } = await roomWithPhone(t);
    const second = (await t.mutation(api.rooms.join, { code }))!;
    expect(await t.mutation(api.rooms.beat, { code, earKey })).toBe(false);
    expect(await t.mutation(api.rooms.beat, { code, earKey: second.earKey })).toBe(true);
  });

  test("the practice wall needs no phone, a real wall does", async () => {
    const t = setup();
    const { code, hostKey } = await t.mutation(api.rooms.create, {});
    await expect(t.mutation(api.runs.start, { code, hostKey, ...options })).rejects.toThrow("No phone");
    await t.mutation(api.runs.start, { code, hostKey, ...options, wall: "practice" });
  });
});

describe("limits", () => {
  const ask = async (t: T) => {
    const { code, hostKey, earKey } = await roomWithPhone(t);
    const runId = await t.mutation(api.runs.start, { code, hostKey, ...options });
    return { runId, earKey };
  };

  test("a crowd never opens more than five streams in a minute, and nobody queues for longer than one", async () => {
    const t = setup();
    const queue: { runId: Awaited<ReturnType<typeof ask>>["runId"]; earKey: string; since: number }[] = [];
    const opened: number[] = [];
    const waits: number[] = [];
    let turnedAway = 0;
    for (let second = 0; second < 180; second++) {
      if (second % 4 === 0) queue.push({ ...(await ask(t)), since: second });
      for (const one of [...queue]) {
        const answer = await t.mutation(internal.runs.admit, { runId: one.runId, earKey: one.earKey });
        if (answer !== "admitted" && "wait" in answer) continue;
        queue.splice(queue.indexOf(one), 1);
        if (answer === "admitted") {
          opened.push(second);
          waits.push(second - one.since);
        } else turnedAway++;
      }
      vi.setSystemTime(Date.now() + 1000);
    }
    const busiest = Math.max(...opened.map((from) => opened.filter((s) => s >= from && s < from + 60).length));
    expect(busiest).toBeLessThanOrEqual(5);
    expect(opened.length).toBeGreaterThanOrEqual(9);
    expect(Math.max(...waits)).toBeLessThanOrEqual(61);
    expect(turnedAway).toBeGreaterThan(0);
  });

  test("each run gets one pass", async () => {
    const t = setup();
    const { runId, earKey } = await ask(t);
    expect(await t.mutation(internal.runs.admit, { runId, earKey })).toBe("admitted");
    expect(await t.mutation(internal.runs.admit, { runId, earKey })).toHaveProperty("problem");
  });

  test("one room can't use up everybody's turns", async () => {
    const t = setup();
    const { code, hostKey, earKey } = await roomWithPhone(t);
    const answers = [];
    for (let i = 0; i < 5; i++) {
      const runId = await t.mutation(api.runs.start, { code, hostKey, ...options });
      answers.push(await t.mutation(internal.runs.admit, { runId, earKey }));
    }
    expect(answers[4]).toEqual({ problem: expect.stringContaining("half a minute") });
  });
});

describe("forgetting", () => {
  test("delete removes the room and every run", async () => {
    const t = setup();
    const { code, hostKey } = await readingRun(t);
    await t.mutation(api.rooms.remove, { code, hostKey });
    expect(await t.query(api.rooms.view, { code })).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("runs").collect())).toEqual([]);
  });

  test("a day later everything is gone by itself", async () => {
    const t = setup();
    await readingRun(t);
    await t.mutation(internal.rooms.clean, {});
    expect(await t.run((ctx) => ctx.db.query("rooms").collect())).toHaveLength(1);
    vi.setSystemTime(Date.now() + 25 * 60 * 60 * 1000);
    await t.mutation(internal.rooms.clean, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await t.run((ctx) => ctx.db.query("rooms").collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("runs").collect())).toEqual([]);
  });
});
