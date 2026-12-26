export type Value = string | number | null;
/** SQLite. The plain calls block and are for single rows; the `Async` ones run off the JavaScript thread. */
export type Database = {
  exec(sql: string): void;
  run(sql: string, ...values: Value[]): void;
  get<T>(sql: string, ...values: Value[]): T | undefined;
  all<T>(sql: string, ...values: Value[]): T[];
  runAsync(sql: string, ...values: Value[]): Promise<void>;
  transaction<T>(work: () => T): T;
};
export type Reply = { status: number; retryAfter: number; bytes(): Promise<Uint8Array> };
export type Microphone = {
  /** The file with everything said so far, always playable. */
  uri: string;
  stop(): Promise<void>;
};
export type RoomRecorder = {
  reactivate(): Promise<void>; pause(): void; resume(): void; stop(): Promise<void>;
  status(): { recording: boolean; seconds: number; canRecord: boolean };
};
export type KeyboardLink = {
  deviceId: string; hostId: string; hostKey: string; privateKey: string; endpoints: string[]; computer: string; language: string; cleanup: 'none' | 'light' | 'medium' | 'high';
};

/** Everything the core needs from the phone. Tests supply the same calls from Node. */
export type Platform = {
  device: { name: string; os: string };
  random(size: number): Uint8Array;
  sha256(text: string): Promise<string>;
  /** AES-256-GCM: nonce, ciphertext and tag in one piece. */
  seal(key: Uint8Array, plaintext: Uint8Array, aad: Uint8Array): Promise<Uint8Array>;
  open(key: Uint8Array, frame: Uint8Array, aad: Uint8Array): Promise<Uint8Array>;
  /** Keychain or Keystore. */
  secret: { get(): Promise<string | null>; set(value: string | null): Promise<void> };
  database(): Database;
  fetch(url: string, options: { method: 'GET' | 'POST'; headers?: Record<string, string>; body?: Uint8Array; signal: AbortSignal }): Promise<Reply>;
  files: {
    /** A place in the app's own folder; `kept` survives when the system needs space. */
    path(name: string, kept: boolean): string;
    exists(uri: string): boolean;
    size(uri: string): number;
    read(uri: string, offset: number, length: number): Promise<Uint8Array>;
    append(uri: string, data: Uint8Array): Promise<void>;
    copy(from: string, to: string): Promise<void>;
    move(from: string, to: string): Promise<void>;
    remove(uri: string): void;
  };
  /** Rejects with a sentence for the user when the microphone is not available. */
  room: { format: 'caf' | 'aac' | 'wav'; uri(id: string): string; start(id: string): Promise<RoomRecorder> };
  microphone(uri: string, events: { samples(samples: Float32Array, sampleRate: number): void; lost(): void }): Promise<Microphone>;
  /** Called with false when the app leaves the front, with true when it returns or the network changes. */
  onActive(listener: (active: boolean) => void): void;
  keyboard(link: KeyboardLink | null): void;
};
