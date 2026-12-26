import { isMac } from '../blocks/platform';
/** Shortcuts of the whole Notes area, for the settings page. The ones of the text are in the editor's own list. */
export const shortcuts: [keys: string, label: string][] = [
  ['Mod+K', 'Search and commands'], [`${isMac ? 'Ctrl' : 'Alt'}+Shift+1`, 'First to ninth workspace'], [`${isMac ? 'Ctrl' : 'Alt'}+Shift+[`, 'Previous workspace'], [`${isMac ? 'Ctrl' : 'Alt'}+Shift+]`, 'Next workspace'], ['Mod+P', 'Search'], ['Mod+N', 'New page'], ['Mod+Shift+N', 'New window'], ['Mod+T', 'New tab'], ['Mod+W', 'Close tab'], ['Mod+Shift+T', 'Open the closed tab again'], ['Ctrl+Tab', 'Next tab'], ['Ctrl+Shift+Tab', 'Previous tab'], ['Mod+1', 'First to eighth tab, 9 for the last'],
  ['Mod+[', 'Back'], ['Mod+]', 'Forward'], ['Mod+Shift+U', 'Up to the page above'], ['Mod+\\', 'Show or hide the sidebar'], ['Mod+L', 'Copy link to the page'], ['Mod+Shift+P', 'Move the page'], ['Mod+D', 'Duplicate the page'], ['Mod+S', 'Save now'], [isMac ? 'Mod+Alt+P' : 'Ctrl+Alt+P', 'Present the page'], ['Mod+Shift+L', 'Light or dark'], ['Mod+=', 'Larger'], ['Mod+-', 'Smaller'], ['Mod+0', 'Normal size'],
];
