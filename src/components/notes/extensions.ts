import { Node, mergeAttributes, type Extensions } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { TableKit } from '@tiptap/extension-table';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import TextAlign from '@tiptap/extension-text-align';
import { FontFamily, FontSize, LineHeight, TextStyle } from '@tiptap/extension-text-style';
import { DatabaseEmbed } from './DatabaseEmbed';
import { BlockAppearance } from './block-appearance';
import { BlockMetadata } from './block-metadata';
import { Attachment } from './blocks/attachment';
import { NoteBridge, type Bridge } from './blocks/bridge';
import { NoteCode } from './blocks/code';
import { NoteImage } from './blocks/image';
import { Callout, Column, Columns, Quote, Toggle, ToggleContent, ToggleSummary } from './blocks/layout-nodes';
import { HtmlBlock } from './blocks/html';
import { MeetingBlock } from './blocks/meeting';
import { NoteBoxes } from './blocks/markdown';
import { CommentMark, Deletion, Insertion, NoteLink, TextColor, TextHighlight } from './blocks/marks';
import { NoteBlockMath, NoteInlineMath } from './blocks/math';
import { Mention } from './blocks/mention';
import { AiBlock, Breadcrumb, ButtonBlock, PageLink, SyncedBlock, Tab, TableOfContents, Tabs } from './blocks/structure';
import { Bookmark, EmbedBlock } from './blocks/web';
import { assetUrl } from '../../lib/asset-url';
import { SmartQuotes } from './blocks/smart-quotes';

/** A small picture in the text: icons of imported pages and own emoji. */
const PageIcon = Node.create({
  name: 'pageIcon', group: 'inline', inline: true, atom: true, priority: 1100,
  addAttributes: () => ({ src: { default: '', parseHTML: element => element.getAttribute('data-asset-src') || element.getAttribute('src') }, alt: { default: '' } }), parseHTML: () => [{ tag: 'img.icon' }, { tag: 'img[data-type="page-icon"]' }],
  renderHTML: ({ HTMLAttributes }) => ['img', mergeAttributes(HTMLAttributes, { src: assetUrl(HTMLAttributes.src), 'data-asset-src': HTMLAttributes.src, 'data-type': 'page-icon', width: 18, height: 18 })],
  renderMarkdown: node => node.attrs?.alt || '',
});
// Markdown remains readable; rich structure is also saved with a matching Markdown revision.
export const noteExtensions = (openNote?: (id: string) => void, bridge: Bridge = { openNote }): Extensions => [
  StarterKit.configure({ link: false, codeBlock: false, blockquote: false, dropcursor: false }),
  NoteLink.configure({ openOnClick: false, protocols: ['localflow-note', 'localflow-asset', 'localflow-date', 'localflow-person', 'localflow-agent'] }),
  Markdown, NoteBridge.configure({ bridge: () => bridge }), NoteBoxes, Quote, NoteCode, SmartQuotes,
  TableKit.configure({ table: { resizable: true } }), TaskList, TaskItem.configure({ nested: true }),
  Toggle.configure({ persist: true }), ToggleSummary, ToggleContent, NoteImage.configure({ allowBase64: false }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }), TextStyle, FontFamily, FontSize, LineHeight, TextColor, TextHighlight, NoteInlineMath, NoteBlockMath,
  Callout, Columns, Column, Tabs, Tab, Attachment, Bookmark, EmbedBlock, HtmlBlock, TableOfContents, Breadcrumb, PageLink, ButtonBlock, AiBlock, MeetingBlock, Mention, PageIcon,
  CommentMark, Insertion, Deletion, BlockAppearance, BlockMetadata, SyncedBlock.configure({ openNote }), DatabaseEmbed.configure({ openNote }),
];
