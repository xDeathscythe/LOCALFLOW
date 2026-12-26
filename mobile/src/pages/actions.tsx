import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { Share, View } from 'react-native';
import { createPage, moveNode, type NodeKind, type NoteNode, removeNode, renameNode, restoreNode, setSettings, usePage, useSettings } from '@/core';
import { ActionList } from '@/ui/ActionList';
import { NameSheet } from '@/ui/NameSheet';
import { openSheet } from '@/ui/sheets';
import { T } from '@/ui/Text';
import { showError, showToast } from '@/ui/toast';
import { ago } from '@/ui/time';
import { offerMeeting } from '@/voice/RoomMeetings';
import { PageIcon } from './PageIcon';
import { PagePicker } from './PagePicker';

export const openPage = (id: string, params: Record<string, string> = {}) => router.push({ pathname: '/page/[id]', params: { id, ...params } });

export async function newPage(parentId?: string, kind: NodeKind = 'note') {
  try { const id = await createPage({ parentId, kind }); openPage(id, { new: '1' }); } catch (error) { showError(error); }
}
export function toggleFavorite(id: string, favorites: string[]) {
  setSettings({ favorites: favorites.includes(id) ? favorites.filter(value => value !== id) : [...favorites, id] });
}
export async function removePage(node: Pick<NoteNode, 'id' | 'label'>) {
  try { await removeNode(node.id); showToast(`${node.label || 'Untitled'} was deleted`, { label: 'Undo', run: () => void restoreNode(node.id).catch(showError) }); } catch (error) { showError(error); }
}
const rename = (node: NoteNode) => openSheet(<NameSheet title="Rename" value={node.label} action="Save name" onDone={label => void renameNode(node.id, label).catch(showError)} />);
const move = (node: NoteNode) => openSheet(
  <PagePicker title={`Move ${node.label || 'this page'} to`} without={node.id} top="The first level, not inside a page" onPick={target => void moveNode(node.id, target?.id).then(() => showToast(target ? `Moved to ${target.label}` : 'Moved to the first level'), showError)} />, { tall: true });

const asMarkdown = (label: string, content: string) => `# ${label || 'Untitled'}\n\n${content}`;
export async function exportMarkdown(label: string, content: string) {
  try {
    // Characters no file system accepts.
    const name = (label || 'Untitled').replace(/[\\/:*?"<>|\p{Cc}]/gu, ' ').trim().slice(0, 80), file = new File(Paths.cache, `${name || 'Untitled'}.md`);
    file.create({ overwrite: true }); await file.write(asMarkdown(label, content));
    await Sharing.shareAsync(file.uri, { mimeType: 'text/markdown', UTI: 'net.daringfireball.markdown', dialogTitle: name });
  } catch (error) { showError(error); }
}

/** Everything one can do with a page. `inside` is true when the page itself is open. */
export const openPageActions = (node: NoteNode, inside = false) => openSheet(<PageActions node={node} inside={inside} />);

function PageActions({ node, inside }: { node: NoteNode; inside: boolean }) {
  const { favorites } = useSettings(), { page } = usePage(node.id), favorite = favorites.includes(node.id), text = node.kind === 'note' && page ? page : undefined;
  return (
    <ActionList
      head={<View style={{ flexDirection: 'row', gap: 14, alignItems: 'center', paddingHorizontal: 24, paddingBottom: 12 }}>
        <PageIcon node={node} size={26} />
        <View style={{ flex: 1 }}><T variant="heading" accessibilityRole="header" numberOfLines={2}>{node.label || 'Untitled'}</T><T variant="small" tone="soft">{node.updatedAt ? `Edited ${ago(node.updatedAt)}` : 'Not edited yet'}</T></View>
      </View>}
      actions={[
        !inside && { icon: 'open', label: 'Open', run: () => openPage(node.id) },
        node.kind === 'note' && { icon: 'mic', label: 'Record a meeting', run: () => offerMeeting(node.id) },
        { icon: 'star', label: favorite ? 'Remove from favourites' : 'Add to favourites', run: () => toggleFavorite(node.id, favorites) },
        node.kind !== 'database' && !node.presentation?.locked && { icon: 'plus', label: 'New page inside', run: () => void newPage(node.id) },
        !node.presentation?.locked && { icon: 'rename', label: 'Rename', run: () => rename(node) },
        !node.presentation?.locked && { icon: 'move', label: 'Move', run: () => move(node) },
        text && { icon: 'duplicate', label: 'Duplicate', run: () => void createPage({ label: `${node.label} (copy)`, parentId: node.parentId, content: text.content }).then(id => showToast('Duplicated', { label: 'Open', run: () => openPage(id) }), showError) },
        text && { icon: 'share', label: 'Share as text', run: () => void Share.share({ title: node.label, message: asMarkdown(text.label, text.content) }).catch(showError) },
        text && { icon: 'copy', label: 'Copy as Markdown', run: () => void Clipboard.setStringAsync(asMarkdown(text.label, text.content)).then(() => showToast('Copied'), showError) },
        text && { icon: 'export', label: 'Export as a Markdown file', run: () => void exportMarkdown(text.label, text.content) },
        !node.presentation?.locked && { icon: 'trash', label: 'Delete', danger: true, run: () => { if (inside) router.back(); void removePage(node); } },
      ]} />
  );
}
