import { Mark, mergeAttributes } from '@tiptap/core';
import Link from '@tiptap/extension-link';
import { BackgroundColor, Color } from '@tiptap/extension-text-style';
import { mentionFromLink } from './mention-schema';

// Text colors are stored as the hex values of earlier versions and shown in the shade that fits the theme.
export const textColors: Record<string, string> = { gray: '#a0a0a0', brown: '#a77b61', orange: '#d99b52', yellow: '#d8bd65', green: '#70af8b', blue: '#76aadd', purple: '#ad89d3', pink: '#d988b1', red: '#dd7878' };
const names = new Map(Object.entries(textColors).map(([name, hex]) => [hex, name]));
const stored = (value?: string | null) => { const hex = /^var\(--note-\w+(?:-fill)?,\s*(#\w+)\)$/.exec((value || '').trim())?.[1] || value || null; return hex?.replace(/['"]+/g, '') || null; };
const styleOf = (element: HTMLElement, name: string) => new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, 'i').exec(element.getAttribute('style') || '')?.[1].trim();
export const TextColor = Color.extend({ addGlobalAttributes() { return [{ types: ['textStyle'], attributes: { color: { default: null, parseHTML: element => stored(styleOf(element, 'color')), renderHTML: attrs => attrs.color ? { style: `color: ${names.has(attrs.color) ? `var(--note-${names.get(attrs.color)}, ${attrs.color})` : attrs.color}` } : {} } } }]; } });
/** Highlights are the same colors with a quarter of their strength. */
export const highlight = (name: string) => `${textColors[name]}40`;
export const TextHighlight = BackgroundColor.extend({ addGlobalAttributes() { return [{ types: ['textStyle'], attributes: { backgroundColor: { default: null, parseHTML: element => stored(styleOf(element, 'background-color') || styleOf(element, 'background')), renderHTML: attrs => attrs.backgroundColor ? { style: `background-color: ${attrs.backgroundColor}` } : {} } } }]; } });

export const NoteLink = Link.extend({
  // A link never grows when typing after it.
  inclusive: false,
  parseMarkdown(token, helpers) {
    const mention = mentionFromLink(token.href || '', token.title, (token.text || '').replace(/\\([[\]\\])/g, '$1'));
    return mention ? helpers.createNode('mention', mention) : (this as unknown as { parent: NonNullable<typeof Link.config.parseMarkdown> }).parent(token, helpers);
  },
});

/** Text with a discussion; the thread itself is stored beside the page. */
export const CommentMark = Mark.create({
  name: 'comment', inclusive: false, excludes: '', keepOnSplit: false,
  addAttributes: () => ({ thread: { default: null, parseHTML: element => element.getAttribute('data-comment-thread'), renderHTML: attrs => ({ 'data-comment-thread': attrs.thread }) } }),
  parseHTML: () => [{ tag: 'span[data-comment-thread]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { class: 'noteCommentMark' }), 0],
  renderMarkdown: (node, helpers) => helpers.renderChildren(node.content || []),
});
const suggestion = (name: 'insertion' | 'deletion', tag: 'ins' | 'del') => Mark.create({
  name, inclusive: name === 'insertion', excludes: name === 'insertion' ? 'deletion' : 'insertion', priority: 1200,
  addAttributes: () => ({ id: { default: null, parseHTML: element => element.getAttribute('data-suggestion'), renderHTML: attrs => ({ 'data-suggestion': attrs.id }) }, by: { default: null, parseHTML: element => element.getAttribute('data-by'), renderHTML: attrs => attrs.by ? { 'data-by': attrs.by } : {} }, at: { default: null, parseHTML: element => element.getAttribute('data-at'), renderHTML: attrs => attrs.at ? { 'data-at': attrs.at } : {} } }),
  parseHTML: () => [{ tag: `${tag}[data-suggestion]`, priority: 100 }],
  renderHTML: ({ HTMLAttributes }) => [tag, HTMLAttributes, 0],
  renderMarkdown: (node, helpers) => `<${tag} data-suggestion="${String(node.attrs?.id || '').replace(/[^\w-]/g, '')}">${helpers.renderChildren(node.content || [])}</${tag}>`,
});
/** Suggested edits: added text and text to remove, until somebody accepts or rejects them. */
export const Insertion = suggestion('insertion', 'ins');
export const Deletion = suggestion('deletion', 'del');
