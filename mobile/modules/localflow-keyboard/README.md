# LocalFlow Voice and the side notch

An Android input method inside the phone app. Hold the stone, speak, let go: the text is in the field of whatever app is
open. The words are written by the Whisper model on the paired computer, over the encrypted link in
`docs/link-protocol.md`. On iOS and in Expo Go the module is absent and every function in `index.ts` does nothing.

## How it works

| File | Purpose |
| --- | --- |
| `index.ts` | What the app calls: the pairing, the keyboard's state and settings, the notch |
| `link/LinkCrypto.kt`, `link/LinkClient.kt` | The phone's side of the protocol: keys, frames, endpoint race, session, `transcribe`, cancel |
| `link/LinkStore.kt` | The pairing, encrypted with a key that never leaves the Android Keystore |
| `voice/Recorder.kt` | 16 kHz microphone; open only while the person talks |
| `voice/PhraseSplitter.kt` | A port of `src/lib/phrases.mjs`: one phrase per pause, by loudness alone |
| `voice/Dictation.kt`, `voice/PhraseStore.kt` | Sends phrases while the person keeps talking, writes them in spoken order, keeps the ones that could not go |
| `voice/Text.kt` | Spaces between phrases and deleting one visible character, from Unicode properties |
| `voice/Status.kt`, `view/` | The line of words, and the drawing |
| `VoiceKeyboardService.kt` | The input method that joins them |
| `NotchService.kt`, `notch/` | The side notch over other apps, with the same recorder, splitter and sending |
| `MicrophoneActivity.kt` | Asks for the microphone, which an input method cannot do itself |

The app pairs and hands the result over with `setLink`. Call it after pairing, when the language or cleanup changes, once
at every start (the Keystore can lose its key, for example after a restore), and with `null` after unpairing.

A phrase belongs to the field it was spoken into. If that field is gone when the text arrives, the keyboard offers it as
"1 phrase is waiting" and writes it only when asked. Sound that has no text yet stays in the app's private folder until it
is written or discarded. Password fields are never recorded. A field that asks keyboards not to learn (incognito tabs)
records only after a tap, and its phrases stay in memory.

The app has to allow plain HTTP (`usesCleartextTraffic`), because the link carries its own encryption on the home network.

## The side notch

The notch from the computer (`public/edge-shape.js`, `public/spring.js`, `public/edge-panel.css`) at the side of every app, in
that page's own pixels: a thin line that opens under the finger to Niwa's garden, the microphone and the transcripts. The
microphone starts and stops with a tap; holding the notch talks while held, also when it is closed, and it can be dragged up
and down. When the last words have arrived they are on the clipboard and shown beside the notch for a few seconds, with
**Save to a page**. `src/ui/SideNotch.tsx` is the same notch inside the app. Change the three together.

- It is an ordinary window over other apps (`SYSTEM_ALERT_WINDOW`) held by a foreground service of the type `microphone`.
  Version 0.4.1 used an accessibility service, which could also type into the open field, but Play Protect refuses to
  install a downloaded app that declares one, and warns about SMS and notification access in the same way:
  https://developers.google.com/android/play-protect/warning-dev-guidance
- Android gives the microphone only to a service that was started while the app was on the screen. So the service starts from
  the app and stays; after a restart of the phone the notch is back when LocalFlow has been opened once. The microphone
  itself is open only while the notch shows its moving lines.
- Phrases that could not be sent are kept, as on the keyboard. A dot marks them; a tap shows Retry and Discard.
- It is hidden while LocalFlow is on the screen, which has the same notch, and while a phone is turned on its side. It stops
  by itself after two minutes without speech and when the screen goes dark.
- For an app installed from a file Android 15 may call the permission a "restricted setting": App info, the menu in the
  corner, **Allow restricted settings**.

On an emulator: `adb shell appops set app.localflow.mobile SYSTEM_ALERT_WINDOW allow` and
`adb shell pm grant app.localflow.mobile android.permission.RECORD_AUDIO`, then turn it on in the app's settings.

## Turning the keyboard on

Android settings, System, Keyboard, On-screen keyboard: turn on **LocalFlow Voice** (`openKeyboardSettings()` goes there).
Then choose it with the keyboard button in the navigation bar (`showKeyboardPicker()`). The keyboard key at the bottom left goes back
to the previous keyboard; hold it to choose another.

## Tests

`node tests/keyboard-module.test.mjs` checks the TypeScript side and the names Android looks up. The Kotlin tests are in
`android/src/test`; they also run `tests/keyboard-host.mjs`, the real host with a pretend speech model, so `node` must be
on the path. In the prebuilt app: `gradlew :localflow-keyboard:testDebugUnitTest`.

## Checking it on an emulator

```sh
APP=app.localflow.mobile
IME=$APP/expo.modules.localflowkeyboard.VoiceKeyboardService
export MSYS_NO_PATHCONV=1                               # Git Bash on Windows rewrites /sdcard otherwise

# Pair in the app first. On an emulator 10.0.2.2 is this computer.
adb shell ime enable $IME
adb shell ime set $IME
adb shell settings get secure default_input_method      # prints $IME
adb shell am start -a android.settings.SETTINGS         # then tap the search field, and look:
adb exec-out screencap -p > keyboard.png

# The permission: tap "Allow" on the keyboard and answer Android's question, or without the screen:
adb shell pm grant $APP android.permission.RECORD_AUDIO

# Hold the stone for six seconds; x and y are its middle in keyboard.png. The log shows the microphone open and close.
adb shell input swipe <x> <y> <x> <y> 6000
adb shell dumpsys audio | grep "pack:$APP"

# Read the text back.
adb shell uiautomator dump /sdcard/view.xml && adb shell cat /sdcard/view.xml | grep -o 'text="[^"]*"'
```

Sound: `adb emu avd hostmicon` lets the emulator hear this computer's microphone while you speak. Injecting a file through
the emulator's gRPC `injectAudio` made version 37.1.11 hang and crash on Windows, so do not build on it. Without any
sound, a debug build can be given a phrase as if the connection had been lost when it was spoken. The keyboard then offers
it with **Insert**, which exercises the link, the model and the writing:

```sh
adb push tests/fixtures/dictation.wav /data/local/tmp/phrase.wav
adb shell "run-as $APP sh -c 'mkdir -p no_backup/localflow-keyboard-phrases; cat /data/local/tmp/phrase.wav > no_backup/localflow-keyboard-phrases/1766550000000-aaaaaaaaaaaa.wav'"
adb shell am force-stop $APP                            # also turns the keyboard off: enable and set it again
```

Also worth a look: LocalFlow closed on the computer (Retry and Discard), a password field, an incognito tab, dark theme
and landscape. `adb shell ime reset` puts the old keyboard back.
