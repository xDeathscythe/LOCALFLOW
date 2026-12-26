import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pair } from '@/core';
import { offerNotch } from '@/settings/notch';
import { Button } from '@/ui/Button';
import { T } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { showToast } from '@/ui/toast';
import { TopBar } from '@/ui/TopBar';
import { WordShapes } from '@/voice/WordShapes';

/** Reads the code from LocalFlow on the computer, with the camera or from the clipboard. */
export default function Pair() {
  const { code } = useLocalSearchParams<{ code?: string }>(), [permission, ask] = useCameraPermissions(), insets = useSafeAreaInsets(), colors = useColors();
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({}), busy = useRef(false);
  const connect = useCallback(async (text: string) => {
    if (busy.current) return;
    busy.current = true; setState({ busy: true });
    try { const { computer } = await pair(text.trim()); router.dismissTo('/'); if (!offerNotch()) showToast(`Connected to ${computer}`); }
    catch (error) { setState({ error: error instanceof Error ? error.message : String(error) }); busy.current = false; }
  }, []);
  useEffect(() => { if (code) void connect(code); }, [code, connect]);
  const paste = async () => { const text = await Clipboard.getStringAsync(); if (text.trim()) void connect(text); else setState({ error: 'There is no code on the clipboard yet. Copy it in LocalFlow on the computer.' }); };
  return (
    <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom + 18 }}>
      <TopBar title="Connect your computer" quietTitle />
      <View style={styles.head}><T variant="display" accessibilityRole="header">Scan the code on your computer</T><T tone="soft">In LocalFlow on the computer, open Profile, then Phone. Both need to be on the same network this first time.</T></View>
      <View style={[styles.camera, { backgroundColor: colors.stone, borderColor: colors.hairline }]}>
        {state.busy ? <View style={styles.middle}><WordShapes id="connecting" height={18} /><T tone="soft">Connecting</T></View>
          : permission?.granted ? <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={state.error ? undefined : ({ data }) => { if (data.startsWith('localflow:')) void connect(data); }} />
          : <View style={styles.middle}>
              <T style={{ textAlign: 'center' }}>{permission && !permission.canAskAgain ? 'The camera is turned off for LocalFlow. Turn it on in the settings, or paste the code.' : 'The camera is only used to read this code.'}</T>
              <Button quiet label={permission && !permission.canAskAgain ? 'Open settings' : 'Use the camera'} onPress={() => void (permission && !permission.canAskAgain ? Linking.openSettings() : ask())} />
            </View>}
      </View>
      <View style={{ paddingHorizontal: 20, gap: 12 }}>
        {state.error && <T tone="kaki" accessibilityRole="alert">{state.error}</T>}
        {state.error && permission?.granted && <Button label="Scan again" onPress={() => setState({})} />}
        <Button quiet icon="paste" label="Paste the code instead" disabled={state.busy} onPress={() => void paste()} />
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  head: { paddingHorizontal: 20, gap: 8, paddingBottom: 18 },
  camera: { flex: 1, marginHorizontal: 16, marginBottom: 16, borderRadius: 18, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 16 },
});
