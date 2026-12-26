import type { Extensions } from '@tiptap/core';
import { noteSchema } from './note-schema';
import { DatabaseEmbed } from './DatabaseEmbed';
import { Attachment } from './blocks/attachment';
import { NoteBridge, type Bridge } from './blocks/bridge';
import { NoteCode } from './blocks/code';
import { NoteImage } from './blocks/image';
import { Callout, Toggle } from './blocks/layout-nodes';
import { HtmlBlock } from './blocks/html';
import { MeetingBlock } from './blocks/meeting';
import { NoteBlockMath, NoteInlineMath } from './blocks/math';
import { Mention } from './blocks/mention';
import { AiBlock, Breadcrumb, ButtonBlock, PageLink, SyncedBlock, TableOfContents, Tabs } from './blocks/structure';
import { Bookmark, EmbedBlock } from './blocks/web';
import { SmartQuotes } from './blocks/smart-quotes';

/** Only the views and editor behaviour are specific to the desktop. */
export function noteExtensions(openNote?: (id: string) => void, bridge: Bridge = { openNote }): Extensions {
  const views = [NoteCode, Toggle.configure({ persist: true }), NoteImage.configure({ allowBase64: false }), NoteInlineMath, NoteBlockMath,
    Callout, Tabs, Attachment, Bookmark, EmbedBlock, HtmlBlock, TableOfContents, Breadcrumb, PageLink, ButtonBlock, AiBlock, MeetingBlock, Mention,
    SyncedBlock.configure({ openNote }), DatabaseEmbed.configure({ openNote })];
  const byName = new Map(views.map(extension => [extension.name, extension]));
  return [...noteSchema().map(extension => byName.get(extension.name) ?? extension), NoteBridge.configure({ bridge: () => bridge }), SmartQuotes];
}
