import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import { useIncomingShare } from 'expo-sharing';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { appendToPage, createPage, importAudio, type NoteNode, uploadAsset } from '@/core';
import { openPage } from '@/pages/actions';
import { PagePicker } from '@/pages/PagePicker';
import { ActionList } from '@/ui/ActionList';
import { Notice } from '@/ui/Notice';
import { openSheet } from '@/ui/sheets';
import { showError, showToast } from '@/ui/toast';
import { openResult } from '@/voice/session';
import { WordShapes } from '@/voice/WordShapes';

/** What another app sent. Audio is written down; text and pictures ask where they should go. */
export default function Shared() {
  const { sharedPayloads, resolvedSharedPayloads: items, isResolving, error, clearSharedPayloads } = useIncomingShare(), insets = useSafeAreaInsets(), taken = useRef(false);
  useEffect(() => {
    if (isResolving || error || taken.current || (sharedPayloads.length && !items.length)) return;
    taken.current = true;
    const take = async () => {
      // Links and text have no file; everything else does.
      const sound = items.filter(item => item.contentUri && (item.contentType === 'audio' || item.contentMimeType?.startsWith('audio/') || item.contentMimeType === 'application/ogg'));
      const pictures = items.filter(item => item.contentUri && item.contentType === 'image'), words = items.filter(item => item.shareType === 'text' || item.shareType === 'url').map(item => item.value).filter(Boolean).join('\n\n');
      const receive = async () => ({
        recordings: await Promise.all(sound.map(item => importAudio({ uri: item.contentUri!, mime: item.contentMimeType ?? undefined, name: item.originalName ?? undefined }))),
        images: await Promise.all(pictures.map(async (item, index) => {
          const name = item.originalName ?? new File(item.contentUri!).name, copy = new File(Paths.cache, `shared-${Date.now()}-${index}`);
          await new File(item.contentUri!).copy(copy, { overwrite: true });
          return { uri: copy.uri, name, mime: item.contentMimeType ?? 'image/jpeg' };
        })),
      });
      // Clearing the share deletes its files, so ours are made first.
      const { recordings, images } = await receive().catch(() => { throw new Error('This file could not be read. Save it on the phone first, then share it from there.'); }).finally(() => { clearSharedPayloads(); router.replace('/'); });
      if (!recordings.length && !images.length && !words) { showToast('LocalFlow can take voice messages, text and pictures.'); return; }
      if (recordings.length === 1) openResult(recordings[0].id); else if (recordings.length) router.push('/recordings');
      if (!images.length && !words) return;
      const content = async () => {
        const made = await Promise.all(images.map(uploadAsset));
        return [words, ...made.map(asset => `![${asset.name.replace(/[[\]]/g, '')}](${asset.url})`)].filter(Boolean).join('\n\n');
      };
      const toPage = async (node?: NoteNode) => { try { if (node) { await appendToPage(node.id, await content()); showToast(`Added to ${node.label}`, { label: 'Open', run: () => openPage(node.id) }); } else openPage(await createPage({ content: await content() })); } catch (problem) { showError(problem); } };
      openSheet(<ActionList title={images.length ? 'Where should the picture go?' : 'Where should the text go?'} actions={[
        { icon: 'note', label: 'New page', run: () => void toPage() },
        { icon: 'plus', label: 'Add to a page', run: () => openSheet(<PagePicker title="Add to a page" notesOnly onPick={node => { if (node) void toPage(node); }} />, { tall: true }) },
      ]} />);
    };
    take().catch(showError);
  }, [clearSharedPayloads, error, isResolving, items, sharedPayloads]);
  return (
    <View style={{ flex: 1, paddingTop: insets.top + 60 }}>
      {error ? <Notice title="This could not be opened" text={error.message} action={{ label: 'Go to pages', run: () => { clearSharedPayloads(); router.replace('/'); } }} /> : <View style={{ paddingHorizontal: 24 }}><WordShapes id="shared" height={18} /></View>}
    </View>
  );
}
