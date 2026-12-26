import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** The round button on the recording screen. */
export const DOCK = 60;
/** Where it starts, measured from the bottom edge of the screen. */
export const dockBottom = (inset: number) => Math.max(inset + 6, 20);
/** Space a list keeps free at its end, so the last line stands clear of the edge. */
export const useEndSpace = () => dockBottom(useSafeAreaInsets().bottom) + 24;
