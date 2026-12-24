import type { Source } from "./sources";

const ADDRESS = import.meta.env.VITE_EAR_URL ?? "wss://streaming.assemblyai.com/v3/ws";

type Word = { text: string; word_is_final: boolean };
type Message =
  | { type: "Begin" | "SpeechStarted" | "Heartbeat" | "Termination" }
  | { type: "Turn"; turn_order: number; end_of_turn: boolean; words: Word[] }
  | { type: "Error"; error_code: number; error: string };

export class Incomplete extends Error {}

export type Transcription = {
  /**
   * Stops listening, waits for the last words, and gives back everything heard.
   * Fails if anything was missed, because a score with gaps in it would be wrong.
   */
  finish(): Promise<string[]>;
  abandon(): void;
};

/** The server allows a minute, so we stop just short of it. */
const LONGEST = 58_000;

/**
 * Opens a fresh AssemblyAI stream. It is never told what is on the card, so it
 * can't guess its way to a better score than a person would get.
 */
export function transcribe(
  source: Source,
  token: string,
  on: { words(words: string[]): void; lost(problem: string): void },
): Promise<Transcription> {
  return new Promise((resolve, reject) => {
    const address = new URL(ADDRESS);
    address.search = new URLSearchParams({
      token,
      speech_model: "assemblyai-stt-3-7-realtime",
      sample_rate: String(source.sampleRate),
      encoding: "pcm_s16le",
    }).toString();
    const socket = new WebSocket(address);
    socket.binaryType = "arraybuffer";

    const turns = new Map<number, string[]>();
    const reported = new Set<string>();
    let begun = false;
    let ending = false;
    let stopSource = () => {};
    let timer = 0;
    let ended = (_complete: boolean) => {};
    const over = new Promise<boolean>((r) => (ended = r));
    let startedAt = 0;
    let seconds = 0;
    let silent = true;

    const fail = (problem: string) => {
      stopSource();
      clearTimeout(timer);
      if (!begun) reject(new Error(problem));
      else if (!ending) on.lost(problem);
      ended(false);
      socket.close();
    };
    const hangUp = () => {
      ending = true;
      stopSource();
      clearTimeout(timer);
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "Terminate" }));
    };

    socket.onmessage = (event) => {
      const message = JSON.parse(event.data) as Message;
      if (message.type === "Begin") {
        begun = true;
        startedAt = performance.now();
        timer = window.setTimeout(() => fail("That took longer than a minute, so the phone stopped listening."), LONGEST);
        stopSource = source.listen((samples) => {
          if (socket.readyState !== WebSocket.OPEN) return;
          socket.send(samples);
          const heard = new Int16Array(samples);
          seconds += heard.length / source.sampleRate;
          silent &&= heard.every((s) => s === 0);
        });
        resolve({
          async finish() {
            const expected = (performance.now() - startedAt) / 1000;
            hangUp();
            const complete = await Promise.race([over, new Promise<false>((r) => setTimeout(r, 5000, false))]);
            socket.close();
            if (silent || seconds < expected * 0.8) throw new Incomplete("The microphone cut out. Check the phone and try again.");
            if (!complete) throw new Incomplete("The connection dropped before the last words. Try again.");
            return [...turns.values()].flat();
          },
          abandon() {
            hangUp();
            socket.close();
          },
        });
      } else if (message.type === "Turn") {
        turns.set(message.turn_order, message.words.map((w) => w.text));
        // The last word of an unfinished turn is often only half said.
        const settled = message.end_of_turn ? message.words : message.words.slice(0, -1);
        const fresh = settled.map((w) => w.text).filter((w) => !reported.has(w));
        fresh.forEach((w) => reported.add(w));
        if (fresh.length) on.words(fresh);
      } else if (message.type === "Error") {
        fail("The listening service stopped. Try again.");
      } else if (message.type === "Termination") {
        ended(true);
      }
    };
    socket.onclose = () => (ending ? ended(false) : fail("The phone lost its connection. Try again."));
  });
}
