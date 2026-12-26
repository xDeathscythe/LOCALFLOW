import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { assetFile, savePage, uploadAsset, useLink, useNode, usePage, useSettings } from '@/core';
import { ROW_STRIP, RowStrip } from '@/database/RowStrip';
import { PageEditor, type PageEditorRef } from '@/editor';
import { IconButton } from '@/ui/Button';
import { useEndSpace } from '@/ui/dock-space';
import { Notice } from '@/ui/Notice';
import { useTheme } from '@/ui/theme';
import { showError } from '@/ui/toast';
import { TOP_BAR, TopBar } from '@/ui/TopBar';
import { setOpenPage } from '@/voice/session';
import { WordShapes } from '@/voice/WordShapes';
import { openPage, openPageActions, toggleFavorite } from './actions';
import { ConflictBar } from './ConflictBar';

const openLink = (url: string) => void (/^https?:/i.test(url) ? openBrowserAsync(url) : Linking.openURL(url)).catch(showError);
async function pickImage() {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: .9 }), file = picked.assets?.[0];
  if (!file) return null;
  const { url, name } = await uploadAsset({ uri: file.uri, name: file.fileName ?? 'image.jpg', mime: file.mimeType ?? 'image/jpeg' });
  return { url, name };
}

/** One page, open for writing. */
export function NoteScreen({ id, fresh }: { id: string; fresh?: boolean }) {
  const { page, loading, error } = usePage(id), node = useNode(id), parent = useNode(node?.parentId ?? ''), link = useLink(), { favorites } = useSettings(), { name, colors } = useTheme();
  const insets = useSafeAreaInsets(), space = useEndSpace(), editor = useRef<PageEditorRef>(null), [y, setY] = useState(0), [extra, setExtra] = useState(0);
  const isRow = parent?.kind === 'database', locked = page?.presentation?.locked, head = insets.top + TOP_BAR + (isRow ? ROW_STRIP : 0) + (page?.conflict ? extra : 0), favorite = favorites.includes(id);
  useFocusEffect(useCallback(() => { setOpenPage(id); return () => { setOpenPage(undefined); void editor.current?.flush().catch(showError); }; }, [id]));
  const ready = Boolean(page);
  useEffect(() => { if (fresh && ready) { const timer = setTimeout(() => editor.current?.focus(), 350); return () => clearTimeout(timer); } }, [fresh, ready]);
  return (
    <View style={{ flex: 1 }}>
      {page ? <PageEditor ref={editor} page={page} parentLabel={parent?.label} theme={name} editable={!locked} topInset={head} bottomInset={space} onScroll={to => setY(to)}
          onChange={change => void savePage({ id, ...change }).catch(showError)} onOpenPage={openPage} onOpenLink={openLink} assetFile={url => assetFile(id, url)} pickImage={pickImage} />
        : <View style={{ paddingTop: head + 16, paddingHorizontal: 22 }}>
            {loading ? <><WordShapes id={`${id}-title`} height={26} /><WordShapes id={id} height={15} lines={4} /></>
              : <View style={{ marginHorizontal: -22 }}><Notice icon="note" title="This page is not on the phone" text={error ?? 'It will open when your computer is reachable.'} /></View>}
          </View>}
      <View style={[styles.head, { paddingTop: insets.top, backgroundColor: colors.ground }]}>
        <TopBar title={y > 64 ? page?.label || node?.label : undefined} line={y > 4 && !isRow} note={page?.unsent && !page.conflict && link.phase !== 'online' ? 'Not on your computer yet' : locked ? 'Locked for editing' : undefined}>
          <IconButton icon="star" label={favorite ? 'Remove from favourites' : 'Add to favourites'} tone={favorite ? 'ink' : 'soft'} filled={favorite} onPress={() => toggleFavorite(id, favorites)} />
          {node && <IconButton icon="more" tone="soft" label="More actions" onPress={() => openPageActions(node, true)} />}
        </TopBar>
        {isRow && <RowStrip databaseId={parent.id} pageId={id} />}
        {page?.conflict && <View onLayout={event => setExtra(event.nativeEvent.layout.height)}><ConflictBar page={page} conflict={page.conflict} /></View>}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({ head: { position: 'absolute', left: 0, right: 0, top: 0 } });
