import type { SharePayload, ResolvedSharePayload } from 'expo-sharing';
import type { CoreActions, NoteNode } from './types';

export type SharedFile = { uri: string; name: string; mime: string };
type Payload = SharePayload & Partial<ResolvedSharePayload>;
export const isWords = (item: Payload) => item.shareType === 'url' || item.shareType === 'text';

// URL resolution in expo-sharing requests the website. Keep the supplied URL
// verbatim instead, even when the website cannot be reached.
export function classifyShare(items: Payload[]) {
  const files: SharedFile[] = [], words: string[] = [];
  for (const item of items) {
    if (isWords(item)) { if (item.value) words.push(item.value); continue; }
    const uri = item.contentUri ?? item.value;
    if (!uri.startsWith('file:')) throw new Error('Save this file on your phone before sharing it.');
    const name = item.originalName || decodeURIComponent(uri.split('/').pop() || 'File');
    const mime = item.contentMimeType || item.mimeType || (item.shareType === 'image' ? 'image/jpeg' : 'application/octet-stream');
    files.push({ uri, name: name.slice(-180), mime });
  }
  if (!words.length && !files.length) throw new Error('There was nothing to save.');
  return { files, words: words.join('\n\n') };
}

export async function saveShare(core: Pick<CoreActions, 'uploadAsset' | 'appendToPage' | 'createPage'>,
  { files, words }: ReturnType<typeof classifyShare>, target?: NoteNode) {
  if (target?.presentation?.locked) throw new Error('Unlock this page before editing.');
  const discard: (() => void)[] = [];
  try {
    const parts = [words];
    for (const file of files) {
      const asset = await core.uploadAsset({ ...file, defer: true });
      if (asset.discard) discard.push(asset.discard);
      const label = asset.name.replace(/[\[\]\\\r\n]/g, '') || 'File';
      parts.push(`${asset.mime.startsWith('image/') ? '!' : ''}[${label}](${asset.url})`);
    }
    const content = parts.filter(Boolean).join('\n\n');
    if (target?.kind === 'note') { await core.appendToPage(target.id, content); return target.id; }
    // A database row is a child note. createPage supports local IDs and the
    // outbox, including when the database itself hasn't reached the desktop.
    const label = words.trim().split('\n')[0]?.slice(0, 80) || files[0]?.name;
    return await core.createPage({ label, parentId: target?.id, content });
  } catch (error) {
    for (const remove of discard) remove();
    throw error;
  }
}

export function appendedBlock(part: string) {
  const file = /^(!?)\[([^\]]+)\]\((localflow-asset:\/\/\S+)\)$/.exec(part);
  if (file) return file[1] ? { type: 'image', attrs: { src: file[3], alt: file[2] } }
    : { type: 'attachment', attrs: { href: file[3], title: file[2] } };
  const link = /^https?:\/\/\S+$/i.test(part) ? { marks: [{ type: 'link', attrs: { href: part } }] } : {};
  return { type: 'paragraph', content: [{ type: 'text', text: part, ...link }] };
}
