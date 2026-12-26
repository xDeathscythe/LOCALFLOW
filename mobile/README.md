# LocalFlow for iPhone and Android

You talk, and the text is written down by your own computer. The phone also carries your pages, databases and gardens, and works without a connection.

Built with Expo SDK 58, React Native 0.88 and expo-router. It uses LocalFlow on the computer through the encrypted link in [`docs/link-protocol.md`](../docs/link-protocol.md).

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

Use **View options** in the top bar to edit the current view or manage tabs and properties.
Choose **Edit view** to rename the tab, change layout, combine rules with All or Any,
sort, group and arrange the visible properties. **Manage properties** changes the source
database, including in linked views. Converting a type needs a connected computer to
check every row first. Configure formulas, relations, rollups and button actions on the computer.
Offline edits use the rows saved on this phone. Queued template rows appear after sync.
Tap **Review unsent database changes** to copy a conflicting draft before discarding it.

### Tablets and foldables

Open a page in a wide window to see the page tree. Tap the split icon beside another page
to open both. The sidebar yields space first as you narrow the window. The second page
returns when there is room. Page columns follow their own pane width.
Drag the dotted handle to another handle to reorder pages, or onto a title to nest a page.
In a manually ordered table or board column, drag a handle to reorder rows. Remove sorts
first. Hold a board card to move between status or selection columns.

In installed builds, use Command on iPad or Ctrl on Android with K for search, 1 for all
pages or comma for settings. Rebuild the native app after changing the shortcut plugin.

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
npm run test:mobile:layout-preview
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
