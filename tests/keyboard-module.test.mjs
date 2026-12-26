import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const folder = new URL('../mobile/modules/localflow-keyboard/', import.meta.url), read = path => readFileSync(new URL(path, folder), 'utf8');
const source = stripTypeScriptTypes(read('index.ts'));
let loads = 0;
const load = native => {
  globalThis.keyboardNative = native;
  const expo = 'data:text/javascript,' + encodeURIComponent(`export const requireOptionalNativeModule = name => name === 'LocalFlowKeyboard' ? globalThis.keyboardNative : null; // ${++loads}`);
  return import('data:text/javascript,' + encodeURIComponent(source.replace("'expo'", JSON.stringify(expo))));
};

const absent = await load(null);
assert.equal(absent.available, false);
await absent.setLink({ deviceId: 'a' }); await absent.setLink(null);
assert.equal(absent.isEnabled(), false); assert.equal(absent.isSelected(), false);
absent.openKeyboardSettings(); absent.showKeyboardPicker(); absent.turnNotchOn(); absent.turnNotchOff(); await absent.setNotchSide('left');
assert.deepEqual(absent.notch(), { on: false, allowed: false, side: 'right', y: null });

const given = [], present = await load({ setLink: async link => { given.push(link); }, isEnabled: () => true, isSelected: () => true, openKeyboardSettings: () => given.push('settings'), showKeyboardPicker: () => given.push('picker') });
assert.equal(present.available, true);
await present.setLink({ deviceId: 'a', endpoints: ['http://x'] }); await present.setLink(null); present.openKeyboardSettings(); present.showKeyboardPicker();
assert.deepEqual(given, ['{"deviceId":"a","endpoints":["http://x"]}', null, 'settings', 'picker']);
assert(present.isEnabled() && present.isSelected());

// Names in the manifest and the module config are only checked by Android at run time.
const code = 'android/src/main/java/expo/modules/localflowkeyboard/', manifest = read('android/src/main/AndroidManifest.xml');
for (const [, name] of manifest.matchAll(/android:name="\.(\w+)"/g)) assert(read(`${code}${name}.kt`).includes(`class ${name}`), name);
// Play Protect refuses to install a downloaded app that declares one of these.
assert(!/BIND_ACCESSIBILITY_SERVICE|BIND_NOTIFICATION_LISTENER_SERVICE|(READ|RECEIVE)_SMS/.test(manifest));
for (const name of JSON.parse(read('expo-module.config.json')).android.modules) assert(read(`${code}${name.split('.').pop()}.kt`).includes('Name("LocalFlowKeyboard")'));
console.log('KEYBOARD_MODULE_OK');
