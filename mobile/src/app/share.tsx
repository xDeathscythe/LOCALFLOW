import { router, useFocusEffect } from 'expo-router';
import { clearSharedPayloads, getResolvedSharedPayloadsAsync, getSharedPayloads } from 'expo-sharing';
import { useCallback, useRef, useState } from 'react';
import { Platform, ScrollView } from 'react-native';
import { appendToPage, createPage, importAudio, type NoteNode, uploadAsset, useTree } from '@/core';
import { classifyShare, isWords, saveShare } from '@/core/shared';
import { PagePicker } from '@/pages/PagePicker';
import { Button } from '@/ui/Button';
import { Glass } from '@/ui/Glass';
import { openSheet } from '@/ui/sheets';
import { T } from '@/ui/Text';
import { showError } from '@/ui/toast';
import { openResult } from '@/voice/session';

export default function Shared() {
  const { ready } = useTree(), [share, setShare] = useState<ReturnType<typeof classifyShare>>();
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), saving = useRef(false);
  useFocusEffect(useCallback(() => {
    let here = true;
    const read = async () => {
      const raw = getSharedPayloads();
      // iOS already copied its files into the app group. Android stream URIs
      // need resolving to files. Plain links should never cause a network fetch.
      const items = Platform.OS === 'android' && !raw.every(isWords) ? await getResolvedSharedPayloadsAsync() : raw;
      if (here) setShare(classifyShare(items));
    };
    read().catch(reason => { if (here) setError(reason.message); });
    return () => { here = false; };
  }, []));
  const cancel = () => { clearSharedPayloads(); router.replace('/'); };
  const save = async (target?: NoteNode, transcribe = false) => {
    if (!share || saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      if (transcribe) {
        const recordings = await Promise.all(share.files.map(importAudio));
        clearSharedPayloads();
        router.replace('/recordings');
        if (recordings.length === 1) openResult(recordings[0].id);
      } else {
        const id = await saveShare({ uploadAsset, appendToPage, createPage }, share, target);
        // Clear the originals only after all copies and the page are durable.
        clearSharedPayloads();
        router.replace({ pathname: '/page/[id]', params: { id } });
      }
    } catch (problem) { saving.current = false; setBusy(false); showError(problem); }
  };
  const pick = (database: boolean) => openSheet(<PagePicker title={database ? 'Choose a database' : 'Choose a page'}
    notesOnly={!database} databasesOnly={database} onPick={node => { if (node) void save(node); }} />, { tall: true });
  const sound = share && !share.words && share.files.every(file => file.mime.startsWith('audio/') || file.mime === 'application/ogg');
  return <Glass>
    <ScrollView contentContainerStyle={{ padding: 24, gap: 12 }}>
      <T variant="display" accessibilityRole="header">Save to LocalFlow</T>
      <T tone="soft" numberOfLines={5}>{error || (share ? [share.words, ...share.files.map(file => file.name)].filter(Boolean).join('\n') : 'Opening…')}</T>
      {share && ready && <>
        <Button label={busy ? 'Saving…' : 'New page'} disabled={busy} onPress={() => void save()} />
        <Button quiet label="Add to a page" disabled={busy} onPress={() => pick(false)} />
        <Button quiet label="New database row" disabled={busy} onPress={() => pick(true)} />
        {sound && <Button quiet icon="mic" label="Transcribe audio" disabled={busy} onPress={() => void save(undefined, true)} />}
      </>}
      <Button quiet label="Cancel" disabled={busy} onPress={cancel} />
    </ScrollView>
  </Glass>;
}
