export type Emoji = { char: string; name: string; words: string; group: number; skins?: string[] };
export const emojiGroups = ['Smileys', 'People', '', 'Animals and nature', 'Food and drink', 'Travel and places', 'Activities', 'Objects', 'Symbols', 'Flags'];
let list: Promise<Emoji[]> | undefined;
export const loadEmoji = () => list ||= import('../../../assets/emoji.json').then(module => (module.default as unknown as [string, string, string, number, string[]?][]).map(([char, name, words, group, skins]) => ({ char, name, words, group, skins })));
let ready: Emoji[] | null = null;
/** Null while the list is still loading. */
export const emojiNow = () => { if (!ready) void loadEmoji().then(emojis => { ready = emojis; }); return ready; };
const read = (key: string) => { try { return localStorage.getItem(key) || ''; } catch { return ''; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Only a convenience. */ } };
export const skinTone = () => Number(read('localflow.notes.skin-tone')) || 0;
export const setSkinTone = (tone: number) => write('localflow.notes.skin-tone', String(tone));
export const withTone = (emoji: Emoji, tone = skinTone()) => tone && emoji.skins?.[tone - 1] || emoji.char;
export const recentEmoji = () => read('localflow.notes.recent-emoji').split(' ').filter(Boolean);
export const rememberEmoji = (char: string) => write('localflow.notes.recent-emoji', [char, ...recentEmoji().filter(value => value !== char)].slice(0, 24).join(' '));
/** Names that start with the words first, then other words. */
export function searchEmoji(emojis: Emoji[], query: string, limit = 60) {
  const needle = query.toLowerCase().replace(/[_-]+/g, ' ').trim(); if (!needle) return emojis.slice(0, limit);
  const parts = needle.split(' '), found: [number, Emoji][] = [];
  for (const emoji of emojis) {
    const words = emoji.words.replace(/_/g, ' '), all = `${emoji.name} ${words}`.toLowerCase().split(' ');
    if (!parts.every(part => all.some(word => word.startsWith(part)))) continue;
    found.push([emoji.words.split(' ', 1)[0].replace(/_/g, ' ') === needle || emoji.name === needle ? -1 : emoji.words.split(' ').some(word => word.replace(/_/g, ' ') === needle) ? 0 : emoji.name.toLowerCase().startsWith(needle) ? 1 : words.startsWith(needle) ? 2 : 3, emoji]);
  }
  return found.sort((a, b) => a[0] - b[0]).slice(0, limit).map(entry => entry[1]);
}
