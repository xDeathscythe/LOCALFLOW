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

## Home screen, search and sharing

Install the native app, open it and pair your computer. Add **Page**, **Favorites**, **Recent pages** or **Quick actions** in the widget gallery. In **Settings → Home screen and search**, pick a page or leave the widget on the most recently changed page. Quick actions opens a new note, dictation or a question for Niwa in a new chat (a new garden in builds without chat). Niwa uses your computer and its model connection. Android also has a compact **Quick note** widget with **Add text**.

Hold the app icon to start a note, dictate, record a meeting or search. Recording still needs confirmation. On iPhone, find LocalFlow in Shortcuts to create a page, search, append or open by name. Run a shortcut with Siri or assign it to the Action button. The app opens for these actions. If names repeat, choose the intended page.

Widgets follow the system appearance. iOS marks titles private for system redaction. Android requests the home screen and hides titles on other hosts by default. **Show titles when locked** opts into displaying them where the system allows. Spotlight and Android AppSearch (Android 12 and up, on supporting launchers) receive page titles and identifiers only. Turn off **Pages in system search** to clear the index. Trash and unpairing clear corresponding entries. Going offline keeps them available.

Choose LocalFlow in another app’s share sheet to save plain text, a web address, pictures or files to a new page, an existing page or a new database row. Files up to 25 MB each stay in the phone’s outbox until sync. Web pages are saved as links. Audio can also be transcribed. In a downloaded page picture tap **Read text**. Supported iPhones and iPads use VisionKit. Android uses bundled Latin-script recognition and QR scanning. Both process pictures on device.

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

Expo Go runs everything except what needs its own native code: widgets, shortcuts, system search, text recognition, receiving things shared from other apps, recording in the background, and the Android side notch and voice keyboard. Those need a build of the app:

```sh
npx expo prebuild
npx expo run:android      # or: npx expo run:ios, on a Mac
```

### Native Release builds

Use Node 24 and `npm ci` in this folder. Both native projects are generated and ignored by Git.
After changing app configuration or native dependencies, regenerate with
`npx expo prebuild --clean --platform android --no-install` or the equivalent for `ios`.

For Android, install JDK 17 or 21 and the Android SDK with CMake 3.31.6. Set `JAVA_HOME` and
`ANDROID_HOME`. Enable long paths on Windows. Run one of the following from `mobile/`.

| Build computer | Command | Arm64 phones only |
| --- | --- | --- |
| Windows | `./scripts/build-android.ps1` | add `-Architectures arm64-v8a` |
| macOS or Linux | `./scripts/build-android.sh` | add `arm64-v8a` |

The default `dist/LocalFlow-<version>.apk` supports arm64-v8a phones and x86_64 emulators.
Install with `adb install -r dist/LocalFlow-<version>.apk`. The development signing key is public.
Use this APK only for testing. For a private local build, both scripts accept a `LOCALFLOW_KEYSTORE`
path with a password file at `<keystore>.pass`. Keep both files outside the repository.

On a Mac with Xcode, an installed iOS Simulator runtime and CocoaPods, run
`./scripts/build-ios-simulator.sh`. It prints the path to a Release app for the simulator.
You can pass an absolute temporary DerivedData directory as the first argument.
Local ad hoc signing preserves the simulator entitlements needed for secure storage. No Apple account is needed for the simulator. TestFlight or App Store distribution requires an
Apple Developer Program team, access to App Store Connect, a distribution signing identity and
provisioning profiles for the app and sharing extension with the shared App Group
`group.app.localflow.mobile`. Configure these in Xcode or [EAS Build](https://docs.expo.dev/build/introduction/).
The simulator app cannot be installed on a physical iPhone.

The **Windows and macOS** workflow compares `mobile/` and `host/link/` against the last green run.
Select **Only build and test Android and iPhone** for a manual phone-only run. It keeps the development
APK and screenshots. Android opens the first screen and pairs with a temporary host to fetch a test note.
The iPhone job checks for the welcome button on a new simulator using on-device text recognition. The **Windows release** workflow includes
`LocalFlow-<version>-Android-development.apk` in the same draft and checksum list as Windows.

On the computer turn on **Profile > Phone** and scan the code it shows.

### Native integration builds

The config plugin generates the WidgetKit target and registers icon shortcuts. The SDK 58 share extension and the widgets use `group.app.localflow.mobile`. Only the displayed widget rows, privacy preference and incoming share payloads belong there. Pairing secrets stay in the main app. A simulator build needs no account. Distribution to devices with App Groups requires a paid Apple Developer membership, the registered group and provisioning for the app, `app.localflow.mobile.FlowWidgets` and `app.localflow.mobile.expo-sharing-extension`.

After Android prebuild, `npm run check:system:android` assembles the local integration library using the Android SDK. The regular APK build includes it too. Test a cold launch and a second shortcut with the app running, switch system appearance, then trash a displayed page and unpair. Verify stale titles disappear. Try sharing a photo and PDF in airplane mode and reconnect to check the desktop copy.

## Check it

```sh
npm run typecheck
npm run export                       # bundles for both systems
npx expo-doctor
node ../tests/mobile-ui.test.mjs     # the logic behind the screens
# From the repository root, with both npm dependency trees installed
npm run test:mobile
npm run test:mobile:meeting-preview && npm run test:mobile:activity-preview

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
