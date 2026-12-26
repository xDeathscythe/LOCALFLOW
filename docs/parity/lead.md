# Sharing, accounts, administration, mail and phone

| id | status | where, or what it takes |
| --- | --- | --- |
| share.invite | needs | Needs a LocalFlow server that stores and shares pages between accounts (the account service only signs in and connects one owner's devices), plus production sign-in (Clerk) and Google verification. |
| share.levels | needs | Needs a LocalFlow server that stores and shares pages between accounts (the account service only signs in and connects one owner's devices), plus production sign-in (Clerk) and Google verification. |
| share.inherit | needs | Needs a LocalFlow server that stores and shares pages between accounts (the account service only signs in and connects one owner's devices), plus production sign-in (Clerk) and Google verification. |
| share.row-rules | needs | Needs a LocalFlow server that stores and shares pages between accounts (the account service only signs in and connects one owner's devices), plus production sign-in (Clerk) and Google verification. |
| share.presence | needs | Needs a LocalFlow server that stores and shares pages between accounts (the account service only signs in and connects one owner's devices), plus production sign-in (Clerk) and Google verification. |
| share.roles | needs | Needs a LocalFlow server that stores and shares pages between accounts (the account service only signs in and connects one owner's devices), plus production sign-in (Clerk) and Google verification. |
| share.groups | needs | Needs a LocalFlow server that stores and shares pages between accounts (the account service only signs in and connects one owner's devices), plus production sign-in (Clerk) and Google verification. |
| share.teamspaces | needs | Needs a LocalFlow server that stores and shares pages between accounts (the account service only signs in and connects one owner's devices), plus production sign-in (Clerk) and Google verification. |
| share.invite-link | needs | Needs a LocalFlow server that stores and shares pages between accounts (the account service only signs in and connects one owner's devices), plus production sign-in (Clerk) and Google verification. |
| share.directory | needs | Needs a LocalFlow server that stores and shares pages between accounts (the account service only signs in and connects one owner's devices), plus production sign-in (Clerk) and Google verification. |
| share.slack-contacts | needs | Needs sharing between people first, and a Slack app registered by the owner. |
| acc.login | partial | Google sign-in works through the account service. Other methods need to be switched on in the owner's Clerk project (Apple and Microsoft need developer accounts, SAML a paid plan). |
| acc.2fa | needs | Handled by the identity provider: the owner has to switch it on in the Clerk project; there is no screen for it in LocalFlow. |
| acc.emails | needs | Handled by the identity provider: the owner has to switch it on in the Clerk project; there is no screen for it in LocalFlow. |
| acc.delete | needs | Handled by the identity provider: the owner has to switch it on in the Clerk project; there is no screen for it in LocalFlow. |
| acc.logout-all | needs | Each connected device can be revoked in Account & connections; one button for all needs a change and new deployment of the account service. |
| acc.plans | not applicable | LocalFlow has no paid plans and no support staff with access to notes. |
| acc.support-access | not applicable | LocalFlow has no paid plans and no support staff with access to notes. |
| adm.sso | not applicable | Company administration of many members. LocalFlow keeps one person's notes on their own computer. |
| adm.scim | not applicable | Company administration of many members. LocalFlow keeps one person's notes on their own computer. |
| adm.audit-log | not applicable | Company administration of many members. LocalFlow keeps one person's notes on their own computer. |
| adm.dlp | not applicable | Company administration of many members. LocalFlow keeps one person's notes on their own computer. |
| adm.domains | not applicable | Company administration of many members. LocalFlow keeps one person's notes on their own computer. |
| adm.security-switches | not applicable | Company administration of many members. LocalFlow keeps one person's notes on their own computer. |
| adm.org-console | not applicable | Company administration of many members. LocalFlow keeps one person's notes on their own computer. |
| adm.content-search | not applicable | Company administration of many members. LocalFlow keeps one person's notes on their own computer. |
| adm.legal-hold | not applicable | Company administration of many members. LocalFlow keeps one person's notes on their own computer. |
| adm.ip | not applicable | Company administration of many members. LocalFlow keeps one person's notes on their own computer. |
| adm.workspace-analytics | not applicable | Company administration of many members. LocalFlow keeps one person's notes on their own computer. |
| adm.transfer | not applicable | Company administration of many members. LocalFlow keeps one person's notes on their own computer. |
| adm.ai-controls | not applicable | Company administration of many members. LocalFlow keeps one person's notes on their own computer. |
| adm.connections | not applicable | Company administration of many members. LocalFlow keeps one person's notes on their own computer. |
| adm.sidebar-presets | not applicable | Company administration of many members. LocalFlow keeps one person's notes on their own computer. |
| adm.residency | not applicable | Company administration of many members. LocalFlow keeps one person's notes on their own computer. |
| adm.deploy | not applicable | Company-wide installation. LocalFlow is copied or installed per computer. |
| mail.client | needs | Needs mailbox access: a Google project with the restricted Gmail permission, which requires a yearly paid security assessment before other people may use it. Notion itself closed this app on 22 September 2026. |
| mail.views | needs | Needs mailbox access: a Google project with the restricted Gmail permission, which requires a yearly paid security assessment before other people may use it. Notion itself closed this app on 22 September 2026. |
| mail.snippets | needs | Needs mailbox access: a Google project with the restricted Gmail permission, which requires a yearly paid security assessment before other people may use it. Notion itself closed this app on 22 September 2026. |
| mail.editor | needs | Needs mailbox access: a Google project with the restricted Gmail permission, which requires a yearly paid security assessment before other people may use it. Notion itself closed this app on 22 September 2026. |
| mail.reminders | needs | Needs mailbox access: a Google project with the restricted Gmail permission, which requires a yearly paid security assessment before other people may use it. Notion itself closed this app on 22 September 2026. |
| mail.multi-account | needs | Needs mailbox access: a Google project with the restricted Gmail permission, which requires a yearly paid security assessment before other people may use it. Notion itself closed this app on 22 September 2026. |
| mail.save-to-page | needs | Needs mailbox access: a Google project with the restricted Gmail permission, which requires a yearly paid security assessment before other people may use it. Notion itself closed this app on 22 September 2026. |
| mail.offline | needs | Needs mailbox access: a Google project with the restricted Gmail permission, which requires a yearly paid security assessment before other people may use it. Notion itself closed this app on 22 September 2026. |
| mail.auto-label | needs | Needs mailbox access: a Google project with the restricted Gmail permission, which requires a yearly paid security assessment before other people may use it. Notion itself closed this app on 22 September 2026. |
| mail.schedule | needs | Needs mailbox access: a Google project with the restricted Gmail permission, which requires a yearly paid security assessment before other people may use it. Notion itself closed this app on 22 September 2026. |
| mob.apps | needs | The apps are in this repository and run on iPhone and iPad simulators and an Android emulator, paired with a computer. Releases carry an Android APK for testing. Giving out the iPhone app and store listings need the owner's Apple Developer and Google Play accounts. |
| mob.home | done | The phone bar opens Home, Notes AI chats, Meetings, Inbox, search and new page. Questions go to the paired computer. Opened conversations and the inbox are cached offline. |
| mob.toolbar | done | The keyboard toolbar adds page mentions, shared comments and images. Its block menu handles colour, move, duplicate and delete alongside formatting, list indentation and undo/redo. |
| mob.widgets | done | WidgetKit and Android home widgets show a chosen page, favourites, recent pages and quick actions. App Group and privacy tests cover title-only snapshots and clearing on unpair. Device gallery placement still needs a manual check. |
| mob.quick-note | done | Android Quick note widget and four app icon actions on both phones. The meeting and dictation routes wait for confirmation before recording. |
| mob.share-sheet | done | Save links, text, pictures and files to a page, new page or database row. phone-system.test covers offline copies, restart and sync for all three destinations. Web pages are saved as links, files up to 25 MB each. |
| mob.shortcuts | done | Four foreground App Intents and Siri phrases for create, search, append and open. Xcode extracted the shortcuts and the simulator ran the handlers. Siri and Action button assignment need device testing. Android uses launcher shortcuts and widgets. |
| mob.spotlight | done | Core Spotlight and Android 12+ AppSearch index visible page titles. Phone tests cover removal, unpairing and opt-out. Android result visibility depends on the launcher. |
| mob.live-text | done | Read text uses VisionKit on supported Apple devices and bundled Latin text recognition and QR scanning on Android. The editor action and Android recognition of text, a link and a QR code were tested. Requires a downloaded picture. VisionKit needs compatible hardware for a recognition check. |
| mob.swipe | done | Swipe right to read or unread, left to archive or restore. Hold or use the menu to open, change status or snooze for an hour. Edits queue offline. |
| mob.tablet | done | Wide mobile windows show the tree and two page panes. Columns adapt to their pane. Drag tree entries, unsorted table rows and board cards. Installed builds add Command or Ctrl shortcuts for navigation. |
| mob.layouts | done | Mobile View options edits tabs, layouts, nested filters, sorting, grouping, property visibility and order. Manage properties edits columns and choices. Templates and cached edits sync through Link. Complex layouts have reading views. |
| mob.agents-app | not applicable | A second phone app only for agents; agents are used in the phone app itself through AI chats. |

## Decided over several areas

| id | status | where, or what it takes |
| --- | --- | --- |
| nav.recents-sync | done | the sync between the owner's computers carries recent pages, favorites, sections and settings (host/sync, tests/sync-stores.test.mjs); real sign-in and tunnel not run |
| page.translate | done | Ask AI and the page menu (tests/ui-ai.test.mjs) |
| db.convert-from-table | done | menu of the simple table (tests/ui-editor.test.mjs, tests/database-transfer.test.mjs) |
| db.build-with-ai | done | Ask AI, Build a database, with a preview (tests/ui-ai.test.mjs) |
| prop.date-natural | done | date picker reads words such as "tomorrow 5pm" (tests/dates.test.ts), the store reads written dates |
| prop.person | done | local people, "me", limit, default. Groups and notices to other people need accounts of others |
| formula.editor | done | tests/ui-database-setup.test.mjs, tests/database-formulas.test.mjs |
| form.ai | done | Ask AI, Build a form (tests/ui-ai.test.mjs) |
| btn.action.notify | done | notice and inbox on the owner's computers; notices to other people need accounts of others |
| auto.action.notify | done | notice and inbox on the owner's computers; notices to other people need accounts of others |
| ws.multi-account | needs | one profile belongs to one owner by design; a second account needs a second profile |
| notif.push | needs | Local alerts for synced page and row reminders support open, Done and Later. Remote push from other people and its reply, archive and read actions require a server and developer accounts. |
| set.open-links-app | not applicable | localflow-note links always open the app; there is no browser version to choose |
| set.beta-channel | not applicable | LocalFlow has one release line |
| int.zapier | needs | these services cannot reach a home computer; a public server is needed. Webhooks from LocalFlow can call their addresses |
| int.siri-ifttt | needs | a public server and an app at these services |
| site.publish | needs | a host: the website export writes a complete folder that any host can serve |
| cal.scheduling | needs | booking links need a server others can reach; "Free times" writes the free hours as text |
| page.last-edited | done | date everywhere; "by whom" is the owner, other people need sharing |
| page.analytics | done | own views per day; views of other people need sharing |
| int.tokens | done | own tokens with scope and page list; OAuth would need a server |

# Built across areas

| id | status | where, or what it takes |
| --- | --- | --- |
| search.ai | done | Cmd/Ctrl + K offers `Ask AI: “…”` for every text; the answer with its sources comes in the Ask AI panel. ui-small-rows |
| search.command | done | own small search window above any app (Cmd/Ctrl + Shift + K, tray or menu bar entry "Search…"), src-tauri/src/command_search.rs; ui-native-shell, native-notes |
| export.chart-image | done | menu of the chart: Save as PNG, Save as SVG, copy (Chart.tsx) |
| key.peek-prev | done | Ctrl + Shift + K on both systems, buttons in the side page. ui-small-rows |
| key.peek-next | done | Ctrl + Shift + J on both systems. ui-small-rows |
| key.fill-right | done | Cmd/Ctrl + R in selected cells. ui-small-rows |
| key.fill-down | done | Cmd/Ctrl + D in selected cells (TableView.tsx) |
| adm.retention | done | Settings, "Delete pages in the Trash for good" after a chosen number of days; off at first |
| ai.personalize | done | name and picture of the assistant (AssistantFace.tsx). ui-small-rows |
| prop.ai-autofill | done | set in the property, runs on create, on update or now, with undo. ui-small-rows with a stand-in for the account |
| prop.ai-agent-autofill | done | "Agent with search" in the property: notes and web, again every day or week. ai-agent-autofill, ui-small-rows with a stand-in for the account |
| formula.ai | done | "Describe the formula" writes, fixes and explains it. ui-small-rows with a stand-in for the account |
| cal.menu-bar | done | next event beside the menu bar icon (macOS) or in the tray tooltip (Windows), list of the next six, shortcut that joins the call (Ctrl + Option/Alt + J), choice of calendars. shell.test |
| cal.command-menu | done | Cmd/Ctrl + K in the calendar: views, dates in words, calendars on and off, new event from words; ? lists the keys. ui-small-rows |
| clip.extension | partial | extensions/web-clipper for Chrome, Edge and Firefox, run in a real Chromium against LocalFlow (ui-clipper). A Safari version needs an Apple developer account |
| notif.meeting-detect | done | LocalFlow offers to record when an app uses the microphone and plays sound at the same time, on both systems (docs/meetings.md) |
