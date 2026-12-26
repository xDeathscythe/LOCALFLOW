import { useEffect, useRef, useState } from 'react';
import whisperLanguages from '../../backend/whisper-languages.json';

export type MeetingStateName = 'starting' | 'recording' | 'paused' | 'stopping' | 'processing' | 'completed' | 'interrupted' | 'error';
export type TranslationState = 'running' | 'ready' | 'error';
export type MeetingSession = {
  id: string; noteId?: string; title: string; application?: string; callId?: string;
  startedAt: number; endedAt?: number; elapsedMs: number; muted: boolean; state: MeetingStateName;
  processId: number; loopbackMode: 'process' | 'system'; microphoneDeviceId?: string;
  chunkCount: number; processedChunks: number; pendingChunks: number; failedChunks: number;
  summaryState: 'waiting' | 'pending' | 'running' | 'ready' | 'error' | 'empty';
  summaryError?: string; noteError?: string; errors: string[]; preservedEdits?: boolean;
  callEnded?: boolean; captureFailed?: boolean; audioRetained?: boolean;
  sources?: { source: 'microphone' | 'remote'; available: boolean; quiet?: boolean; error?: string; echoCancellation?: string }[];
  languages?: string[]; spoken?: { language: string; share: number }[];
  translations?: Record<string, TranslationState | { state: TranslationState; done?: number; total?: number }>;
  excerpt?: string; actionCount?: number; openActionCount?: number;
};
export type MeetingOffer = { id: string; callId: string; processId?: number; microphoneDeviceId?: string; application?: string; title?: string; kind: 'manual' | 'calendar' | 'call'; confirmedCall: boolean; createdAt: number };
export type Permission = 'granted' | 'denied' | 'undetermined' | 'unknown';
export type MeetingPermissions = { microphone: Permission; systemAudio: Permission };
export type MeetingSources = {
  supported: boolean; platform?: 'windows' | 'macos'; permissions?: MeetingPermissions; processLoopback?: boolean; warnings?: string[];
  devices: { id: string; label: string; source: 'microphone' | 'remote'; default: boolean }[];
  sessions: { processId: number; application: string; source: string; active?: boolean; [key: string]: unknown }[];
  candidates: { processId: number; application: string; [key: string]: unknown }[];
};
export type MeetingSettings = { automaticOffers: boolean; retainAudio: boolean; summaryLanguage: string; languages?: string[]; translateTo?: string | null; declined?: Record<string, number>; folderId?: string };
export type MeetingState = {
  active: MeetingSession | null; offer: MeetingOffer | null; sessions: MeetingSession[]; settings: MeetingSettings;
  capabilities: MeetingSources | null; candidates: MeetingSources['candidates']; errors: { sessionId?: string; message: string }[];
  browser?: { listening: boolean; paired: boolean; lastSeenAt: number | null; error: string | null } | null;
};
export type MeetingEvent = ({ type: 'meeting-state' } & MeetingState) | { type: 'meeting-open-note'; noteId: string };
export type MeetingPoint = { text: string; evidence: string[] };
export type MeetingAction = MeetingPoint & { owner: string | null; dueDate: string | null };
export type MeetingSummary = {
  title: string; language: string; labels: Record<string, string>;
  overview: MeetingPoint[]; keyPoints: MeetingPoint[]; decisions: MeetingPoint[]; openQuestions: MeetingPoint[]; nextSteps: MeetingPoint[];
  actions: MeetingAction[]; topics?: { title: string; points: MeetingPoint[] }[];
};
export type MeetingSegment = { id: string; source: 'microphone' | 'remote'; text: string; startMs: number; endMs: number; language?: string };
export type MeetingTranslation = { language: string; state: TranslationState; segments: Record<string, string> };
export type MeetingDetail = { session: MeetingSession; summary: MeetingSummary | null; transcript: MeetingSegment[]; actionStatus: boolean[]; translation?: MeetingTranslation | null };

const two = (value: number) => String(value).padStart(2, '0');
// 4:05 or 1:02:33
export const meetingClock = (milliseconds: number) => {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000)), hours = Math.floor(seconds / 3600);
  return hours ? `${hours}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}` : `${Math.floor(seconds / 60)}:${two(seconds % 60)}`;
};
// 45 s, 24 min or 1 h 5 min
export const meetingLength = (milliseconds: number) => {
  const minutes = Math.round(milliseconds / 60_000);
  return milliseconds < 60_000 ? `${Math.max(0, Math.round(milliseconds / 1000))} s` : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
};
export const meetingTimestamp = (milliseconds: number) => {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(two).join(':');
};

const names = new Intl.DisplayNames(['en'], { type: 'language' });
export const languageName = (code: string) => { try { return names.of(code) || code; } catch { return code; } };
export const meetingLanguages = (whisperLanguages as string[]).map(code => ({ code, name: languageName(code) })).filter(({ code, name }) => name !== code).sort((a, b) => a.name.localeCompare(b.name));
export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).replace(/^Error: /, '');
export const isRecording = (session: MeetingSession) => ['starting', 'recording', 'paused', 'stopping'].includes(session.state);
export const translationState = (session: MeetingSession, language: string) => {
  const value = session.translations?.[language];
  return typeof value === 'string' ? { state: value } : value;
};
// Progress of the work after a meeting, 0 to 1, or null when there is nothing left to do.
export function meetingWork(session: MeetingSession): { label: string; progress: number } | null {
  if (isRecording(session)) return null;
  // A failed summary is retried by itself, but until then it is a problem to show and not work in progress.
  if (!session.pendingChunks && session.summaryState !== 'running' && session.summaryError) return null;
  if (session.pendingChunks) return { label: 'Transcribing', progress: session.processedChunks / Math.max(1, session.chunkCount) };
  if (session.summaryState === 'running' || session.state === 'processing') return { label: 'Writing the summary', progress: 1 };
  return null;
}

export function useMeetings() {
  const [state, setState] = useState<MeetingState | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    const off = window.localflow.onMeetingEvent(event => { if (live && event.type === 'meeting-state') setState(event); });
    void window.localflow.meetingCall('status').then(value => { if (live) setState(value); }).catch(failure => { if (live) setError(errorText(failure)); });
    return () => { live = false; off(); };
  }, []);
  const run = async <T,>(method: string, value?: unknown): Promise<T | undefined> => {
    setBusy(true); setError('');
    try {
      const result = await window.localflow.meetingCall<T>(method, value);
      setState(await window.localflow.meetingCall('status'));
      return result;
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  };
  return { state, error, setError, busy, run };
}
export type MeetingRun = ReturnType<typeof useMeetings>['run'];

// The host reports the time once a second; the clock counts on between reports.
export function useMeetingClock(session: MeetingSession) {
  const received = useRef(Date.now()), [, tick] = useState(0);
  useEffect(() => { received.current = Date.now(); tick(value => value + 1); }, [session.elapsedMs, session.state]);
  useEffect(() => {
    if (session.state !== 'recording') return;
    const timer = setInterval(() => tick(value => value + 1), 500);
    return () => clearInterval(timer);
  }, [session.state]);
  return meetingClock(session.elapsedMs + (session.state === 'recording' ? Date.now() - received.current : 0));
}
