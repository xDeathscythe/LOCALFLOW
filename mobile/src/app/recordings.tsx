import { Bar } from '@/activity/Bar';
import { FlashList } from '@shopify/flash-list';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { type Recording, removeRecording, retryRecording, useRecordings } from '@/core';
import { useEndSpace } from '@/ui/dock-space';
import { Glass } from '@/ui/Glass';
import { Notice } from '@/ui/Notice';
import { IconButton } from '@/ui/Button';
import { ActionList } from '@/ui/ActionList';
import { Press } from '@/ui/Press';
import { openSheet } from '@/ui/sheets';
import { SwipeRow } from '@/ui/SwipeRow';
import { T } from '@/ui/Text';
import { EDGE } from '@/ui/theme';
import { clock, dayName, hour } from '@/ui/time';
import { showError } from '@/ui/toast';
import { TopBar } from '@/ui/TopBar';
import { RoomMeetings } from '@/voice/RoomMeetings';
import { PlayButton } from '@/voice/PlayButton';
import { beginVoice, openResult } from '@/voice/session';
import { WordShapes } from '@/voice/WordShapes';

const remove = (recording: Recording) => openSheet(<ActionList title="Delete this recording and its text?" actions={[{ icon: 'trash', label: 'Delete', danger: true, run: () => void removeRecording(recording.id).catch(showError) }, { label: 'Keep it', run: () => undefined }]} />);

export default function Recordings() {
  const recordings = useRecordings(), space = useEndSpace();
  const rows = useMemo(() => [...recordings].sort((a, b) => b.createdAt - a.createdAt).flatMap((recording, i, all) => { const day = dayName(recording.createdAt); return i && dayName(all[i - 1].createdAt) === day ? [recording] : [day, recording]; }), [recordings]);
  return (
    <Glass>
      <TopBar title="Recordings" quietTitle />
      <FlashList data={rows} keyExtractor={row => typeof row === 'string' ? row : row.id} getItemType={row => typeof row} contentContainerStyle={{ paddingBottom: space }}
        ListHeaderComponent={<><T variant="display" accessibilityRole="header" style={styles.title}>Recordings</T><RoomMeetings /></>}
        ListEmptyComponent={<Notice title="No dictations yet" text="Open the notch at the side and tap the microphone. Voice messages you share from other apps land here too." action={{ label: 'Start talking', run: () => void beginVoice() }} />}
        renderItem={({ item }) => typeof item === 'string' ? <T variant="small" tone="soft" style={styles.day}>{item}</T> : <Line recording={item} />} />
      <Bar />
    </Glass>
  );
}

function Line({ recording }: { recording: Recording }) {
  const { id, state, text, title, audio, seconds, createdAt, source } = recording;
  return (
    <SwipeRow right={{ icon: 'trash', label: 'Delete', danger: true, run: () => remove(recording) }}>
      <View style={styles.line}>
        <Press to={.985} style={styles.main} onPress={() => openResult(id)} onLongPress={() => remove(recording)}>
          {title && <T variant="label" numberOfLines={1}>{title}</T>}
          {state === 'done' ? <T tone={title ? 'soft' : 'ink'} style={styles.words} numberOfLines={2}>{text || 'No speech was heard.'}</T>
            : state === 'transcribing' ? <WordShapes id={id} height={13} />
            : <T style={styles.words} tone="soft" numberOfLines={3}>{state === 'waiting' ? 'Saved. The text appears when your computer is reachable.' : recording.error ?? 'The text could not be written.'}</T>}
          <T variant="small" tone="soft">{`${hour(createdAt)}, ${clock(seconds)}${source === 'shared' ? ', shared from another app' : ''}`}</T>
        </Press>
        {(state === 'failed' || state === 'waiting') && <IconButton icon="retry" label="Try again" size={18} tone="soft" onPress={() => void retryRecording(id).catch(showError)} />}
        {audio && <PlayButton audio={audio} />}
      </View>
    </SwipeRow>
  );
}
const styles = StyleSheet.create({
  title: { paddingHorizontal: EDGE, paddingTop: 4, paddingBottom: 6 },
  day: { paddingHorizontal: EDGE, paddingTop: 20, paddingBottom: 2 },
  line: { flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
  main: { flex: 1, paddingLeft: EDGE, paddingRight: 8, paddingVertical: 12, gap: 4 },
  words: { lineHeight: 21 },
});
