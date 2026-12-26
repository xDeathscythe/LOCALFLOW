// The garden's data, as described in docs/garden.md. Used by the desktop and the phone.
export type Verb = 'further' | 'challenge' | 'turn' | 'question' | 'combine' | 'ask';
export type Thought = {
  id: string; text: string; x: number; y: number;
  kind: 'thought' | 'moss' | 'leaf'; by: 'me' | 'niwa'; createdAt: number;
  parents?: string[]; verb?: Verb; strong?: boolean; image?: string; link?: string;
  source?: { noteId: string; label: string };
};
export type Group = { name: string; line: string; ids: string[] };
export type Reading = { at: number; revision: number; whole: string; tension: string; missing: string; groups: Group[] };
export type Garden = {
  id: string; title: string; createdAt: number; updatedAt: number; revision: number;
  thoughts: Thought[]; reading?: Reading; noteIds?: string[];
};
export type GardenSummary = { id: string; title: string; updatedAt: number; count: number; shape: [number, number, number, number][] };
export type GardenOp =
  | { type: 'put'; thought: Thought }
  | { type: 'remove'; ids: string[] }
  | { type: 'move'; moves: { id: string; x: number; y: number }[] }
  | { type: 'title'; title: string };
export type Echo = { noteId: string; label: string; quote: string; updatedAt?: string };
export type GardenChange = { id: string; revision: number; origin?: string; garden: Garden | null };

/** What the garden needs from the application around it. The desktop and the phone each supply one. */
export type GardenHost = {
  call<T>(action: string, value?: unknown): Promise<T>;
  onChange(listener: (change: GardenChange) => void): () => void;
  /** Records until `stop`; `onPhrase` is called at every pause, first without text, then with it. */
  listen(events: {
    onLevel(level: number): void;
    onPhrase(id: string, text?: string, error?: string): void;
    /** The microphone closed without `stop`: a call came in, or the owner left the page. */
    onEnd(): void;
  }): Promise<{ stop(): Promise<void> }>;
  openNote(noteId: string): void;
  assetUrl(url: string): string;
  /** Stores pasted or dropped pictures with the notes. */
  uploadImages?(files: File[]): Promise<{ name: string; url: string }[]>;
};
