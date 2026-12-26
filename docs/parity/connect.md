# Connections with the own key

Services reached straight from this computer with the user's own key, no LocalFlow server: `host/notes/connect/`
(net.cjs address checks through `host/notes/network-address.cjs`, services.cjs one adapter per service, ics.cjs,
smtp.cjs, connect-host.cjs), the store side in `host/notes/connect/synced-store.mjs` (the importer and update by key of
`database-transfer.mjs`), types in `src/lib/features-connect.ts`, the card "Services" in Settings → Connections
(`src/components/connect/ServicesCard.tsx`). Keys, calendar and table addresses are kept by
`host/account/secure-store.mjs` (DPAPI on Windows, a Keychain key on macOS) in `<profile>/connections/keys.json`, outside
the notes, so never in backups or sync. Everything is off until a key or an address is entered. Refresh when LocalFlow
starts and every 15 minutes, backoff after failures up to 4 hours, Retry-After and rate-limit headers respected, at most
5000 rows per source and 30 pages per request series.

Tests: `npm run test:connect` (stand-in servers for GitHub, GitLab, Jira, Linear, Slack, a mail server with TLS and
STARTTLS, calendar and table addresses, all with made-up data) and `npm run test:ui-connect` (built interface with the
real host: Mac dark, Mac light, Windows dark).

| id | status | where it is, test or screenshot; or what is missing |
| --- | --- | --- |
| block.link-preview | partial | Bookmarks of GitHub issues, pull requests and repositories (public ones without a key, GitHub Enterprise by address), GitLab issues, merge requests and projects, Jira issues, Linear issues and Slack messages (bot token) show a live line: state, number, people, labels, updated; refreshed every 5 minutes while visible (`live-link.tsx`, `connectPreview`; test:connect, ui-connect "live-bookmark"). Asana, Trello, Zoom, Figma, Zendesk, Dropbox, OneDrive, Box and the other services of the list stay plain bookmarks: each needs its own adapter and an account to test against. Without a key: title, author, provider and picture through OpenGraph and oEmbed for Google Drive, Pitch, Figma, Slideshare and every site with an oEmbed address (link-preview.cjs, editor-store.test). A live line for Asana, Trello, Zoom, Zendesk, Dropbox, OneDrive, Box, Lucid, ClickUp, Amplitude and GRID needs each service's API, an app registration and an account to test against. |
| prop.connected | partial | A GitHub pull request that names a task ID writes its address into a chosen URL property of the task (`connectSyncRule`, `connectTaskStatus`; test:connect). Google Drive, Figma and Zendesk properties and a live state inside the table cell are not built. |
| int.synced-db | partial | Synced databases of GitHub issues and pull requests, GitLab issues, Jira issues (project key or JQL, Cloud and Server) and Linear issues (team key), and of any https CSV or JSON address; own properties stay, rows removed at the source are archived and come back when they return (test:connect, ui-connect "synced-database"). Asana, Salesforce and the other hosted sources are not built. |
| int.slack | partial | Messages to a channel from automations and buttons (webhook or bot token), previews of message links with a bot token. Creating pages from Slack (/command, message actions) needs a public address for Slack to call, which a desktop app without a server does not have. |
| int.github | partial | Pull requests that name a task ID (TASK-12) in the title move the task's status: open, merged and closed each to a chosen option, only when the pull request changes (test:connect). Pull request activity as comments on the task is not built. |
| int.jira | partial | Jira issues as a synced database and live previews, one way (Jira → LocalFlow). Writing changes back to Jira (transitions, fields) is not built. |
| auto.action.mail | done | "Send by itself" sends through the own mail server (SMTP over TLS or STARTTLS, app password): to, cc, bcc, subject, message, sender name, reply-to; without a mail server, or when sending fails, the draft opens as before (`database-actions.mjs`, `database-host.cjs`, `smtp.cjs`; test:connect "mail", "Slack: … automations and buttons"). |
| auto.action.slack | done | Action "Send a Slack message" with message and channel; sent by the host through the Slack connection, failures as a notice and an automation error (test:connect). |
| btn.action.mail | done | As auto.action.mail, for database buttons and buttons on a page; the host sends at once after the press. |
| btn.action.slack | done | As auto.action.slack, for database buttons and buttons on a page. |
| cal.accounts | partial | Google calendars of the account plus any number of calendar subscriptions by address: iCloud public calendars, published Outlook calendars, any https .ics; repeating events, exceptions, moved occurrences, IANA and Windows time zones; each with its own color and switch in the Notes calendar (`ics.cjs`, `connectCalendar`; test:connect, ui-connect "calendar"). Read only; private iCloud and Outlook calendars without a published address need a sign-in at Apple or Microsoft. |
