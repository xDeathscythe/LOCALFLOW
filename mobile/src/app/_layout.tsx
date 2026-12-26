import { useFonts } from 'expo-font';
import { Stack, router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useReminders } from '@/activity/useReminders';
import { start, useSettings } from '@/core';
import { PhoneSystem } from '@/system/PhoneSystem';
import { SideNotch } from '@/ui/SideNotch';
import { setHaptics } from '@/ui/feel';
import { SheetHost } from '@/ui/SheetHost';
import { ThemeProvider, useTheme } from '@/ui/theme';
import { showError, ToastHost } from '@/ui/toast';
import { useSheets } from '@/ui/sheets';
import { useStoneVoice } from '@/voice/session';
import { MeetingPill } from '@/voice/RoomMeetings';
import { VoiceOverlay } from '@/voice/VoiceOverlay';

void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 180, fade: true });
export { ErrorBoundary } from '@/ui/Broken';
/** A link into the app still has the page list behind it. */
export const unstable_settings = { anchor: 'index' };

export default function Root() {
  const [loaded, failed] = useFonts([{ fontFamily: 'Manrope', fontDefinitions: [
    { path: require('../../assets/fonts/Manrope-Regular.ttf'), weight: 400, style: 'normal' },
    { path: require('../../assets/fonts/Manrope-SemiBold.ttf'), weight: 600, style: 'normal' },
  ] }]);
  useEffect(() => { start().catch(showError); }, []);
  if (!loaded && !failed) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <ThemeProvider><Screens /></ThemeProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Screens() {
  useReminders();
  const { name, colors } = useTheme(), { haptics } = useSettings(), sheets = useSheets().length > 0, covered = useStoneVoice() !== false || sheets;
  useEffect(() => {
    if (Platform.OS !== 'web' || covered) return;
    const key = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.repeat) return;
      const path = ({ k: '/search', ',': '/computer', '1': '/' } as const)[event.key as 'k' | ',' | '1'];
      if (path) { event.preventDefault(); router.navigate(path); }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [covered]);
  useEffect(() => { setHaptics(haptics); }, [haptics]);
  useEffect(() => { void SystemUI.setBackgroundColorAsync(colors.ground); }, [colors]);
  useEffect(() => { SplashScreen.hide(); }, []);
  return (
    <>
      <StatusBar style={name === 'night' ? 'light' : 'dark'} />
      {/* Android's screen reader leaves alone what is covered; iOS knows from accessibilityViewIsModal. */}
      <View style={{ flex: 1 }} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}>
        <Stack screenOptions={{ headerShown: false, statusBarStyle: name === 'night' ? 'light' : 'dark', contentStyle: { backgroundColor: colors.ground } }}>
          <Stack.Screen name="search" options={{ animation: 'fade', animationDuration: 120 }} />
          <Stack.Screen name="welcome" options={{ animation: 'fade', gestureEnabled: false }} />
        </Stack>
        <PhoneSystem />
        <SideNotch />
        <MeetingPill />
      </View>
      <VoiceOverlay />
      <SheetHost />
      <ToastHost />
    </>
  );
}
