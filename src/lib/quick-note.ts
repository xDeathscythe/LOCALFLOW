import type { JSONContent } from '@tiptap/core';
import type { MarkdownNote } from './workspace';

export type NoteBody = { content: string; document?: JSONContent };
export type NotesApi = {
  read: (id: string) => Promise<MarkdownNote>;
  create: (value: NoteBody & { label: string }) => Promise<MarkdownNote>;
  save: (value: MarkdownNote) => Promise<MarkdownNote>;
};

const UNTITLED = 'Quick note';
const LABEL_LENGTH = 80;
const text = (node: JSONContent): string => node.type === 'text' ? node.text || '' : node.type === 'hardBreak' ? '\n' : (node.content || []).map(text).join('');
const lines = (node: JSONContent): string[] => node.content?.some(child => child.type !== 'text' && child.type !== 'hardBreak') ? node.content.flatMap(lines) : text(node).split('\n');

// The first line names the page, like in other quick note apps.
export function noteLabel({ content, document }: NoteBody) {
  const first = (document ? lines(document) : content.split('\n')).map(line => line.replace(/\s+/g, ' ').trim()).find(Boolean) || UNTITLED;
  const characters = [...first];
  return characters.length > LABEL_LENGTH ? characters.slice(0, LABEL_LENGTH - 1).join('').trimEnd() + '…' : first;
}

// The page behind the floating note. It is created with the first text and saved in the normal Notes store.
export class QuickNoteDraft {
  note: MarkdownNote | null = null;
  private api: NotesApi;
  private unsaved: (() => NoteBody) | null = null;
  private saving: Promise<void> | null = null;
  private label = '';
  constructor(api: NotesApi) { this.api = api; }

  get dirty() { return Boolean(this.unsaved || this.saving); }
  change(read: () => NoteBody) { this.unsaved = read; }

  // Resolves when everything typed so far is stored. After a failure the text stays unsaved, so it can be tried again.
  async flush(): Promise<void> {
    while (this.unsaved || this.saving) {
      if (!this.saving) {
        const body = this.unsaved!();
        this.unsaved = null;
        this.saving = this.store(body).catch(error => { this.unsaved ||= () => body; throw error; }).finally(() => { this.saving = null; });
      }
      await this.saving;
    }
  }

  private async create(body: NoteBody) {
    this.label = noteLabel(body);
    this.note = await this.api.create({ ...body, label: this.label });
  }
  private async store(body: NoteBody) {
    const { note } = this;
    if (!note) { if (body.content.trim()) await this.create(body); return; }
    const write = async (base: MarkdownNote) => {
      // A page that was renamed in Notes keeps its name.
      const label = base.label === this.label ? noteLabel(body) : base.label;
      this.note = await this.api.save({ ...base, ...body, label, html: undefined });
      if (base.label === this.label) this.label = label;
    };
    try { await write(note); } catch (error) {
      const reason = String(error);
      if (!/changed elsewhere|Note not found|Unlock this page/.test(reason)) throw error;
      // The page has other text now, or none: both versions are kept.
      const latest = await this.api.read(note.id).catch(() => null);
      const renamed = latest && /changed elsewhere/.test(reason) && latest.content === note.content && JSON.stringify(latest.document || null) === JSON.stringify(note.document || null);
      if (renamed) await write(latest);
      else await this.create(body);
    }
  }

  // Follows changes made in Notes. Returns what the editor should show now, or null when it is current.
  async refresh(ids?: string[]): Promise<NoteBody | null> {
    const { note } = this;
    if (!note || this.dirty || (ids?.length && !ids.includes(note.id))) return null;
    let latest: MarkdownNote | null;
    try { latest = await this.api.read(note.id); } catch (error) {
      if (!/Note not found/.test(String(error))) throw error;
      latest = null;
    }
    if (this.note !== note || this.dirty || latest?.revision === note.revision) return null;
    this.note = latest;
    return latest ? { content: latest.content, document: latest.document } : { content: '' };
  }

  async startNew() { await this.flush(); this.note = null; this.label = ''; }
}
