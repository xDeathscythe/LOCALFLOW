import type { PaletteCommand } from './Palette';

/** Commands of the view in front, which the search (Mod+K) shows before pages. The calendar registers its own. */
export type ContextCommands = { label: string; commands: (query: string) => PaletteCommand[] };
let current: ContextCommands | null = null;
export const setContextCommands = (value: ContextCommands | null) => { current = value; };
export const contextCommands = () => current;
