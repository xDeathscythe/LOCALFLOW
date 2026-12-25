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
