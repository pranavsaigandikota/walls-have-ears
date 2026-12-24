import { v } from "convex/values";
import { CARDS } from "../shared/cards";
import { internal } from "./_generated/api";
import { env, internalAction, internalMutation, internalQuery, query } from "./_generated/server";

/** Where to download each card read aloud. */
export const urls = query({
  args: {},
  handler: async (ctx) => {
    const voices = await ctx.db.query("voices").take(50);
    return await Promise.all(
      voices.map(async ({ cardId, file }) => ({ cardId, url: await ctx.storage.getUrl(file) })),
    );
  },
});

export const has = internalQuery({
  args: { cardId: v.string() },
  handler: async (ctx, { cardId }) =>
    (await ctx.db.query("voices").withIndex("by_card", (q) => q.eq("cardId", cardId)).unique()) !== null,
});

export const save = internalMutation({
  args: { cardId: v.string(), file: v.id("_storage") },
  handler: async (ctx, { cardId, file }) => {
    const old = await ctx.db.query("voices").withIndex("by_card", (q) => q.eq("cardId", cardId)).unique();
    if (old) {
      await ctx.storage.delete(old.file);
      await ctx.db.patch("voices", old._id, { file });
    } else {
      await ctx.db.insert("voices", { cardId, file });
    }
  },
});

/** Run once after setting the key: `npx convex run voices:makeAll`. Pass redo to record them again. */
export const makeAll = internalAction({
  args: { redo: v.optional(v.boolean()), voice: v.optional(v.string()) },
  handler: async (ctx, { redo, voice }): Promise<string> => {
    const key = env.ASSEMBLYAI_API_KEY;
    if (!key) throw new Error("Set ASSEMBLYAI_API_KEY first.");
    let made = 0;
    for (const card of CARDS) {
      if (!redo && (await ctx.runQuery(internal.voices.has, { cardId: card.id }))) continue;
      const response = await fetch("https://tts.us.assemblyai.com/v1/speech", {
        method: "POST",
        headers: { Authorization: key, "Content-Type": "application/json" },
        body: JSON.stringify({ text: card.text, voice_id: voice ?? "aai-montgomery", container: "wav", stream: false }),
      });
      if (!response.ok) throw new Error(`Speech for "${card.id}" failed: ${response.status} ${await response.text()}`);
      const file = await ctx.storage.store(new Blob([await response.arrayBuffer()], { type: "audio/wav" }));
      await ctx.runMutation(internal.voices.save, { cardId: card.id, file });
      made++;
    }
    return `${made} recorded`;
  },
});
