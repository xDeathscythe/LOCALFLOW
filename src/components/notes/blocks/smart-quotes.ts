// Curly quotes and apostrophes while typing, when switched on in Notes settings > Emoji and typing.
// Backspace right after turns the curly mark back into the straight one; code stays untouched.
import { Extension, InputRule } from '@tiptap/core';
import type { EditorState } from '@tiptap/pm/state';
import { workspaceNow } from '../workspace/data';

export const smartQuotesOn = () => workspaceNow().settings.smartQuotes === true;
const inCode = (state: EditorState) => { const { $from } = state.selection; return Boolean($from.parent.type.spec.code) || [...(state.storedMarks || $from.marks())].some(mark => mark.type.spec.code || mark.type.name === 'code'); };
const rule = (find: RegExp, char: string) => new InputRule({ find, handler: ({ state, range }) => { if (!smartQuotesOn() || inCode(state)) return null; state.tr.insertText(char, range.to); } });
/** After a space, the start of a line or an opening bracket a quote opens; anywhere else it closes. */
const opening = '(?:^|[\\s([{\\u2014\\u2013\\u201c\\u2018-])';
export const SmartQuotes = Extension.create({
  name: 'smartQuotes',
  addInputRules: () => [rule(new RegExp(`${opening}"$`), '\u201c'), rule(/"$/, '\u201d'), rule(new RegExp(`${opening}'$`), '\u2018'), rule(/'$/, '\u2019')],
});
