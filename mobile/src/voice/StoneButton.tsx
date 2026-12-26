import { type ReactNode, useEffect, useRef } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { useVoice } from '@/core';
import { Press } from '@/ui/Press';
import { beginVoice, finishVoice, holdVoice, tapVoice } from './session';

const HOLD = 380;

/** Tap to start and tap again to finish, or hold it and talk. */
export function StoneButton({ style, onTouch, children }: { style?: StyleProp<ViewStyle>; onTouch?(): void; children: ReactNode }) {
  const { phase } = useVoice(), free = phase === 'idle' || phase === 'finishing', press = useRef({ at: 0, touched: 0, opening: undefined as Promise<boolean> | undefined }), hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = (touched = 0) => { press.current = { at: Date.now(), touched, opening: beginVoice() }; };
  useEffect(() => () => clearTimeout(hold.current), []);
  return (
    <Press to={.94} style={style} pressRetentionOffset={400} accessibilityLabel="Talk" accessibilityHint="Starts recording. Hold to record while you hold."
      onPressIn={({ nativeEvent }) => { onTouch?.(); if (free) { start(nativeEvent.timestamp); hold.current = setTimeout(holdVoice, HOLD); } }}
      onPress={() => { if (free && Date.now() - press.current.at > 1500) start(); }}
      // The touch's own times: opening the microphone keeps this thread busy, and a tap noticed late would pass for a hold.
      onPressOut={({ nativeEvent }) => {
        clearTimeout(hold.current);
        const { touched, opening } = press.current; press.current.opening = undefined;
        if (!opening) return;
        if (nativeEvent.timestamp - touched > HOLD) void opening.then(open => { if (open) void finishVoice(); }); else tapVoice();
      }}>
      {children}
    </Press>
  );
}
