# LocalFlow for iPhone and Android

You talk, and the text is written down by your own computer. The phone also carries your pages, databases and gardens, and works without a connection.

Built with Expo SDK 58, React Native 0.88 and expo-router. It uses LocalFlow on the computer through the encrypted link in [`docs/link-protocol.md`](../docs/link-protocol.md).

## Inbox, chats and reminders

Use the bottom bar for Home, AI chats, Meetings, Inbox, Search and New page.
In Inbox, swipe right to mark an item read or unread, left to archive or restore.
Hold a row or tap its menu to open it or bring it back in an hour. Inbox changes
and page comments wait on this device until the paired computer reconnects.
Ask a question in a new or existing Notes AI chat with LocalFlow running on your
computer. Previously opened conversations stay readable offline.

Tap in the page body for the keyboard toolbar. Scroll it for more tools.
Use @ to mention a synced page, the speech bubble for page comments, and the
three dots to colour, move, duplicate or delete the current block.

The first upcoming reminder for a synced page or row triggers the notification
permission request. The phone schedules the next 56 local alerts from the last
sync. They can appear with the app closed. Delivery time depends on system
settings. Tap to open the page, choose Done to dismiss this alert or Later
to repeat it on this phone in an hour. Reopen the app to refresh the schedule.
Other people's updates arrive on sync. There is no remote push service.

## Room meetings

Pair once, then choose **Record a meeting** in a page’s **More actions** or in **Recordings**. You can also hold the Recordings icon in the open side notch. Tell everyone what you plan to record and wait for their agreement. The phone uses its microphone for people in the room. It cannot capture the other side of a phone call or a call in another app.

Use **Pause**, **Continue** and **Stop** in Recordings. The installed app can record with the screen locked. A call may interrupt the microphone. Recording resumes when the system returns it. After an app or battery failure, reopen LocalFlow to send what was saved. Recording does not restart after a crash.

Audio stays in the app’s document directory in parts. After Stop, LocalFlow sends it over the encrypted link when the paired computer is reachable. Keep the app open to finish sending. The computer applies your meeting settings, including speaker separation and audio retention, and writes the note in the first workspace. Check **Recordings** for progress, **Try again** or **Open meeting note**. Upgrade the computer too if it does not recognize meeting uploads.

## Notes and databases

The phone shows the first workspace. Archived pages and row templates stay out of the page tree.
Trash contains deleted pages. Locked pages and pages with unfamiliar rich content open for reading.
Tap a toggle, a checkbox, a callout icon or the pencil beside a mention to edit it. Desktop actions,
interactive HTML and embeds appear as cards. A synced block opens its source page.

Choose a database tab to switch views. Tap a parent row to open its sub-items and use the plus
button to choose a template. Archived rows have a separate read-only table. On small screens charts
show their values, dashboards link to widgets, maps list places, and forms list their questions.
Custom and unknown layouts show their rows as a table. Calculations come from the computer.
If a cell changed on both devices, both values appear on the database screen for comparison.

Unfinished database text and number edits stay on this device. Reopen the cell to continue and tap Save to send it to your computer. If the value has changed, tap Review unsaved edit in the database to copy the draft. Discard draft removes only that copy.

## Run it

```sh
cd mobile
npm install
npm run web        # preview in a browser with sample pages, no computer needed
npm start          # then scan the code with Expo Go or a development build
```

`EXPO_PUBLIC_FAKE=1 npm start` opens the sample pages on a phone too.

Expo Go runs everything except what needs its own native code: receiving things shared from other apps, recording in the background, and the Android side notch and voice keyboard. Those need a build of the app:

```sh
npx expo prebuild
npx expo run:android      # or: npx expo run:ios, on a Mac
```

On Windows, `scripts/build-android.ps1` makes the installable app, `dist/LocalFlow-<version>.apk` (`-Architectures arm64-v8a` for phones only). It needs CMake 3.31.6 from the Android SDK and long paths turned on in Windows. The app is signed with a development key; publishing it in a store needs a key of your own. After a change in `app.json` run `npx expo prebuild --platform android --clean` first.

An iPhone app can only be built on a Mac or with [EAS Build](https://docs.expo.dev/build/introduction/), and needs an Apple Developer account. Without either, open the project in Expo Go.

On the computer turn on **Profile > Phone** and scan the code it shows.

## Check it

```sh
npm run typecheck
npm run export                       # bundles for both systems
npx expo-doctor
node ../tests/mobile-ui.test.mjs     # the logic behind the screens
# From the repository root, with both npm dependency trees installed
npm run test:mobile
npm run test:mobile:meeting-preview && npm run test:mobile:activity-preview
npm run build:release && npm run test:mobile:desktop
```

## Where things are

| Folder | What is in it |
| --- | --- |
| `src/app` | routes, one file per screen |
| `src/ui` | colours, type, sheets, buttons, the microphone's place |
| `src/pages` | the page tree, search and page actions |
| `src/database` | list, table, board, gallery, calendar and editing of values |
| `src/voice` | the microphone button, the recording screen, the result sheet |
| `src/settings` | the computer's state in words, languages |
| `src/garden` | the list of gardens; the canvas is shared with the desktop in `../src/garden` |
| `src/core` | link, storage, sync and voice behind one interface, `src/core/types.ts` |
| `src/editor` | the page editor |
| `modules` | the Android side notch and voice keyboard |

`@/` is `mobile/src/`, `~/` is the repository's root. Files outside `mobile/` always take their packages from `mobile/node_modules`.

## Fonts and icons

Manrope is used under the SIL Open Font License (`assets/fonts/OFL.txt`). The three files are the 500, 700 and 800 weights of the official variable font, because Android 9 and older cannot choose a weight in a variable font. Icon paths come from [Lucide](https://lucide.dev/license) (ISC).
