// The one place that knows how a shortcut is written on each system.
export const isMac = navigator.platform.startsWith('Mac');
const symbols: Record<string, string> = isMac
  ? { Mod: '⌘', Alt: '⌥', Shift: '⇧', Ctrl: '⌃', Enter: '↩', Delete: '⌫', ArrowUp: '↑', ArrowDown: '↓' }
  : { Mod: 'Ctrl', Delete: 'Del', ArrowUp: '↑', ArrowDown: '↓' };
/** keyLabel('Mod+Shift+M') is ⇧⌘M on a Mac and Ctrl+Shift+M on Windows. */
export function keyLabel(keys: string) {
  const parts = keys.split('+');
  if (!isMac) return parts.map(part => symbols[part] || part).join('+');
  const order = ['Ctrl', 'Alt', 'Shift', 'Mod'], modifiers = order.filter(name => parts.includes(name)).map(name => symbols[name]).join('');
  return modifiers + parts.filter(part => !order.includes(part)).map(part => symbols[part] || part).join('');
}
/** Turn into: Cmd+Option+number on a Mac, Ctrl+Shift+number on Windows. */
export const numberKeys = isMac ? 'Mod+Alt+' : 'Mod+Shift+';
export const modKey = (event: { metaKey: boolean; ctrlKey: boolean }) => isMac ? event.metaKey : event.ctrlKey;

/** Notes feature methods of areas that may not be present in this build. */
export const callNotes = <T = unknown>(name: string, value: unknown = {}) => (window.localflow.notesCall as unknown as (name: string, value: unknown) => Promise<T>)(name, value);
export const missingMethod = (error: unknown) => /Unknown notes operation/.test(String(error));
/** A Tauri failure arrives as "Error: …" text. */
export const message = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/^(Error: )+/, '');
