/** Something the ear can listen to: a phone's microphone, or the practice wall. */
export type Source = {
  sampleRate: number;
  /** Starts handing over sound in 50 ms pieces. Returns how to stop. */
  listen(onSound: (samples: ArrayBuffer) => void): () => void;
};

export type Microphone = Source & {
  /** How loud it is right now, 0 to 1. */
  loudness(): number;
  /** Phones pause the microphone during calls and when locked. */
  resume(): void;
  close(): void;
};

/**
 * Opens the microphone with the browser's voice clean-up switched off. That
 * clean-up is built to remove faint, muffled voices, which is exactly what we
 * are trying to hear.
 */
export async function openMicrophone(onLost: () => void): Promise<Microphone> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
  });
  const context = new AudioContext();
  try {
    await context.resume();
    await context.audioWorklet.addModule("/pcm-worklet.js");
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    void context.close();
    throw error;
  }
  stream.getAudioTracks()[0].onended = onLost;
  const input = context.createMediaStreamSource(stream);
  const pcm = new AudioWorkletNode(context, "pcm");
  // The worklet puts out silence. Some browsers only run what leads to the speakers.
  pcm.connect(context.destination);
  const meter = context.createAnalyser();
  meter.fftSize = 1024;
  input.connect(meter);
  input.connect(pcm);

  let onSound: ((samples: ArrayBuffer) => void) | null = null;
  pcm.port.onmessage = (event) => onSound?.(event.data);
  const wave = new Float32Array(meter.fftSize);

  return {
    sampleRate: context.sampleRate,
    listen(callback) {
      onSound = callback;
      return () => void (onSound = null);
    },
    loudness() {
      meter.getFloatTimeDomainData(wave);
      const power = wave.reduce((sum, s) => sum + s * s, 0) / wave.length;
      // -60 dB reads as silence, -15 dB as shouting into the phone.
      return Math.max(0, Math.min(1, (10 * Math.log10(power + 1e-10) + 60) / 45));
    },
    resume: () => void context.resume(),
    close() {
      onSound = null;
      stream.getTracks().forEach((track) => track.stop());
      void context.close();
    },
  };
}
