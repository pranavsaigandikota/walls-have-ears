import { ConvexError, v } from "convex/values";
import { cardById } from "../shared/cards";
import { wordsHeard } from "../shared/match";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { action, env, internalMutation, mutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { limits } from "./limits";
import { hostRoom } from "./rooms";
import { level, voice, wall } from "./schema";

const RUNS_PER_ROOM = 60;
/** Longest any run may last, waiting included. */
const GIVE_UP_AFTER = 150_000;
const STREAM_SECONDS = 60;

const isOver = (run: Doc<"runs">) => run.status === "done" || run.status === "failed";

export const start = mutation({
  args: { code: v.string(), hostKey: v.string(), wall, cardId: v.string(), level, voice, change: v.string() },
  handler: async (ctx, { code, hostKey, change, ...rest }) => {
    const room = await hostRoom(ctx, code, hostKey);
    if (!cardById(rest.cardId)) throw new ConvexError("That card doesn't exist.");
    // On the practice wall the host's own browser does the listening.
    const earKey = rest.wall === "practice" ? hostKey : room.ear?.key;
    if (!earKey) throw new ConvexError("No phone is listening yet.");

    const before = await ctx.db
      .query("runs")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .order("desc")
      .take(RUNS_PER_ROOM);
    if (before.length === RUNS_PER_ROOM) throw new ConvexError("That's a lot of walls. Start a new room to keep going.");
    if (before[0] && !isOver(before[0])) await ctx.db.patch("runs", before[0]._id, { status: "failed", problem: "Stopped early." });

    const runId = await ctx.db.insert("runs", {
      ...rest,
      roomId: room._id,
      change: change.trim().slice(0, 40),
      earKey,
      status: "opening",
      tokens: 0,
      heard: [],
    });
    await ctx.scheduler.runAfter(GIVE_UP_AFTER, internal.runs.giveUp, { runId });
    return runId;
  },
});

async function earRun(ctx: QueryCtx, runId: Id<"runs">, earKey: string): Promise<Doc<"runs"> | null> {
  const run = await ctx.db.get("runs", runId);
  return run && run.earKey === earKey && !isOver(run) ? run : null;
}

type Admission = "admitted" | { wait: number } | { problem: string };

/** Checks that this ear may open a stream now, and counts it against the limits. */
export const admit = internalMutation({
  args: { runId: v.id("runs"), earKey: v.string() },
  handler: async (ctx, { runId, earKey }): Promise<Admission> => {
    const run = await earRun(ctx, runId, earKey);
    if (!run || run.status !== "opening") return { problem: "This one is already over." };
    if (run.tokens > 0) return { problem: "The phone lost its connection. Try again." };
    let passAt = run.passAt;
    if (passAt === undefined) {
      // First time asking: take a place in the queue and keep it.
      if (!(await limits.check(ctx, "streamsPerDay")).ok) return { problem: "Too many walls today. Try again tomorrow." };
      if (!(await limits.limit(ctx, "streamsPerRoom", { key: run.roomId })).ok) {
        return { problem: "That's a lot of readings at once. Give it half a minute." };
      }
      const turn = await limits.limit(ctx, "stream", { reserve: true });
      if (!turn.ok) return { problem: "Lots of people are testing walls right now. Try again in a minute." };
      await limits.limit(ctx, "streamsPerDay");
      passAt = Date.now() + (turn.retryAfter ?? 0);
      await ctx.db.patch("runs", runId, { passAt });
    }
    const wait = passAt - Date.now();
    if (wait > 0) return { wait };
    await ctx.db.patch("runs", runId, { tokens: 1 });
    return "admitted";
  },
});

/**
 * Hands the listening browser a one-minute AssemblyAI pass. The real key never
 * leaves the server, and sound goes from the phone to AssemblyAI without
 * passing through us.
 */
export const pass = action({
  args: { runId: v.id("runs"), earKey: v.string() },
  handler: async (ctx, args): Promise<{ token: string } | { wait: number } | { problem: string }> => {
    const key = env.ASSEMBLYAI_API_KEY;
    if (!key) return { problem: "Listening isn't switched on for this copy of the app yet." };
    const admission: Admission = await ctx.runMutation(internal.runs.admit, args);
    if (admission !== "admitted") return admission;
    const response = await fetch("https://token.assemblyai.com/v1/token", {
      method: "POST",
      headers: { Authorization: key, "Content-Type": "application/json" },
      body: JSON.stringify({
        product: "streaming",
        // Just long enough to connect. A pass can be reused until it expires.
        expires_in_seconds: 10,
        max_session_duration_seconds: STREAM_SECONDS,
        access: Object.fromEntries(
          ["tts", "speech_to_speech", "llm_gateway", "sync", "dictation"].map((product) => [product, { enabled: false }]),
        ),
      }),
    });
    if (!response.ok) {
      console.error("AssemblyAI refused a token", response.status);
      return { problem: "The listening service didn't answer. Try again in a minute." };
    }
    const { token } = (await response.json()) as { token: string };
    return { token };
  },
});

/** The ear is connected and listening: whoever is reading can begin. */
export const listening = mutation({
  args: { runId: v.id("runs"), earKey: v.string() },
  handler: async (ctx, { runId, earKey }) => {
    const run = await earRun(ctx, runId, earKey);
    if (run?.status === "opening") await ctx.db.patch("runs", runId, { status: "reading", readingAt: Date.now() });
  },
});

/**
 * Words coming through as they are said, so the wall breaks while you read.
 * These are early guesses; `earDone` settles the score.
 */
export const hear = mutation({
  args: { runId: v.id("runs"), earKey: v.string(), words: v.array(v.string()) },
  handler: async (ctx, { runId, earKey, words }) => {
    const run = await earRun(ctx, runId, earKey);
    if (!run || run.status === "opening") return;
    const card = cardById(run.cardId)!;
    const known = new Set(run.heard.map((h) => h.index));
    const fresh = wordsHeard(words.slice(0, 200), card.words).filter((index) => !known.has(index));
    if (fresh.length === 0) return;
    const at = Date.now() - (run.readingAt ?? Date.now());
    await ctx.db.patch("runs", runId, { heard: [...run.heard, ...fresh.map((index) => ({ index, at }))] });
  },
});

/** The card has been read to the end. The ear stays on a moment for the last words. */
export const readingOver = mutation({
  args: { code: v.string(), hostKey: v.string(), runId: v.id("runs") },
  handler: async (ctx, { code, hostKey, runId }) => {
    const room = await hostRoom(ctx, code, hostKey);
    const run = await ctx.db.get("runs", runId);
    if (run?.roomId === room._id && run.status === "reading") await ctx.db.patch("runs", runId, { status: "finishing" });
  },
});

/** Called off by the person reading. */
export const stop = mutation({
  args: { code: v.string(), hostKey: v.string(), runId: v.id("runs") },
  handler: async (ctx, { code, hostKey, runId }) => {
    const room = await hostRoom(ctx, code, hostKey);
    const run = await ctx.db.get("runs", runId);
    if (run?.roomId === room._id && !isOver(run)) await fail(ctx, runId, "Stopped early.");
  },
});

async function fail(ctx: MutationCtx, runId: Id<"runs">, problem: string) {
  await ctx.db.patch("runs", runId, { status: "failed", problem });
}

/**
 * The ear has closed its stream. `words` is the finished transcript, and it
 * alone decides the score: a guess that was taken back closes up again.
 * With a problem, the run doesn't count.
 */
export const earDone = mutation({
  args: { runId: v.id("runs"), earKey: v.string(), words: v.array(v.string()), problem: v.optional(v.string()) },
  handler: async (ctx, { runId, earKey, words, problem }) => {
    const run = await earRun(ctx, runId, earKey);
    if (!run) return;
    // A stream that ended before the reading did has missed words, so the score would lie.
    if (problem !== undefined || run.status !== "finishing") {
      await fail(ctx, runId, (problem ?? "The phone stopped listening before the end.").slice(0, 160));
    } else {
      const at = Date.now() - (run.readingAt ?? Date.now());
      const heard = wordsHeard(words.slice(0, 400), cardById(run.cardId)!.words).map(
        (index) => run.heard.find((h) => h.index === index) ?? { index, at },
      );
      await ctx.db.patch("runs", runId, { status: "done", heard: heard.sort((a, b) => a.at - b.at) });
    }
  },
});

/** Safety net for a phone that died or a tab that closed. */
export const giveUp = internalMutation({
  args: { runId: v.id("runs") },
  handler: async (ctx, { runId }) => {
    const run = await ctx.db.get("runs", runId);
    if (run && !isOver(run)) await fail(ctx, runId, "The other side went quiet, so this one doesn't count.");
  },
});
