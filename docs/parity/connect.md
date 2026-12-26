# Connections with the own key

Services reached straight from this computer with the user's own key, no LocalFlow server: `host/notes/connect/`
(net.cjs address checks through `host/notes/network-address.cjs`, services.cjs with GitHub, GitLab, Jira, Linear, Slack
and mail, one file per further service: asana.cjs, trello.cjs, zendesk.cjs, salesforce.cjs, figma.cjs, cloud-files.cjs
for Dropbox and Box, confluence.cjs, monday.cjs, granola.cjs, clickup.cjs, zoom.cjs; common.cjs, ics.cjs, smtp.cjs, connect-host.cjs), the store
side in `host/notes/connect/synced-store.mjs` (the importer and update by key of `database-transfer.mjs`), direct imports
in `host/notes/import/services.mjs` (run by the import worker like a file import), types in `src/lib/features-connect.ts`,
the card "Services" in Settings → Connections (`src/components/connect/ServicesCard.tsx`, grouped into work and tickets,
files and design, messages and mail). Keys, calendar and table addresses are kept by `host/account/secure-store.mjs`
(DPAPI on Windows, a Keychain key on macOS) in `<profile>/connections/keys.json`, outside the notes, so never in backups or
sync; the importer gets a key only inside its own thread, never in the interface. Everything is off until a key or an
address is entered and no request leaves before; Zoom links are read from the address alone, without any request.
Refresh when LocalFlow starts and every 15 minutes, backoff after failures up to 4 hours, Retry-After and rate-limit
headers respected (also by imports, which wait and ask again, and by monday.com's retry_in_seconds), at most 5000 rows
per source and 30 pages per request series.

Tests: `npm run test:connect` = `tests/connect.test.mjs` (stand-in servers for GitHub, GitLab, Jira, Linear, Slack, a mail
server with TLS and STARTTLS, calendar and table addresses) and `tests/connect-services.test.mjs` (stand-ins for Asana,
Trello, Figma, Zendesk, Salesforce, Dropbox, Box, Confluence Server, monday.com, Jira and GitHub write-back; imports
through the real import job), all with made-up data; `npm run test:ui-connect` (built interface with the real host: Mac
dark, Mac light, Windows dark, Windows static white, Mac static black). No real account of any service was used: every
adapter follows the public API documentation of the service (checked December 2026) and is verified against stand-ins
only. Tests force the Cloud adapter against loopback for Jira v3 issue creation, search and attachments
and Confluence REST v2 page and attachment import. `tests/connect-previews.test.mjs` covers the public providers.

## Creating issues and tasks

In Settings → Connections → Two-way, choose which fields to send and enable creation separately for each source.
Only new, named rows without an ID qualify. Existing rows are recorded on activation. The desktop host records a
row ID before making a creation request and never retries that row automatically, even after restarting. If a reply
is lost, check the service and enter the existing ID before making a replacement row. Search indexes may lag, so
new rows stay visible for up to a day while awaiting the first matching result. The next normal pull updates by ID.
Jira Cloud descriptions are edited as plain text paragraphs. Rich formatting may be lost when editing a description.

The host uses [Jira issues](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/),
[GitHub issues](https://docs.github.com/en/rest/issues/issues), [Asana tasks](https://developers.asana.com/reference/createtask)
and [ClickUp tasks](https://developer.clickup.com/reference/gettask). The paired iPhone and Android clients can add
rows and read imported files through the existing phone link. Setup, keys and service requests stay on the desktop.
The host test covers both operations, without running a phone simulator.

## Direct imports

`host/notes/import/service-files.mjs` limits each import to 400 file attempts, 25 MB per file and 200 MB of files
in total. It checks the source and each redirect. Only the configured API origin can receive its authorization header.
The report lists skipped files. Sources include [Asana attachments](https://developers.asana.com/reference/getattachmentsforobject),
[monday.com assets](https://developer.monday.com/api-reference/reference/assets-1),
[Jira attachments](https://developer.atlassian.com/cloud/jira/platform/rest/v2/api-group-issue-attachments/),
[Confluence attachments](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-attachment/) and
[Trello downloads](https://community.developer.atlassian.com/t/update-authenticated-access-to-s3/43681).

| id | status | where it is, test or screenshot; or what is missing |
| --- | --- | --- |
| block.link-preview | partial | Bookmarks of any page take title, description, author, provider and picture from OpenGraph and oEmbed without a key; a private Google file says it is private (link-preview.cjs; editor-store.test). Bookmarks show a live line, refreshed every 5 minutes while visible (`live-link.tsx`, `connectPreview`): GitHub issues, pull requests and repositories (public ones without a key, GitHub Enterprise by address), GitLab issues, merge requests and projects, Jira issues, Linear issues, Slack messages (bot token), Asana tasks and projects (old and new link forms), Trello cards and boards, Figma design, FigJam and slides files and projects (light `/files/:key/meta`), Zendesk tickets, Salesforce records (Lightning links), Dropbox and Box shared links and Box file and folder links, Confluence pages, and Zoom meetings, webinars, personal rooms and recordings without a key (test:connect, connect-services; ui-connect "live-bookmark"). ClickUp task links show live status using a personal token. On bookmark lookup, OneDrive, SharePoint, Pitch, Amplitude, Hex, GRID, Lucid and Whimsical use public OpenGraph and discovered oEmbed data, with a sentence for private or unavailable pages (connect-previews). Private content on these services requires opening the link while signed in. |
| prop.connected | partial | A web address in a database cell shows the live state of what it names: pull request, Figma file, Zendesk ticket, and every other link of block.link-preview, one answer per address shared for three minutes, at most three asked at a time; a switch on the URL property turns it off (`LiveState`, `liveState: false`; ui-connect "live-cells", connect-services). A GitHub pull request that names a task ID writes its address into a chosen URL property of the task (`connectSyncRule`). Google Drive files are not built: LocalFlow reads Drive only through a Google sign-in it does not have for files. |
| int.synced-db | done | Synced databases of GitHub issues and pull requests, GitLab issues, Jira issues (project key or JQL), Linear issues (team key), Asana tasks of a project, Trello cards of a board (archived ones included), Zendesk tickets (all, or a search; cursor pages), Salesforce records (an object such as Opportunity or a SELECT query; newest API version of the org, nextRecordsUrl paging), Figma files of a project, and any https CSV or JSON address; own properties stay, rows removed at the source are archived and come back when they return (test:connect, connect-services, ui-connect "synced-database"). Salesforce takes an access token, which ends with the session of the user; a new one is entered then. |
| int.slack | partial | Messages to a channel from automations and buttons (webhook or bot token), previews of message links with a bot token. Creating pages from Slack (/command, message actions) needs a public address for Slack to call, which a desktop app without a server does not have. |
| int.github | done | Pull requests that name a task ID (TASK-12) in the title move the task's status: open, merged and closed each to a chosen option, only when the pull request changes; with "Comments and reviews of the pull request as comments on the task" its comments, reviews and state become comments on that task, each once (`pullActivity`, `connectRowNotes`). Synced issues can be two-way: name, Open or Closed, assignees, labels and description go back (token with write access to Issues) (connect-services). New rows can create issues once in a selected repository. Pull-request-only sources cannot create issues. |
| int.jira | done | Two-way per synced source, off at first (Settings → Connections → Two-way…): status through the transitions of the workflow, summary, assignee (searched among the people who may work on the issue) and due date go back a few seconds after the change. If Jira changed the same field meanwhile, Jira's value is kept, the value from here becomes a comment on the row and the inbox says so; a change Jira refuses (no step to that status, unknown person) stays here, with one notice in the inbox and the reason in Settings (connect-services, ui-connect "two-way"). Priority, labels and multiline description also go back. New rows can create issues once, using the project key or a project selected for JQL. Type defaults to Task. Asana supports name, completion, assignee, due date, notes, existing workspace tags and creating tasks. |
| import.trello | done | JSON export of a board, as before, and directly with the Trello key and token (Import → From a service): the board is read as Trello's own export, so cards, lists, labels, dates, custom fields, checklists and comments come the same way (connect-services). Direct imports copy uploaded files to their cards. A JSON export alone contains links. |
| import.asana | done | CSV export as before, and directly with the Asana token (Import → From a service, link of a project): tasks as a database with sections (board view), done, assignee, due and start date, tags, custom fields; description as the page, subtasks as a checklist on it, comments as comments; a second import updates the first; waits when Asana asks (connect-services). Direct imports copy Asana uploads and create reciprocal Blocked by and Blocking relations. External dependencies and third-party files are reported. Section ordering may differ. |
| import.monday | done | Excel or CSV export as before, and directly with the monday.com token (link of a board): groups, status, dropdown, date and timeline, numbers, people, checkbox, link, mail and phone columns with their types, other kinds as text; subitems as a checklist on the item page, updates as comments (connect-services). Direct imports copy uploaded assets from items and updates into each item page. Formulas and mirrored values remain text. |
| import.confluence | done | HTML export as ZIP as before, and directly with the Confluence key (space key, or the link of a page with everything below it): the page tree, storage format converted (panels, code, tasks, links between pages, emoticons), inline pictures and other page attachments copied, footer comments as comments (connect-services against a Server stand-in). The Cloud REST v2 form is tested against a stand-in. Macros without content (table of contents, page trees) are left out and the report lists unknown ones. |
| import.jira | done | CSV export as before, and directly with the Jira key (project key or JQL): issues as a database with status (with its group), type, priority, assignee, reporter, labels, dates, parent and resolution; description as the page, comments as comments; a board view by status (connect-services, ui-connect "import-service"). Issue attachments are copied to the page on direct import. |
| import.granola | done | Import → From a service → Granola uses the [personal notes API](https://docs.granola.ai/introduction) with an optional start date. Summarized meetings become pages with attendees, summary, private notes and available transcripts, including paginated transcripts. Requires a plan and workspace that allow personal keys. Meeting photos stay in Granola. The report identifies unavailable transcripts and photos. Tested with stand-ins in connect-services. |
| auto.action.mail | done | "Send by itself" sends through the own mail server (SMTP over TLS or STARTTLS, app password): to, cc, bcc, subject, message, sender name, reply-to; without a mail server, or when sending fails, the draft opens as before (`database-actions.mjs`, `database-host.cjs`, `smtp.cjs`; test:connect "mail", "Slack: … automations and buttons"). |
| auto.action.slack | done | Action "Send a Slack message" with message and channel; sent by the host through the Slack connection, failures as a notice and an automation error (test:connect). |
| btn.action.mail | done | As auto.action.mail, for database buttons and buttons on a page; the host sends at once after the press. |
| btn.action.slack | done | As auto.action.slack, for database buttons and buttons on a page. |
| cal.accounts | partial | Google calendars of the account plus any number of calendar subscriptions by address: iCloud public calendars, published Outlook calendars, any https .ics; repeating events, exceptions, moved occurrences, IANA and Windows time zones; each with its own color and switch in the Notes calendar (`ics.cjs`, `connectCalendar`; test:connect, ui-connect "calendar"). Read only; private iCloud and Outlook calendars without a published address need a sign-in at Apple or Microsoft. |
