import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '@/core';
import { backdrops } from './backdrops';
import { GlassColors, useTheme } from './theme';

/** The ground of every menu: the chosen picture through frosted glass, over the whole screen. Without a picture it is plain. */
export function Glass({ children }: { children: ReactNode }) {
  const { backdrop } = useSettings(), { name } = useTheme(), insets = useSafeAreaInsets(), chosen = backdrops[backdrop], screen = <View style={{ flex: 1, paddingTop: insets.top }}>{children}</View>;
  if (!chosen) return screen;
  return (
    <View style={{ flex: 1 }}>
      <Image source={name === 'night' ? chosen.dark : chosen.light} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
      <GlassColors>{screen}</GlassColors>
    </View>
  );
}
