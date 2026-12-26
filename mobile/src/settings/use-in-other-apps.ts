import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { available, isEnabled, isSelected, notch, type NotchSide, openKeyboardSettings, setNotchSide, showKeyboardPicker, turnNotchOff } from '../../modules/localflow-keyboard';
import { startNotch } from './notch';

const read = () => available ? { keyboard: !isEnabled() ? 'off' as const : isSelected() ? 'in use' as const : 'on' as const, notch: notch() } : undefined;
/** Dictating into any Android app: the side notch over everything, and the LocalFlow Voice keyboard. Undefined where neither exists. */
export function useInOtherApps() {
  const [state, setState] = useState(read), look = () => setState(read());
  // Both are allowed in Android's own settings, so look again on the way back.
  useEffect(() => {
    if (!available) return;
    const changes = [AppState.addEventListener('change', next => { if (next === 'active') setState(read()); }), AppState.addEventListener('focus', () => setState(read()))];
    return () => changes.forEach(change => change.remove());
  }, []);
  return state && {
    ...state,
    openKeyboard: state.keyboard === 'off' ? openKeyboardSettings : showKeyboardPicker,
    turnNotch: (on: boolean) => { if (on) void startNotch().then(look); else { turnNotchOff(); look(); } },
    moveNotch: (side: NotchSide) => void setNotchSide(side).then(look),
  };
}
