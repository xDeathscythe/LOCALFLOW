// Own emoji of the emoji library (Notes settings), as the picker, the ":" menu and :name: in the text use them.
import { useSyncExternalStore } from 'react';
import type { CustomEmoji } from '../../../lib/features-tabs';

let list: CustomEmoji[] | null = null, loading: Promise<CustomEmoji[]> | null = null, stop: (() => void) | null = null; const listeners = new Set<() => void>();
const publish = (value: CustomEmoji[]) => { list = value; for (const listener of [...listeners]) listener(); };
export const loadCustomEmoji = (fresh = false) => { if (fresh || !loading) loading = (window.localflow?.notesCall ? window.localflow.notesCall('emojiList') : Promise.resolve([])).then(value => { publish(value); return value; }).catch(() => { publish([]); return []; }); return loading; };
const watch = () => { if (stop || !window.localflow?.onNiwaEvent) return; stop = window.localflow.onNiwaEvent(event => { if (event.type === 'notes-changed' && event.ids?.includes('emoji')) void loadCustomEmoji(true); }); };
/** Null while the list is still loading. */
export const customEmojiNow = () => { watch(); if (!list) void loadCustomEmoji(); return list; };
export const setCustomEmoji = (value: CustomEmoji[]) => publish(value);
const subscribe = (listener: () => void) => { listeners.add(listener); watch(); if (!list) void loadCustomEmoji(); return () => { listeners.delete(listener); }; };
const none: CustomEmoji[] = [];
export const useCustomEmoji = () => useSyncExternalStore(subscribe, () => list || none);
/** Exact name first, then names that start with the words, then the rest that contain them. */
export function searchCustom(emojis: CustomEmoji[], query: string, limit = 12) {
  const needle = query.toLowerCase().replace(/^:|:$/g, '').replace(/[\s-]+/g, '_'); if (!needle) return emojis.slice(0, limit);
  return emojis.map(emoji => ({ emoji, rank: emoji.name === needle ? 0 : emoji.name.startsWith(needle) ? 1 : emoji.name.split('_').some(part => part.startsWith(needle)) ? 2 : emoji.name.includes(needle) ? 3 : -1 })).filter(entry => entry.rank >= 0).sort((a, b) => a.rank - b.rank || a.emoji.name.localeCompare(b.emoji.name)).slice(0, limit).map(entry => entry.emoji);
}
/** The inline picture that stands for an own emoji in a page. */
export const emojiNode = (emoji: CustomEmoji) => ({ type: 'pageIcon', attrs: { src: emoji.icon, alt: `:${emoji.name}:` } });
