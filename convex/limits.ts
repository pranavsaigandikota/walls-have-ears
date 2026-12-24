import { DAY, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";

export const limits = new RateLimiter(components.rateLimiter, {
  // AssemblyAI's free plan allows 5 new streams a minute. A bucket of 2 that
  // refills 3 a minute can never open more than 5 in any 60 seconds.
  // Up to 3 more people can hold a place in the queue, so nobody waits over a minute.
  stream: { kind: "token bucket", rate: 3, period: MINUTE, capacity: 2, maxReserved: 3 },
  // Keeps one room from using up everybody's turns.
  streamsPerRoom: { kind: "token bucket", rate: 2, period: MINUTE, capacity: 4 },
  streamsPerDay: { kind: "fixed window", rate: 1000, period: DAY },
  newRoom: { kind: "token bucket", rate: 60, period: MINUTE, capacity: 60 },
  joinsPerRoom: { kind: "token bucket", rate: 6, period: MINUTE, capacity: 6 },
});
