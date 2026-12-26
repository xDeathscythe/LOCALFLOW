import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, Share, StyleSheet, View } from 'react-native';
import { appendToPage, createPage, type NoteNode, removeRecording, retryRecording, useLink, useNode, useRecordings } from '@/core';
import { openPage } from '@/pages/actions';
import { PagePicker } from '@/pages/PagePicker';
import { ActionList } from '@/ui/ActionList';
import { Button } from '@/ui/Button';
import { Icon, type IconName } from '@/ui/Icon';
import { Press } from '@/ui/Press';
import { setPrefs, usePrefs } from '@/ui/prefs';
import { openSheet, useCloseSheet } from '@/ui/sheets';
import { Input, T } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { clock, dayName, hour } from '@/ui/time';
import { showError, showToast } from '@/ui/toast';
import { PlayButton } from './PlayButton';
import { listGardens, plant } from './to-garden';
import { WordShapes } from './WordShapes';

const firstWords = (text: string) => { const line = text.trim().split('\n')[0]; return line.length <= 60 ? line : `${line.slice(0, line.lastIndexOf(' ', 60) > 20 ? line.lastIndexOf(' ', 60) : 60)}…`; };

/** What was said, ready to correct, and where it should go. */
export function ResultSheet({ id, pageId }: { id: string; pageId?: string }) {
  const recording = useRecordings().find(item => item.id === id), link = useLink(), here = useNode(pageId ?? ''), colors = useColors(), close = useCloseSheet(), { lastTarget } = usePrefs();
  const [text, setText] = useState(recording?.text ?? ''), [title, setTitle] = useState(recording?.title ?? ''), touched = useRef(false), said = recording?.text ?? '';
  useEffect(() => { if (!touched.current) setText(said); }, [said]);
  if (!recording) return <T tone="soft" style={{ padding: 24 }}>This recording was deleted.</T>;

  const name = title.trim() || firstWords(text), done = recording.state === 'done';
  const act = (work: () => Promise<unknown>) => { close(); work().catch(showError); };
  const toNew = () => act(async () => { const page = await createPage({ label: name, content: text.trim() }); showToast('Saved as a new page', { label: 'Open', run: () => openPage(page) }); });
  const toPage = (node?: NoteNode) => { if (!node) return; act(async () => { await appendToPage(node.id, title.trim() ? `### ${title.trim()}\n\n${text.trim()}` : text.trim()); setPrefs({ lastTarget: node.id }); showToast(`Added to ${node.label}`, node.id === pageId ? undefined : { label: 'Open', run: () => openPage(node.id) }); }); };
  const choose = () => openSheet(<PagePicker title="Add to a page" notesOnly first={lastTarget || undefined} onPick={toPage} />, { tall: true });
  const toGarden = async () => {
    const put = (garden?: string) => act(async () => { const made = await plant(text, garden); showToast(`In the garden ${made.title}`.trim(), { label: 'Open', run: () => router.push({ pathname: '/garden/[id]', params: { id: made.id } }) }); });
    try { const gardens = await listGardens(); if (!gardens.length) put(); else openSheet(<ActionList title="Put it in a garden" actions={[...gardens.map(garden => ({ icon: 'garden' as const, label: garden.title || 'Untitled garden', run: () => put(garden.id) })), { icon: 'plus' as const, label: 'New garden', run: () => put() }]} />); } catch (error) { showError(error); }
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Input variant="title" value={title} onChangeText={setTitle} placeholder={text ? firstWords(text) : 'Title'} accessibilityLabel="Title" returnKeyType="done" style={{ minHeight: 40 }} />
          <T variant="small" tone="soft">{`${dayName(recording.createdAt)} at ${hour(recording.createdAt)}, ${clock(recording.seconds)}`}</T>
        </View>
        {recording.audio && <PlayButton audio={recording.audio} />}
      </View>
      {done
        ? <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.text} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
            <Input multiline scrollEnabled={false} value={text} onChangeText={value => { touched.current = true; setText(value); }} accessibilityLabel="Text" placeholder="No speech was heard" style={styles.words} />
          </ScrollView>
        : <View style={[styles.text, { flex: 1, gap: 10 }]}>
            {recording.state === 'transcribing' ? <><WordShapes id={id} lines={3} height={18} /><T tone="soft">Your computer is writing this down. You can leave; it will be in Recordings.</T></>
              : recording.state === 'waiting' ? <T tone="soft">{link.phase === 'unpaired' ? 'The recording is saved on this phone. Connect your computer to turn it into text.' : `The recording is saved on this phone. The text appears here as soon as ${link.computer ?? 'your computer'} is reachable.`}</T>
              : <T tone="soft">{recording.error ?? 'The recording could not be written down.'}</T>}
            {recording.state !== 'transcribing' && <View style={styles.buttons}>
              {recording.state === 'waiting' && link.phase === 'unpaired' ? <Button label="Connect computer" onPress={() => { close(); router.push('/pair'); }} /> : <Button icon="retry" label="Try now" onPress={() => void retryRecording(id).catch(showError)} />}
              <Button quiet label="Delete" onPress={() => act(() => removeRecording(id))} />
            </View>}
          </View>}
      {done && text.trim() !== '' && (
        <View style={[styles.to, { borderTopColor: colors.hairline }]}>
          <View style={styles.buttons}>
            {here ? <><Button label={`Add to ${here.label}`} onPress={() => toPage(here)} style={{ flex: 1.4 }} /><Button quiet label="New page" onPress={toNew} style={{ flex: 1 }} /></>
              : <><Button label="New page" onPress={toNew} style={{ flex: 1 }} /><Button quiet label="Add to a page" onPress={choose} style={{ flex: 1.1 }} /></>}
          </View>
          <View style={styles.others}>
            {here && <Other icon="note" label="Other page" onPress={choose} />}
            <Other icon="garden" label="Garden" onPress={() => void toGarden()} />
            <Other icon="copy" label="Copy" onPress={() => act(async () => { await Clipboard.setStringAsync(text.trim()); showToast('Copied'); })} />
            <Other icon="share" label="Share" onPress={() => void Share.share({ title: name, message: text.trim() }).catch(showError)} />
          </View>
        </View>
      )}
    </View>
  );
}

const Other = ({ icon, label, onPress }: { icon: IconName; label: string; onPress(): void }) => <Press style={styles.other} onPress={onPress}><Icon name={icon} size={20} tone="soft" /><T variant="small">{label}</T></Press>;
const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 24, paddingRight: 14, paddingBottom: 8 },
  text: { paddingHorizontal: 24, paddingTop: 10, paddingBottom: 24 },
  words: { fontSize: 18, lineHeight: 28.5, minHeight: 160, textAlignVertical: 'top' },
  to: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 14, paddingHorizontal: 16 },
  buttons: { flexDirection: 'row', gap: 9 },
  others: { flexDirection: 'row', paddingTop: 6 },
  other: { flex: 1, height: 58, alignItems: 'center', justifyContent: 'center', gap: 4 },
});
