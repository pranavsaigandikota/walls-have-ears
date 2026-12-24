import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { limits } from "./limits";

const DAY = 24 * 60 * 60 * 1000;
// No vowels, so no accidental words, and no 0/O or 1/I/L to misread.
const LETTERS = "BCDFGHJKMNPQRSTVWXYZ23456789";
const RUNS_SHOWN = 30;

function secret(length: number, alphabet = "abcdefghijklmnopqrstuvwxyz0123456789"): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export async function findRoom(ctx: QueryCtx, code: string): Promise<Doc<"rooms"> | null> {
  return await ctx.db
    .query("rooms")
    .withIndex("by_code", (q) => q.eq("code", code.toUpperCase()))
    .unique();
}

export async function hostRoom(ctx: QueryCtx, code: string, hostKey: string): Promise<Doc<"rooms">> {
  const room = await findRoom(ctx, code);
  if (!room || room.hostKey !== hostKey) throw new ConvexError("This wall isn't open any more. Start a new one.");
  return room;
}

export const create = mutation({
  args: {},
  handler: async (ctx) => {
    await limits.limit(ctx, "newRoom", { throws: true });
    let code = secret(6, LETTERS);
    while (await findRoom(ctx, code)) code = secret(6, LETTERS);
    const hostKey = secret(32);
    await ctx.db.insert("rooms", { code, hostKey, expiresAt: Date.now() + DAY });
    return { code, hostKey };
  },
});

/** Everything both screens draw from. Keys stay on the server. */
export const view = query({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const room = await findRoom(ctx, code);
    if (!room) return null;
    const runs = await ctx.db
      .query("runs")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .order("desc")
      .take(RUNS_SHOWN);
    return {
      code: room.code,
      earBeats: room.ear?.beats ?? null,
      runs: runs.reverse().map(({ _id, wall, cardId, level, voice, change, status, problem, readingAt, heard }) => ({
        _id, wall, cardId, level, voice, change, status, problem, readingAt, heard,
      })),
    };
  },
});

/** The listening phone has gone, so whatever it was in the middle of can't be scored. */
async function endRealRun(ctx: MutationCtx, roomId: Id<"rooms">, problem: string) {
  const last = await ctx.db
    .query("runs")
    .withIndex("by_room", (q) => q.eq("roomId", roomId))
    .order("desc")
    .first();
  if (last?.wall === "real" && last.status !== "done" && last.status !== "failed") {
    await ctx.db.patch("runs", last._id, { status: "failed", problem });
  }
}

/** The phone joins. A second phone takes over from the first. */
export const join = mutation({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const room = await findRoom(ctx, code);
    if (!room) return null;
    await limits.limit(ctx, "joinsPerRoom", { key: room._id, throws: true });
    await endRealRun(ctx, room._id, "Another phone took over half way, so that one doesn't count.");
    const key = secret(32);
    await ctx.db.patch("rooms", room._id, { ear: { key, beats: 0 } });
    return { earKey: key };
  },
});

/** The phone says it is still there. Returns false once another phone has taken over. */
export const beat = mutation({
  args: { code: v.string(), earKey: v.string() },
  handler: async (ctx, { code, earKey }) => {
    const room = await findRoom(ctx, code);
    if (!room?.ear || room.ear.key !== earKey) return false;
    await ctx.db.patch("rooms", room._id, { ear: { key: earKey, beats: room.ear.beats + 1 } });
    return true;
  },
});

export const leave = mutation({
  args: { code: v.string(), earKey: v.string() },
  handler: async (ctx, { code, earKey }) => {
    const room = await findRoom(ctx, code);
    if (!room || room.ear?.key !== earKey) return;
    await endRealRun(ctx, room._id, "The phone was switched off half way, so that one doesn't count.");
    await ctx.db.patch("rooms", room._id, { ear: undefined });
  },
});

/** Deletes a room and up to 200 of its runs. Returns false if there are more to go. */
async function erase(ctx: MutationCtx, roomId: Id<"rooms">): Promise<boolean> {
  const runs = await ctx.db
    .query("runs")
    .withIndex("by_room", (q) => q.eq("roomId", roomId))
    .take(200);
  for (const run of runs) await ctx.db.delete("runs", run._id);
  if (runs.length === 200) return false;
  await ctx.db.delete("rooms", roomId);
  return true;
}

/** "Delete everything" button. */
export const remove = mutation({
  args: { code: v.string(), hostKey: v.string() },
  handler: async (ctx, { code, hostKey }) => {
    const room = await hostRoom(ctx, code, hostKey);
    // Too many runs for one go: expire it now and let the cleaner carry on.
    if (!(await erase(ctx, room._id))) {
      await ctx.db.patch("rooms", room._id, { expiresAt: 0 });
      await ctx.scheduler.runAfter(0, internal.rooms.clean, {});
    }
  },
});

/** Runs every hour: rooms older than a day disappear with everything in them. */
export const clean = internalMutation({
  args: {},
  handler: async (ctx) => {
    const old = await ctx.db
      .query("rooms")
      .withIndex("by_expiresAt", (q) => q.lt("expiresAt", Date.now()))
      .take(10);
    for (const room of old) await erase(ctx, room._id);
    if (old.length > 0) await ctx.scheduler.runAfter(0, internal.rooms.clean, {});
  },
});
