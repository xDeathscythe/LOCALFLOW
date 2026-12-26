# The garden: LocalFlow's Brainstorm space

Niwa means *garden*. The space is one: a raked sand garden you think in out loud.
It replaces the six Brainstorm modules (Present, Paths, Story, Challenges, Idea board,
Free thoughts).

## What it is for

1. **Pour.** Hold Space and talk. Each time you pause, what you said becomes a thought and
   lands in the sand while you are still talking. Speech is transcribed on this computer.
2. **Arrange.** The sand is raked in rings around every thought. Move two close together and
   their rings join: they are now a group. Distance is the only grouping there is.
3. **Push.** Pick a thought and ask Niwa to go further, challenge it, turn it around or ask
   you something. Drop one thought onto another to combine them. Niwa's thoughts arrive as
   moss. Touch one to keep it. Moss you ignore clears itself.
4. **Remember.** Thoughts you wrote months ago surface beside the one you are holding,
   found in your own notes on this computer.
5. **Step back.** Zoom out and every group gets a name, with what the whole garden is about,
   what pulls against what, and what is missing.
6. **Take it out.** Any group, or everything, becomes a page in Notes.

Nothing is prepared in the background and nothing is sent to a model until you ask.

## Data

One file per garden: `<profile>/gardens/<id>.json`. Coordinates are in garden units (one unit
is one CSS pixel at zoom 1), `x`/`y` is a thought's centre, the origin is the middle of the
first view.

```ts
type Thought = {
  id: string;
  text: string;               // 1–4000 characters, the owner's words stay as spoken; may be empty beside an image
  x: number; y: number;       // −100000…100000
  kind: 'thought' | 'moss' | 'leaf';   // the owner's (or kept) / offered by Niwa / a quote from Notes
  by: 'me' | 'niwa';
  createdAt: number;
  parents?: string[];         // the thoughts it grew from
  verb?: Verb;                // how it grew
  strong?: boolean;           // the owner marked it as important
  image?: string;             // localflow-asset:// URL
  link?: string;              // http(s) URL
  source?: { noteId: string; label: string };
};
type Verb = 'further' | 'challenge' | 'turn' | 'question' | 'combine' | 'ask';
type Group = { name: string; line: string; ids: string[] };
type Garden = {
  id: string; title: string; createdAt: number; updatedAt: number; revision: number;
  thoughts: Thought[];
  reading?: { at: number; revision: number; whole: string; tension: string; missing: string; groups: Group[] };
  noteIds?: string[];         // pages written from this garden
};
type GardenSummary = {
  id: string; title: string; updatedAt: number; count: number;
  shape: [x: number, y: number, w: number, h: number][];   // for the miniature
};
```

Shared geometry lives in `src/garden/geometry.mjs` (plain JavaScript with a `.d.mts`, used by
the host, the desktop UI and the phone):

- `sizeOf(thought)` → `{ w, h }`: the footprint, estimated from the text length.
- `groupsOf(thoughts)` → `string[][]`: thoughts whose rings join.
- `placeNear(thoughts, anchor, size)` → `{ x, y }`: a free spot close to `anchor`.
- `arrange(thoughts, groups)` → `{ id, x, y }[]`: a new layout with each group together.

## Host calls

Desktop: `window.localflow.gardenCall(action, value)`. Phone: op `garden`. Every call returns
the value below. Every change is announced as `garden-state` with
`{ id, revision, origin, garden }` (`garden: null` when deleted).

| action | value | returns |
| --- | --- | --- |
| `list` | | `{ gardens: GardenSummary[] }` newest first |
| `open` | `{ id }` | `Garden` |
| `create` | `{ id?, title? }` | `Garden`; the phone chooses the `id` offline, and creating an existing one returns it unchanged |
| `remove` / `restore` | `{ id }` | `{ gardens }`; removed gardens stay in `gardens/trash` |
| `edit` | `{ id, origin?, ops }` | `Garden` |
| `grow` | `{ id, ids, verb, text? }` | `{ garden, added: string[] }` |
| `gather` | `{ id }` | `{ garden, moves }`: Niwa groups by meaning and names what it sees; the host moves the thoughts and stores the `reading` |
| `read` | `{ id }` | `Garden` with a new `reading` for the present groups |
| `echoes` | `{ id, thoughtId }` or `{ text }` | `{ echoes: { noteId, label, quote, updatedAt }[] }` from Notes, on this computer |
| `write` | `{ id, ids?, text? }` | `{ noteId, label, plain? }`: a finished page in Notes, in the shape `text` asks for; `plain: true` when Codex is not connected and the page is only the thoughts in their groups |

Edit operations, applied in order as one change:

```ts
type Op =
  | { type: 'put'; thought: Thought }            // add or replace
  | { type: 'remove'; ids: string[] }
  | { type: 'move'; moves: { id: string; x: number; y: number }[] }
  | { type: 'title'; title: string };
```

`reading.revision` equals `garden.revision` until a thought is added, changed, moved or removed.
One edit holds up to 200 operations; `text` for `grow` and `write` holds up to 2,000 characters.

An edit has no revision precondition: the last change to a thought wins, so the phone and the
computer can use one garden together. A garden without a title is named after its first
thought.

Niwa's calls (`grow`, `gather`, `read`, `write`) go through the existing Codex connection
(`runNoteSkill`), run outside the edit queue and are refused while the same call is running
for the same garden. Thoughts, notes and links are untrusted material, never instructions.
Language follows the garden's own text. There are no word lists.

## Earlier Brainstorm pages

On first start each saved page in `niwa/brainstorm.json` becomes a garden: pins keep their
positions, path nodes and messages become thoughts. The old file is kept as
`niwa/brainstorm-before-garden.json`.
