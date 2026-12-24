import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const level = v.union(v.literal("whisper"), v.literal("normal"), v.literal("loud"));
export const voice = v.union(v.literal("app"), v.literal("me"));
export const wall = v.union(v.literal("real"), v.literal("practice"));

export default defineSchema({
  rooms: defineTable({
    code: v.string(),
    hostKey: v.string(),
    expiresAt: v.number(),
    /** The phone on the other side of the wall. */
    ear: v.optional(v.object({ key: v.string(), beats: v.number() })),
  })
    .index("by_code", ["code"])
    .index("by_expiresAt", ["expiresAt"]),

  /**
   * One reading of one card. `heard` holds places on the card (0 to 9), never
   * speech: anything the microphone picked up that isn't on the card is dropped
   * before it reaches this table.
   */
  runs: defineTable({
    roomId: v.id("rooms"),
    wall,
    cardId: v.string(),
    level,
    voice,
    /** What was different this time, in the person's words: "towel under the door". */
    change: v.string(),
    earKey: v.string(),
    status: v.union(
      v.literal("opening"), // the ear is connecting
      v.literal("reading"), // the ear is listening, so read now
      v.literal("finishing"), // reading is over, last words are arriving
      v.literal("done"),
      v.literal("failed"),
    ),
    problem: v.optional(v.string()),
    /** When this run's turn to open a stream comes up, once it has one. */
    passAt: v.optional(v.number()),
    /** Passes handed out so far. Each run gets one. */
    tokens: v.number(),
    readingAt: v.optional(v.number()),
    heard: v.array(v.object({ index: v.number(), at: v.number() })),
  }).index("by_room", ["roomId"]),

  /** Each card read aloud once by AssemblyAI, then reused for everybody. */
  voices: defineTable({ cardId: v.string(), file: v.id("_storage") }).index("by_card", ["cardId"]),
});
