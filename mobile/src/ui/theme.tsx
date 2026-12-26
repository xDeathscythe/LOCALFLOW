import { createContext, useContext, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { useSettings } from '@/core';

/** Pages, databases and sheets are black and white; only a warning has a colour. */
export const themes = {
  night: {
    ground: '#000000', stone: '#0D0D0E', raised: '#19191B', ink: '#E4E5E7', soft: '#96999F', faint: '#74777D',
    hairline: 'rgba(255,255,255,.08)', moss: '#E4E5E7', kaki: '#F0764F', veil: 'rgba(0,0,0,.6)',
  },
  day: {
    ground: '#FFFFFF', stone: '#F6F6F7', raised: '#EBEBED', ink: '#17181A', soft: '#55585E', faint: '#71747A',
    hairline: 'rgba(20,22,26,.11)', moss: '#17181A', kaki: '#C2431C', veil: 'rgba(20,22,26,.34)',
  },
};
/** Text and fills on the glass: brighter words, and fills that let the picture through. */
const glass = {
  night: { ...themes.night, ground: '#101116', stone: 'rgba(8,9,14,.34)', raised: 'rgba(190,198,226,.18)', ink: '#F4F5F8', soft: '#C6C9D4', faint: '#B9BDC9', hairline: 'rgba(255,255,255,.13)', moss: '#B9D39A', kaki: '#FFAF94' },
  day: { ...themes.day, stone: 'rgba(255,255,255,.55)', raised: 'rgba(52,62,92,.11)', ink: '#14161B', soft: '#3E434F', faint: '#4A505D', hairline: 'rgba(20,24,38,.13)', moss: '#3F5A27', kaki: '#96290A' },
};
export type ThemeName = keyof typeof themes;
export type Colors = typeof themes.night;
type Theme = { name: ThemeName; colors: Colors };

const Context = createContext<Theme>({ name: 'night', colors: themes.night });
export const useTheme = (): Theme => useContext(Context);
export const useColors = (): Colors => useContext(Context).colors;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { theme } = useSettings(), system = useColorScheme() === 'light' ? 'day' : 'night';
  const name = theme === 'system' ? system : theme;
  return <Context.Provider value={{ name, colors: themes[name] }}>{children}</Context.Provider>;
}

export function GlassColors({ children }: { children: ReactNode }) {
  const { name } = useTheme();
  return <Context.Provider value={{ name, colors: glass[name] }}>{children}</Context.Provider>;
}

/** Space from the screen edge to the text, everywhere. */
export const EDGE = 20;
export const springs = {
  /** Things that follow a finger or open: quick, with almost no bounce. */
  open: { damping: 30, stiffness: 320, mass: .9 },
  settle: { damping: 34, stiffness: 420, mass: .8 },
};
