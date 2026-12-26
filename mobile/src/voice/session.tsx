import { getRecordingPermissionsAsync } from 'expo-audio';
import { router } from 'expo-router';
import { Linking } from 'react-native';
import { cancelVoice, startVoice, stopVoice } from '@/core';
import { feel } from '@/ui/feel';
import { Notice } from '@/ui/Notice';
import { openSheet } from '@/ui/sheets';
import { store } from '@/ui/store';
import { showError, showToast } from '@/ui/toast';
import { ResultSheet } from './ResultSheet';

/** The page that is open while you talk; it is offered first when the text is ready. */
let openPage: string | undefined;
export const setOpenPage = (id?: string) => { openPage = id; };

export const openResult = (id: string, pageId?: string) => openSheet(<ResultSheet id={id} pageId={pageId} />, { tall: true });

// The editor's own dictation uses the same microphone; the recording screen only opens for recordings started from its button.
const ours = store<false | 'open' | 'held'>(false);
export const useStoneVoice = ours.useValue;

/** The finger stayed on the stone: letting go will finish. */
export const holdVoice = () => { if (ours.get()) ours.set('held'); };
/** It was a tap after all: the recording goes on until the next one. */
export const tapVoice = () => { if (ours.get() === 'held') ours.set('open'); };

/** True when the microphone is open. */
export async function beginVoice(): Promise<boolean> {
  feel(); ours.set('open');
  try { await startVoice(); return true; } catch (error) {
    ours.set(false); await cancelVoice().catch(() => undefined);
    const permission = await getRecordingPermissionsAsync().catch(() => undefined);
    if (permission && !permission.granted) openSheet(<Notice icon="mic" title="LocalFlow cannot hear you" text="Allow the microphone in the phone's settings, then try again." action={{ label: 'Open settings', run: () => void Linking.openSettings() }} />);
    else showError(error);
    return false;
  }
}

const toRecordings = { label: 'Recordings', run: () => router.push('/recordings') };
/** Stops, waits for the last words and shows them. If the screen was closed meanwhile, says so when they are ready. */
export async function finishVoice() {
  const page = openPage; feel();
  try {
    const recording = await stopVoice(), watching = ours.get() !== false; ours.set(false);
    if (recording.state === 'failed') showToast(recording.error ?? 'The recording could not be written down.', toRecordings);
    else if (watching) openResult(recording.id, page);
    else showToast('Your recording is written down', { label: 'Open', run: () => openResult(recording.id, page) });
  } catch (error) { ours.set(false); showError(error); }
}
/** Closes the screen. The recording goes on being written down. */
export const leaveVoice = () => ours.set(false);
/** The microphone was taken by a call or another app: what was said so far is kept. */
export const lostVoice = (error?: string) => { ours.set(false); if (error) showToast(error, toRecordings); };
export const dropVoice = () => { ours.set(false); void cancelVoice().catch(showError); };
