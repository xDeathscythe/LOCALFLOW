import { requireOptionalNativeModule } from 'expo';

/** What pairing produced (docs/link-protocol.md). Binary values are base64url without padding. */
export type KeyboardLink = {
  deviceId: string;
  hostId: string;
  hostKey: string;      // the computer's public key, 65 bytes
  privateKey: string;   // this phone's P-256 private key, 32 bytes
  endpoints: string[];
  computer: string;     // its name, shown on the keyboard
  language: string;     // '' uses the computer's setting
  cleanup: 'none' | 'light' | 'medium' | 'high';
};

export type NotchSide = 'left' | 'right';
/** The side notch over other apps. `allowed`: Android lets LocalFlow show there. `y`: how far its middle is below the top of the screen, once it was dragged. */
export type Notch = { on: boolean; allowed: boolean; side: NotchSide; y: number | null };

const native = requireOptionalNativeModule<{
  setLink(link: string | null): Promise<void>;
  isEnabled(): boolean;
  isSelected(): boolean;
  openKeyboardSettings(): void;
  showKeyboardPicker(): void;
  notch(): Notch;
  turnNotchOn(): void;
  turnNotchOff(): void;
  openNotchSettings(): void;
  setNotchSide(side: NotchSide): Promise<void>;
  setNotchLook(surface: string, ink: string, y: number): void;
}>('LocalFlowKeyboard');

/** False on iOS and in Expo Go, where everything below does nothing. */
export const available = native != null;

/** Call after pairing, when the language or cleanup changes, at every start of the app, and with null after unpairing. */
export async function setLink(link: KeyboardLink | null): Promise<void> {
  await native?.setLink(link && JSON.stringify(link));
}
/** The person turned the keyboard on in Android's settings. */
export const isEnabled = (): boolean => native?.isEnabled() ?? false;
/** It is the keyboard in use now. */
export const isSelected = (): boolean => native?.isSelected() ?? false;
export const openKeyboardSettings = (): void => native?.openKeyboardSettings();
export const showKeyboardPicker = (): void => native?.showKeyboardPicker();

export const notch = (): Notch => native?.notch() ?? { on: false, allowed: false, side: 'right', y: null };
/** Appears at once, or when the person comes back from allowing it. Ask for the microphone first. */
export const turnNotchOn = (): void => native?.turnNotchOn();
export const turnNotchOff = (): void => native?.turnNotchOff();
/** Android's own list of apps that may show over others. */
export const openNotchSettings = (): void => native?.openNotchSettings();
export async function setNotchSide(side: NotchSide): Promise<void> { await native?.setNotchSide(side); }
/** The colours of the app's own notch, as #RRGGBB, and how far its middle is below the top of the screen. */
export const setNotchLook = (surface: string, ink: string, y: number): void => { native?.setNotchLook(surface, ink, y); };
