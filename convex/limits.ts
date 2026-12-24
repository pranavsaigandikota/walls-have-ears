import { DAY, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";

export const limits = new RateLimiter(components.rateLimiter, {
  // AssemblyAI's free plan allows 5 new streams a minute. A bucket of 2 that
  // refills 3 a minute can never open more than 5 in any 60 seconds.
  stream: { kind: "token bucket", rate: 3, period: MINUTE, capacity: 2 },
  streamsPerDay: { kind: "fixed window", rate: 1000, period: DAY },
  newRoom: { kind: "token bucket", rate: 60, period: MINUTE, capacity: 60 },
  // Slows down anyone guessing room codes.
  join: { kind: "token bucket", rate: 120, period: MINUTE, capacity: 120 },
});
