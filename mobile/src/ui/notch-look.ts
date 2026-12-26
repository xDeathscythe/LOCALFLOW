import { useSettings } from '@/core';
import { useTheme } from './theme';

export const ON_ACTIVE = '#18372B';
/** The signs on the notch of the computer (public/edge.html): solid shapes, and the lines around the microphone. */
export const signs = {
  agent: { solid: 'M12 11.3C8.2 10.2 6.9 5.3 12 1.7C17.1 5.3 15.8 10.2 12 11.3ZM12.7 12C13.8 8.2 18.7 6.9 22.3 12C18.7 17.1 13.8 15.8 12.7 12ZM12 12.7C15.8 13.8 17.1 18.7 12 22.3C6.9 18.7 8.2 13.8 12 12.7ZM11.3 12C10.2 15.8 5.3 17.1 1.7 12C5.3 6.9 10.2 8.2 11.3 12Z' },
  microphone: { solid: 'M8.3 6.2a3.7 3.7 0 0 1 7.4 0v4.9a3.7 3.7 0 0 1-7.4 0Z', line: 'M4.9 11.6a7.1 7.1 0 0 0 14.2 0M12 18.7v2.8' },
  recordings: { solid: 'M6.7 3.2h10.6a4.5 4.5 0 0 1 4.5 4.5v5.8a4.5 4.5 0 0 1-4.5 4.5h-4.6l-4.5 3.5a1 1 0 0 1-1.6-.8V18a4.5 4.5 0 0 1-4.4-4.5V7.7a4.5 4.5 0 0 1 4.5-4.5ZM7.6 7.2a1.05 1.05 0 0 0 0 2.1h8.8a1.05 1.05 0 0 0 0-2.1ZM7.6 11.7a1.05 1.05 0 0 0 0 2.1h5.3a1.05 1.05 0 0 0 0-2.1Z' },
};

/** The computer's four themes: glass or plain, dark or light. */
export function useNotchLook() {
  const { backdrop } = useSettings(), dark = useTheme().name === 'night';
  return dark ? { surface: backdrop ? '#080A09' : '#000000', ink: backdrop ? '#888E89' : '#A0A0A0', active: '#ABF0D1', line: 'rgba(255,255,255,.08)' }
    : { surface: backdrop ? '#EEEEE7' : '#FFFFFF', ink: backdrop ? '#525B54' : '#5C625C', active: '#97E3C1', line: 'rgba(14,36,26,.12)' };
}
