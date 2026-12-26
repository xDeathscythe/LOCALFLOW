export function createPhraseSplitter(options: {
  sampleRate: number;
  /** Seconds of silence that end a phrase. */
  pause?: number;
  onPhrase(samples: Float32Array): void;
  /** 0–1, fifty times a second. */
  onLevel?(level: number): void;
}): { push(samples: Float32Array): void; flush(): void };
export function phraseToWav(samples: Float32Array, sampleRate: number): ArrayBuffer;
