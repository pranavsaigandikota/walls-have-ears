# Hackathon log

- **Project:** Walls Have Ears
- **Event:** Build Break
- **What it does:** A phone in the next room listens while you read a made-up secret out loud, and every word it hears tears a hole in the wall on your screen.
- **Live app:** https://tangible-pony-77.convex.site
- **Repo:** https://github.com/pranavsaigandikota/walls-have-ears
- **Frontend:** Convex static hosting
- **Convex deployment:** https://tangible-pony-77.convex.cloud
- **Components:** @convex-dev/rate-limiter, @convex-dev/static-hosting
- **Partner stack:** convex, assemblyai, sentry
- **Convex features:** schema, indexes, queries, mutations, actions, internal functions, scheduled functions, crons, file storage, typed environment variables
- **Auth:** none
- **AI models:** assemblyai-stt-3-7-realtime, AssemblyAI text to speech (voice aai-montgomery)
- **Started:** 2026-12-24T18:53:02Z
- **Last updated:** 2026-12-24T19:04:55Z

## Partner evidence

- **Convex:** rooms, live readings, scoring, limits, clean-up and site hosting (`convex/schema.ts`, `convex/rooms.ts`, `convex/runs.ts`, `convex/crons.ts`, `convex/convex.config.ts`)
- **AssemblyAI:** streaming speech to text from the phone with one-minute passes made on the server, and text to speech for the secrets (`src/ear/transcribe.ts`, `convex/runs.ts`, `convex/voices.ts`)
- **Sentry:** error reports from the browser with personal data collection off (`src/main.tsx`, `src/ear/useEar.ts`, `src/screens/Room.tsx`)

## Log

### 2026-12-24 - d795f8b
First working version. A computer opens a room, a phone joins it as the ear, and
both screens follow the same reading through one live query. Only places on the
card are stored, never speech. Tests cover scoring, keys, limits and deletion.
Convex features: schema, indexes, queries, mutations, actions, scheduled
functions, crons, file storage (`convex/schema.ts`, `convex/rooms.ts`,
`convex/runs.ts`, `convex/voices.ts`). AssemblyAI streaming and text to speech
wired in (`src/ear/transcribe.ts`, `convex/voices.ts`). A pretend wall lets one
person try it without a phone (`src/ear/pretendWall.ts`).

### 2026-12-24 - c7c185c
Added Sentry for errors in the browser, with cookies, addresses and personal
details left out (`src/main.tsx`, `src/ear/useEar.ts`, `src/screens/Room.tsx`).

### 2026-12-24 - ff8e5d6
A silent microphone, a dropped connection or a phone switched off half way used
to count as "nothing got through". Now the reading is thrown out and the screen
says why. Added a queue that keeps the whole app inside AssemblyAI's free limit
of five new streams a minute, a one-minute cut-off for listening, and a check on
the phone that drops every word that isn't on the card (`convex/runs.ts`,
`convex/limits.ts`, `src/ear/transcribe.ts`, `src/ear/useEar.ts`). Convex
features: scheduled functions, rate limiter component with reservations.
