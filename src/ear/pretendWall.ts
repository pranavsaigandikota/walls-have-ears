import type { Level } from "../types";
import type { Source } from "./sources";

const RATE = 16000;

/**
 * What each setup does to sound here. These are plausible numbers picked by
 * hand, not measurements of any real wall, and the screen says so.
 * `treble` is where the wall starts swallowing high sounds, `loss` is in dB.
 */
const PRETEND: Record<string, { treble: number; loss: number; music: number }> = {
  "Door open": { treble: 3800, loss: 14, music: 0 },
  "Door shut": { treble: 1100, loss: 26, music: 0 },
  "Towel under the door": { treble: 650, loss: 34, music: 0 },
  "Music on": { treble: 1100, loss: 26, music: 0.02 },
};
const LOUDER: Record<Level, number> = { whisper: -14, normal: 0, loud: 8 };

/** Works out how a recording would sound through a pretend wall. */
export async function throughPretendWall(sound: AudioBuffer, setup: string, level: Level): Promise<AudioBuffer> {
  const { treble, loss, music } = PRETEND[setup] ?? PRETEND["Door shut"];
  const tail = 0.6;
  const context = new OfflineAudioContext(1, Math.ceil((sound.duration + tail) * RATE), RATE);
  const out = context.destination;

  const voice = new AudioBufferSourceNode(context, { buffer: sound });
  const wall = new BiquadFilterNode(context, { type: "lowpass", frequency: treble, Q: 0.5 });
  const wallAgain = new BiquadFilterNode(context, { type: "lowpass", frequency: treble * 1.5, Q: 0.5 });
  const gain = new GainNode(context, { gain: 10 ** ((LOUDER[level] - loss) / 20) });
  voice.connect(wall).connect(wallAgain).connect(gain).connect(out);
  voice.start();

  // Every room hums a little. Without this a faint voice would stay perfectly clear.
  const hum = context.createBuffer(1, context.length, RATE);
  const samples = hum.getChannelData(0);
  let brown = 0;
  for (let i = 0; i < samples.length; i++) {
    const white = Math.random() * 2 - 1;
    brown = brown * 0.98 + white * 0.02;
    samples[i] = brown * 0.018 + white * 0.0009;
  }
  const room = new AudioBufferSourceNode(context, { buffer: hum });
  room.connect(out);
  room.start();

  if (music > 0) {
    [220, 277.2, 329.6, 440, 554.4].forEach((note, n) => {
      const tone = new OscillatorNode(context, { type: "triangle", frequency: note });
      const swell = new GainNode(context, { gain: 0 });
      for (let t = 0; t < sound.duration + tail; t += 0.5) {
        swell.gain.setValueAtTime((Math.round(t * 2) + n) % 3 === 0 ? music : music / 5, t);
      }
      tone.connect(swell).connect(out);
      tone.start();
    });
  }
  return await context.startRendering();
}

/** Lets the ear listen to a recording at the speed it would really be spoken. */
export function pretendSource() {
  let onSound: ((samples: ArrayBuffer) => void) | null = null;
  let timer = 0;
  const size = RATE / 20;
  let queue: Int16Array | null = null;
  let sent = 0;
  let started = 0;

  const pump = () => {
    // Timers drift, so work out how much should have been sent by now.
    const due = Math.floor((performance.now() - started) / 50);
    for (; sent < due; sent++) {
      const chunk = new Int16Array(size);
      if (queue) {
        chunk.set(queue.subarray(0, size));
        queue = queue.length > size ? queue.subarray(size) : null;
      }
      onSound?.(chunk.buffer);
    }
  };

  const source: Source = {
    sampleRate: RATE,
    listen(callback) {
      onSound = callback;
      started = performance.now();
      sent = 0;
      timer = window.setInterval(pump, 50);
      return () => {
        clearInterval(timer);
        onSound = null;
        queue = null;
      };
    },
  };
  return {
    source,
    feed(sound: AudioBuffer) {
      queue = Int16Array.from(sound.getChannelData(0), (s) => Math.max(-1, Math.min(1, s)) * 0x7fff);
    },
  };
}
