# Walls Have Ears

Can your roommate hear your phone calls?

Leave your phone in the next room and shut the door. Come back and read a silly secret out loud. Every word the phone can hear punches a hole in the wall on your screen. Then put a towel under the door and try again.

**Try it:** https://tangible-pony-77.convex.site

![A wallpapered wall that says "Can your roommate hear your phone calls?" with two words torn open, and somebody looking back through the holes](docs/home.png)

No phone nearby? "Try it on a pretend wall" runs the whole thing on one screen. The wall there is a filter I made up, and the page says so. The listening is the same as on a real one.

## How a reading works

1. Your computer opens a room and shows a code to scan. The phone that scans it becomes the ear.
2. When you start, the phone asks Convex for a one-minute pass and opens its own stream to AssemblyAI.
3. Once the phone is listening, the computer reads the secret, or you do.
4. As words arrive, Convex checks them against the ten words that count. Both screens watch the same query, so the hole opens on your wall right after the phone hears the word.
5. The finished transcript settles the score. A word the recogniser takes back closes up again.

AssemblyAI is never told what's on the card. If it were, it could guess words nobody could really hear.

One reading is a rough guide. Do the same one twice and it can move by a word or two.

## What happens to the sound

- Sound leaves the phone only while a secret is being read, for a minute at most. It goes straight to AssemblyAI and never through our server.
- We keep which of the ten words came through. Anything else it heard is dropped on the phone, and the server checks again before it stores anything. `tests/runs.test.ts` covers that second check.
- Rooms and results are deleted after a day, or right away with "Delete this room".
- AssemblyAI may use audio from free accounts to improve its models, and we can't delete it for you. The phone says so before you switch the microphone on. That's also why the secrets are made up.

## What it's built with

| | |
|---|---|
| **Convex** | The database, the live view both screens share, the scoring, clean-up jobs, and hosting for the site itself (`@convex-dev/static-hosting`) |
| **`@convex-dev/rate-limiter`** | Keeps the app inside AssemblyAI's five new streams a minute, and tells people how long the wait is |
| **AssemblyAI** | Streaming speech to text for the ear, and text to speech for the six secrets |
| **Sentry** | Error reports, with cookies, addresses and personal details switched off |

The browser's own voice clean-up is switched off on the phone. It's designed to remove faint, muffled voices, and those are the ones we're after.

## Run it yourself

You need Node 22.12 or newer and a free [AssemblyAI](https://www.assemblyai.com) key.

```bash
npm install
npx convex dev                              # leave running
npx convex env set ASSEMBLYAI_API_KEY       # paste the key when asked
npx convex run voices:makeAll               # records the six secrets once
npm run dev
npm test
```

A phone needs an `https` address to use its microphone, so for a two-device test deploy with `npm run deploy`.

## Where things are

- `shared/` the secrets, and the rules for when a heard word counts
- `convex/` rooms, readings, limits and recordings
- `src/ear/` microphone, streaming, and the pretend wall
- `src/wall/` the wallpaper, the tears, and the neighbour behind them

Built by Pranavsai Gandikota for [Build Break](https://buildbreak.sh), with Claude Code writing much of the code. MIT licence.
