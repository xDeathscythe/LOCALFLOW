import { requestRecordingPermissionsAsync } from 'expo-audio';
import { AppState, Linking } from 'react-native';
import { Notice } from '@/ui/Notice';
import { openSheet } from '@/ui/sheets';
import { showToast } from '@/ui/toast';
import { available, notch, openNotchSettings, turnNotchOn } from '../../modules/localflow-keyboard';

/** Turns on the side notch over other apps. The microphone comes first: Android refuses the notch without it. */
export async function startNotch() {
  const { granted } = await requestRecordingPermissionsAsync();
  if (!granted) return openSheet(<Notice icon="mic" title="LocalFlow cannot hear you" text="Allow the microphone in the phone's settings, then turn on the side notch again." action={{ label: 'Open settings', run: () => void Linking.openSettings() }} />);
  turnNotchOn();
  if (!notch().allowed) askToShow(false);
}

/** Opens one of Android's screens, and says what is next when the person comes back. */
const go = (open: () => void) => () => {
  open();
  const back = AppState.addEventListener('change', next => { if (next !== 'active') return; back.remove(); if (notch().allowed) showToast('The side notch is on'); else askToShow(true); });
};
/** Android 15 refuses this at first to an app that was installed from a file, and shows the way around it only after that. */
function askToShow(refused: boolean) {
  const list = { label: 'Open the list', run: go(openNotchSettings) }, info = { label: 'Open app info', run: go(() => void Linking.openSettings()) };
  openSheet(refused
    ? <Notice title="One more step" text="Android asks this for apps installed from a file. In the app info, tap the three dots in the corner and choose Allow restricted settings. Then open the list again and turn on LocalFlow." action={info} second={list} />
    : <Notice title="Let LocalFlow show over other apps" text="Find LocalFlow in the list that opens and turn it on. The notch then waits at the side of the screen, in every app. If Android says the app was denied access, press OK and come back here." action={list} />);
}

/** Right after pairing, when the notch has a computer to talk to. False when there is nothing to offer. */
export function offerNotch() {
  if (!available || notch().on) return false;
  openSheet(<Notice icon="mic" title="Talk in every app" text="The notch from your computer can wait at the side of the screen, in every app. Touch it, tap the microphone and talk: your computer writes the words down and they are copied, ready to paste." action={{ label: 'Turn it on', run: () => void startNotch() }} second={{ label: 'Not now', run: () => undefined }} />);
  return true;
}
