import type { Source } from "./sources";

const ADDRESS = import.meta.env.VITE_EAR_URL ?? "wss://streaming.assemblyai.com/v3/ws";

type Word = { text: string; word_is_final: boolean };
type Message =
  | { type: "Begin" | "SpeechStarted" | "Heartbeat" | "Termination" }
  | { type: "Turn"; turn_order: number; end_of_turn: boolean; words: Word[] }
  | { type: "Error"; error_code: number; error: string };

export type Transcription = {
  /** Stops listening, waits for the last words, and gives back everything heard. */
  finish(): Promise<string[]>;
  abandon(): void;
};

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
    let ended = () => {};
    const over = new Promise<void>((r) => (ended = r));

    const fail = (problem: string) => {
      stopSource();
      if (!begun) reject(new Error(problem));
      else if (!ending) on.lost(problem);
      ended();
      socket.close();
    };

    socket.onmessage = (event) => {
      const message = JSON.parse(event.data) as Message;
      if (message.type === "Begin") {
        begun = true;
        stopSource = source.listen((samples) => {
          if (socket.readyState === WebSocket.OPEN) socket.send(samples);
        });
        resolve({
          async finish() {
            ending = true;
            stopSource();
            if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "Terminate" }));
            await Promise.race([over, new Promise((r) => setTimeout(r, 5000))]);
            socket.close();
            return [...turns.values()].flat();
          },
          abandon() {
            ending = true;
            stopSource();
            if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "Terminate" }));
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
        ended();
      }
    };
    socket.onclose = () => (ending ? ended() : fail("The phone lost its connection. Try again."));
  });
}
