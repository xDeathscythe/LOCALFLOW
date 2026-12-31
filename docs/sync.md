# Sync between the owner's computers

Notes stay on the owner's computers. Each keeps a complete copy (or only its own notes, by choice) and works without a
connection. Code: `host/sync/`, transport `host/remote/`, account `host/account/service.mjs`, page `src/components/SyncSettings.tsx`.

**Pausing.** On macOS and Windows the receiving computer checks the pause state again after fetching a batch or a missing
document. While paused it leaves those changes unapplied and does not acknowledge them. Sync now resumes from the last
saved cursor. Other computers can continue to sync with each other.

**Replicated form.** `replica.mjs` keeps, beside the notes and in the same SQLite file and transactions, one record per page,
document, database, row, comment thread, reminder, inbox entry and workspace setting (`remote_sync_*` tables). Every field has
a stamp: time, computer, and what that computer had already seen of this field. Times come from a hybrid logical clock, so
wrong clocks do no harm. Triggers note what changed; at the end of each write `capture()` compares those records with their
replicated form and stamps the differences. Lists of properties, views, options, comments, favorites and list values are
taken apart, with order keys instead of numbers. While sync is off, nothing is written and nothing is prepared.

**Workspaces.** Every workspace has its own database file and syncs on its own, with its own numbers and knowledge, over one
connection. The first ones of all computers are the same workspace; others have the same id everywhere and are made, empty, where
they are missing. Closed workspaces are opened for a moment. Moving one to the Trash counts for that computer; one deleted
for good does not come back there. The AI entries (skills, agents, chats) are one more such store with its own switch, off by
default: `ai.mjs` keeps their files and its table the same, so a computer without the switch never receives them. An agent
belongs to one computer and runs only there until it is moved; its permissions, its log and undo data stay where they are.

**Merging.** A change that knew the other one replaces it. Of two changes that did not know each other, different fields both
stay; of the same field the later one is used and the other goes to the list in the settings, from where it can be put back.
Page texts merge block by block against the last version both had (`merge.mjs`), down to single list items. Where both changed
the same block, the later text stays and the other page is kept beside it as "(conflict copy)". An editor that is still open on
an older version is merged the same way when it saves. `repair.mjs` settles what cannot be true together: circles, missing
parents, double IDs, one-sided relations, two title columns.

**Deleting.** A deletion holds only if it had seen every change of the page; otherwise the page comes back. Deleted for good
leaves a small mark that is never removed. Earlier page versions stay on each computer; a page that a sync replaces is kept in them.

**Transfer.** Each computer numbers its changes. The other asks from the last number on and says what it knows, and gets only
fields it lacks; pages travel as text changes against the version both have. Parts wait in an inbox and are applied together
in one transaction, so a break at any point leaves whole notes, and repeating a part changes nothing. Files follow by address
in parts of 1 MB and go on where they stopped. Measured in `tests/sync-join.test.mjs`: 0.6 KB for a letter in a page of
300 KB, 0.45 KB for a table value, 0.2 KB for nothing new (before encryption).

**Connection.** `manager.mjs` keeps one session per pair of computers, which serves both directions; it is enough if one can be
reached. The account service gives a one-minute ticket and confirms the computer at every request, but never receives notes. Every
message is encrypted for the key of the receiving computer (RSA-OAEP-256 with AES-256-GCM, compressed before). The way is
a Cloudflare Quick Tunnel; the program comes with LocalFlow. Optionally computers that have met once connect directly in the
home network with a shared secret and the same encryption. Without the service that works for one day after its last confirmation.
A first meeting always needs the account and the tunnel.

**One time only.** Received changes never start automations, buttons or webhooks. Repeating templates, schedules and sprints run
on one of the connected computers. Computers that cannot reach each other at that moment may each run them once.

**Special cases.** First join: same ids (the same import) become one page; only text changed on both sides is kept twice. A
copied or restored profile is noticed at the next meeting and gets a new identity. Restoring a backup pauses the sync until the
owner resumes it; so does deleting all notes of a workspace. A computer with "Keep all notes on this computer" off sends its own notes and reads the others remotely.

**Stays on each computer:** window zoom, backup folder and notices settings, page versions, search index, visit counts, notices
about imports and backups, page activity (a received change is one line with the name of the other computer), meeting recordings,
window tabs, AI settings, and access tokens and pairings of the web clipper, the local API and connections.

**New stored data.** A new table needs a shape in `shapes.mjs`, a trigger, a capture and a write step in `replica.mjs`, and a step in
`tests/sync-stores.test.mjs`. Unknown fields of existing records are carried along by themselves. Raise `PROTOCOL` when older
versions could not cope; they then ask for an update instead of syncing.

**Tests** (`npm run test:sync`): merge rules; three stores with random work, broken connections and restarts (a failing seed can
be repeated with `LOCALFLOW_TEST_SEED`); joining, old files, restored profiles, budgets; three hosts over HTTP; several workspaces and the AI
entries between two hosts. `tests/ui-sync.test.mjs`
uses the settings page. Not covered there: a real sign-in, a real tunnel, and two different computers.
