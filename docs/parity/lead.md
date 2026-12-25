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
| mob.apps | needs | The phone app is not on GitHub yet. The data and the notes screens are prepared for it; the owner has to push the app, and stores need developer accounts. |
| mob.home | needs | The phone app is not on GitHub yet. The data and the notes screens are prepared for it; the owner has to push the app, and stores need developer accounts. |
| mob.toolbar | needs | The phone app is not on GitHub yet. The data and the notes screens are prepared for it; the owner has to push the app, and stores need developer accounts. |
| mob.widgets | needs | The phone app is not on GitHub yet. The data and the notes screens are prepared for it; the owner has to push the app, and stores need developer accounts. |
| mob.quick-note | needs | The phone app is not on GitHub yet. The data and the notes screens are prepared for it; the owner has to push the app, and stores need developer accounts. |
| mob.share-sheet | needs | The phone app is not on GitHub yet. The data and the notes screens are prepared for it; the owner has to push the app, and stores need developer accounts. |
| mob.shortcuts | needs | The phone app is not on GitHub yet. The data and the notes screens are prepared for it; the owner has to push the app, and stores need developer accounts. |
| mob.spotlight | needs | The phone app is not on GitHub yet. The data and the notes screens are prepared for it; the owner has to push the app, and stores need developer accounts. |
| mob.live-text | needs | The phone app is not on GitHub yet. The data and the notes screens are prepared for it; the owner has to push the app, and stores need developer accounts. |
| mob.swipe | needs | The phone app is not on GitHub yet. The data and the notes screens are prepared for it; the owner has to push the app, and stores need developer accounts. |
| mob.tablet | needs | The phone app is not on GitHub yet. The data and the notes screens are prepared for it; the owner has to push the app, and stores need developer accounts. |
| mob.layouts | needs | The phone app is not on GitHub yet. The data and the notes screens are prepared for it; the owner has to push the app, and stores need developer accounts. |
| mob.agents-app | not applicable | A second phone app only for agents; the phone app itself is still missing. |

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
| notif.push | needs | the phone app and a push service |
| set.open-links-app | not applicable | localflow-note links always open the app; there is no browser version to choose |
| set.beta-channel | not applicable | LocalFlow has one release line |
| block.meeting-notes | other area | docs/parity/meetings.md on the meetings branch |
| int.zapier | needs | these services cannot reach a home computer; a public server is needed. Webhooks from LocalFlow can call their addresses |
| int.siri-ifttt | needs | a public server and an app at these services |
| site.publish | needs | a host: the website export writes a complete folder that any host can serve |
| cal.scheduling | needs | booking links need a server others can reach; "Free times" writes the free hours as text |
| page.last-edited | done | date everywhere; "by whom" is the owner, other people need sharing |
| page.analytics | done | own views per day; views of other people need sharing |
| int.tokens | done | own tokens with scope and page list; OAuth would need a server |
