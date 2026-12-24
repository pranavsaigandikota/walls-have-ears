let shared: AudioContext | null = null;

/** One audio context for the page. Call it from a click first, or browsers keep it silent. */
export function speakers(): AudioContext {
  shared ??= new AudioContext();
  if (shared.state === "suspended") void shared.resume();
  return shared;
}

const recordings = new Map<string, Promise<AudioBuffer>>();

/** A card read aloud, downloaded once. */
export function recording(url: string): Promise<AudioBuffer> {
  let loading = recordings.get(url);
  if (!loading) {
    loading = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("The recording didn't load."))))
      .then((data) => speakers().decodeAudioData(data));
    loading.catch(() => recordings.delete(url));
    recordings.set(url, loading);
  }
  return loading;
}

export class NoSound extends Error {}

/**
 * Plays a recording. `ended` settles when it finishes or is stopped, and fails
 * with NoSound if this computer's sound output is stuck.
 */
export function play(sound: AudioBuffer, volume: number): { ended: Promise<void>; stop: () => void } {
  const context = speakers();
  const player = new AudioBufferSourceNode(context, { buffer: sound });
  player.connect(new GainNode(context, { gain: volume })).connect(context.destination);
  const before = context.currentTime;
  const ended = new Promise<void>((resolve, reject) => {
    player.onended = () => resolve();
    setTimeout(() => context.currentTime === before && reject(new NoSound()), 1500);
  });
  player.start();
  return { ended, stop: () => player.stop() };
}

/** Plaster giving way: a low knock with some grit on top. */
export function thud() {
  const context = speakers();
  const now = context.currentTime;
  const knock = new OscillatorNode(context, { frequency: 130 });
  knock.frequency.exponentialRampToValueAtTime(42, now + 0.14);
  const knockGain = new GainNode(context, { gain: 0.5 });
  knockGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
  knock.connect(knockGain).connect(context.destination);
  knock.start();
  knock.stop(now + 0.25);

  const grit = context.createBuffer(1, context.sampleRate * 0.2, context.sampleRate);
  const samples = grit.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 4;
  const filter = new BiquadFilterNode(context, { type: "bandpass", frequency: 1900, Q: 0.7 });
  const crumble = new AudioBufferSourceNode(context, { buffer: grit });
  crumble.connect(filter).connect(new GainNode(context, { gain: 0.25 })).connect(context.destination);
  crumble.start();
}
