# Sync and account: comparison with Notion

Written 25 December 2026 on branch t3/notion-parity-sync. IDs are those of docs/notion-features-raw.md. All tests ran on macOS
with a made-up owner, the account broker of this repository and a stand-in for the tunnel. A real sign-in, a real tunnel between
two computers, and everything on Windows are not verified. All workspaces sync, not only the first one, and AI skills, agents and
chats with a switch of their own (`tests/sync-workspaces.test.mjs`).

| id | status | where and proof, or what is missing |
| --- | --- | --- |
| nav.recents-sync | done | Recent pages, favorites, sidebar sections, home and calendar settings are the same on all computers (`ws:*` in host/sync/shapes.mjs); `tests/sync-stores.test.mjs` |
| desk.offline | done | Every page is stored locally, changes merge later: blocks, table values and lists; both versions stay where both changed the same text (host/sync/merge.mjs); `tests/sync-merge.test.mjs`, `tests/sync-stores.test.mjs`, `tests/sync-hosts.test.mjs`. There is no list of downloaded pages because all are |
| desk.offline-auto | done | With "Keep all notes on this computer" everything is kept, not only recent and favorite pages; `tests/sync-hosts.test.mjs` |
| page.available-offline | done | Same as desk.offline. A computer that keeps no notes from others can read them while the other one is on: RemoteNotes.tsx, `tests/ui-sync.test.mjs` |
| acc.login | partial | Google sign-in through the account service. Other ways are switched on by the owner in the identity provider (Apple and Microsoft need developer accounts, SAML a paid plan) |
| acc.2fa | missing | Belongs to the identity provider; the owner switches it on in its project |
| acc.logout-all | done | Account & connections: "Sign out all others" revokes every other device, "Sign out" this one. A revoked computer is refused at the next request, also in the home network; `tests/sync-hosts.test.mjs` |
| acc.emails | missing | Belongs to the identity provider |
| acc.delete | missing | Needs an operation in the account service and a new deployment. The service stores the profile, the device list and addresses, no notes |
| ws.multi-account | missing | One profile belongs to one owner by design. Several accounts need separate profiles and a switch between them |
| ws.auto-account-switch | not applicable | Follows from ws.multi-account; there are no links to notes of other accounts |
| mob.apps | missing | The phone app is not in this repository. The protocol (host/remote/client.mjs, snapshot, changes, read, apply) is unchanged for it; to join the sync it needs a store with host/sync/replica.mjs or the same rules |
| notif.push | missing | Needs the phone app and a push service |
