import { router, usePathname } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pauseMeeting, resumeMeeting, retryMeeting, startMeeting, stopMeeting, useMeetings } from '@/core';
import { liveMeeting } from '@/core/voice/meetings';
import { Button } from '@/ui/Button';
import { Press } from '@/ui/Press';
import { openSheet, useCloseSheet } from '@/ui/sheets';
import { T } from '@/ui/Text';
import { EDGE, useColors } from '@/ui/theme';
import { clock, dayName, hour } from '@/ui/time';
import { showError } from '@/ui/toast';

export const offerMeeting = (pageId?: string) => openSheet(<Consent pageId={pageId} />);

function Consent({ pageId }: { pageId?: string }) {
  const close = useCloseSheet(), path = usePathname(), active = useMeetings().some(liveMeeting);
  const open = () => { close(); if (path !== '/recordings') router.push('/recordings'); };
  return <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={styles.body}>
    <T variant="title" accessibilityRole="header">Room meeting</T>
    {active ? <Button label="Return to meeting" onPress={open} /> : <>
      <T>Tell everyone before you start. Record only if everyone agrees.</T>
      <T tone="soft">“I’d like to record this meeting on my phone. My computer will transcribe it and make a summary. Is that OK with everyone?”</T>
      <T>Only people in the room can be heard. This cannot capture the other side of a phone call or a call in another app.</T>
      <T tone="soft" variant="small">Recording continues with the screen locked. Audio stays on this phone until your paired computer prepares the meeting note.</T>
      <Button icon="mic" label="Everyone agrees · Start" onPress={() => { open(); void startMeeting(pageId).catch(showError); }} />
    </>}
    <Button quiet label="Cancel" onPress={close} />
  </ScrollView>;
}

const labels = {
  starting: 'Opening microphone', recording: 'Recording', paused: 'Paused', interrupted: 'Waiting for the microphone',
  saving: 'Saving', waiting: 'Waiting for your computer', sending: 'Sending', transcribing: 'Transcribing and summarizing',
  ready: 'Ready', failed: 'Failed',
};

export function MeetingPill() {
  const current = useMeetings().find(liveMeeting), path = usePathname(), colors = useColors(), bottom = useSafeAreaInsets().bottom + (['/', '/chats', '/inbox'].includes(path) ? 74 : 12);
  if (!current || path === '/recordings') return null;
  return <Press style={[styles.pill, { bottom, backgroundColor: colors.ink }]} onPress={() => router.push('/recordings')}>
    <T variant="label" tone="ground">{labels[current.state]} · {clock(current.seconds)}</T>
  </Press>;
}

export function RoomMeetings() {
  const meetings = useMeetings(), colors = useColors();
  return <View style={styles.body}>
    {!meetings.some(liveMeeting) && <Button quiet icon="mic" label="Record a meeting" onPress={() => offerMeeting()} />}
    {meetings.map(m => <View key={m.id} style={[styles.row, { borderColor: colors.hairline }]}>
      <T variant="heading" numberOfLines={2}>{m.title}</T>
      <T variant="small" tone="soft">{dayName(m.startedAt)} · {hour(m.startedAt)}</T>
      <T variant={liveMeeting(m) ? 'title' : 'label'} tone={m.state === 'failed' ? 'kaki' : 'moss'} style={styles.time}>{labels[m.state]} · {clock(m.seconds)}</T>
      {m.error && <T tone="kaki" accessibilityRole="alert">{m.error}</T>}
      {['recording', 'paused', 'interrupted'].includes(m.state) && <View style={styles.controls}>
        <Button quiet style={styles.control} label={m.state === 'paused' ? 'Continue' : 'Pause'} onPress={() => {
          try { if (m.state === 'paused') resumeMeeting(); else pauseMeeting(); } catch (error) { showError(error); }
        }} />
        <Button style={styles.control} label="Stop" onPress={() => void stopMeeting().catch(showError)} />
      </View>}
      {(m.state === 'failed' || m.state === 'waiting') && <Button quiet label="Try again" onPress={() => retryMeeting(m.id)} />}
      {m.noteId && ['failed', 'ready'].includes(m.state) && <Button quiet label="Open meeting note" onPress={() => router.push({ pathname: '/page/[id]', params: { id: m.noteId! } })} />}
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: EDGE, paddingVertical: 12, gap: 14 },
  pill: { position: 'absolute', alignSelf: 'center', paddingHorizontal: 18, paddingVertical: 12, borderRadius: 24 },
  row: { gap: 7, paddingBottom: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  time: { fontVariant: ['tabular-nums'] },
  controls: { flexDirection: 'row', gap: 10, marginTop: 6 },
  control: { flex: 1 },
});
