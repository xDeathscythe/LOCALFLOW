import { router } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { Linking, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { garden, onGarden } from '@/core';
import { useTheme } from '@/ui/theme';
import type { Garden } from '~/src/garden/types';
import type { Answer, GroundRef, Signal } from './dom/contract';
import Ground from './dom/Ground';
import { useSpeech } from './useSpeech';

const answer = async (work: () => Promise<unknown>): Promise<Answer> => { try { return { value: await work() ?? null }; } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; } };

/** One garden, full screen: the same sand and stones as on the computer. */
export default function GardenView({ id }: { id: string }) {
  const { name, colors } = useTheme(), insets = useSafeAreaInsets(), ground = useRef<GroundRef>(null);
  const signal = useCallback((news: Signal) => ground.current?.signal(news), []);
  const { listen, silence } = useSpeech(signal);
  useEffect(() => onGarden(change => { const value = change.garden as Garden | null; signal({ kind: 'change', change: { id: change.id, revision: value?.revision ?? 0, garden: value, ...(change.origin ? { origin: change.origin } : {}) } }); }), [signal]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.ground }}>
      <Ground ref={ground} id={id} theme={name} topInset={insets.top} bottomInset={insets.bottom} dom={webView}
        onCall={async (action, value) => answer(() => garden(action, value))} onListen={async () => answer(listen)} onSilence={silence}
        onOpenLink={async url => { if (/^https?:/i.test(url)) await Linking.openURL(url).catch(() => undefined); }}
        onOpenNote={async note => router.push({ pathname: '/page/[id]', params: { id: note } })} onBack={async () => router.canGoBack() ? router.back() : router.replace('/garden')} />
    </View>
  );
}
const webView = {
  // See the editor's settings for why each system has its own.
  useExpoDOMWebView: Platform.OS === 'android', scrollEnabled: false, bounces: false, overScrollMode: 'never', hideKeyboardAccessoryView: true, contentInsetAdjustmentBehavior: 'never', automaticallyAdjustContentInsets: false,
  setSupportMultipleWindows: false, allowsLinkPreview: false, dataDetectorTypes: 'none', style: { flex: 1, backgroundColor: 'transparent' },
  onShouldStartLoadWithRequest: ({ url }: { url: string }) => !/^https?:/i.test(url) || (__DEV__ && url.includes('/_expo/@dom')),
} as const;
