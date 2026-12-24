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
  test("never lets more than five streams open in a minute", async () => {
    const t = setup();
    let opened = 0;
    for (let second = 0; second < 60; second++) {
      const { code, hostKey, earKey } = await roomWithPhone(t);
      const runId = await t.mutation(api.runs.start, { code, hostKey, ...options });
      if ((await t.mutation(internal.runs.admit, { runId, earKey })) === "admitted") opened++;
      vi.setSystemTime(Date.now() + 1000);
    }
    expect(opened).toBeGreaterThanOrEqual(4);
    expect(opened).toBeLessThanOrEqual(5);
  });

  test("says how long to wait", async () => {
    const t = setup();
    const { code, hostKey, earKey } = await roomWithPhone(t);
    for (let i = 0; i < 2; i++) {
      const runId = await t.mutation(api.runs.start, { code, hostKey, ...options });
      await t.mutation(internal.runs.admit, { runId, earKey });
    }
    const runId = await t.mutation(api.runs.start, { code, hostKey, ...options });
    const answer = await t.mutation(internal.runs.admit, { runId, earKey });
    expect(answer).toHaveProperty("wait");
    expect((answer as { wait: number }).wait).toBeLessThanOrEqual(20_000);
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
