# LocalFlow Link, version 1

How a phone uses the computer's Whisper model, notes and gardens. The computer is the
host. Clients: the Expo app (`mobile/`) and the Android voice keyboard
(`mobile/modules/localflow-keyboard`). Host code: `host/link/`.

Traffic is encrypted between the phone and the computer, so the same requests can travel
over plain HTTP on the home network or through a Cloudflare tunnel.

## Keys

- Curve P-256. Public keys are raw uncompressed points (65 bytes, first byte `04`).
- `ecdh(a, B)` is the 32-byte X coordinate of the shared point.
- `hkdf(ikm, salt, info)` is HKDF-SHA256 with a 32-byte output. `info` is UTF-8.
- Binary values inside JSON are base64url without padding.
- The host has one long-lived key pair, kept in the operating system's protected storage.
  Each phone creates its own pair during pairing and keeps it in Keychain / Keystore.

## Frame

Every encrypted body, in both directions:

```
plaintext = u32be(byteLength(header)) || header (UTF-8 JSON) || payload (raw bytes, may be empty)
frame     = nonce (12 random bytes) || AES-256-GCM(key, nonce, plaintext, aad) || tag (16 bytes)
```

`aad` is the UTF-8 string given for each request. Content type `application/octet-stream`.

## Pairing

The computer shows a QR code for ten minutes. Its text is
`localflow://pair#` + base64url(JSON):

```json
{ "v": 1, "n": "computer name", "h": "host id", "k": "host public key", "s": "one-time secret (32 bytes)", "e": ["http://192.168.1.6:47811", "http://name.local:47811"] }
```

`POST /link/pair`

- Request: `clientPublicKey (65 bytes) || frame`, `aad = "pair"`,
  key `hkdf(ecdh, secret, "localflow/pair/1")`, header `{ name, platform }`.
- Response frame: same key, `aad = "paired"`, header
  `{ deviceId, hostId, name, endpoints }`.

A frame that decrypts proves the phone saw the code. The secret works once. Five failed
attempts cancel it. `403` when there is no active code.

## Reachability

`GET /link/hello` answers in clear text: `{ "name": "LocalFlow", "link": 1, "hostId": "…" }`.
A client tries its stored endpoints at the same time and uses the first one that answers
with the expected host id.

## Session

`POST /link/session`, header `x-lf-device: <deviceId>`

- Device key: `hkdf(ecdh, 32 zero bytes, "localflow/device/1")`.
- Request: `clientNonce (32 bytes) || frame`, `aad = "session:" + deviceId + ":" + base64url(clientNonce)`, header `{}`.
- Response frame: device key, `aad = "session-ok:" + base64url(clientNonce)`, header
  `{ session, nonce, expiresIn, endpoints, computer: { name, platform, version } }`.
- Session key: `hkdf(ecdh, clientNonce || nonce, "localflow/session/1")`.

A client nonce is accepted once. Sessions last 30 minutes. A phone keeps the returned
`endpoints` (home addresses first, then the tunnel) for its next start.
`401` with JSON `{ "error", "code": "unpaired" }` when the device was removed.

## Calls

`POST /link/call`, header `x-lf-session: <session>`

- Request frame: session key, `aad = "call:" + session`, header `{ id, op, args }`, optional payload.
- Response frame: session key, `aad = "reply:" + id`, header `{ ok: true, value }` or
  `{ ok: false, error, code }`, optional payload.
- `id` is unique in a session (8–100 characters of `[A-Za-z0-9_-]`). A repeated id is refused.
- `401` in clear text with `code: "session"` means: open a new session and send again.
- Requests are at most 26 MB.

| op | args | value |
| --- | --- | --- |
| `status` | | `{ computer, version, platform, speech: { model, language, ready }, ai, endpoints }` |
| `transcribe` | `{ requestId, mime, language?, cleanup? }` + audio, or the same with `uploadId` and no audio | `{ done: true, result: { text, rawText, language, duration, segments } }` or `{ done: false }` |
| `meeting.upload` | `{ requestId, startedAt, format, total, offset, pageId?, title?, retry? }` + up to 4 MB | `{ state: "sending", received }` or `{ state: "transcribing" / "ready" / "failed", noteId?, title?, error? }` |
| `transcribe.wait` | `{ requestId }` | the same; answers when finished or after 20 s |
| `transcribe.cancel` | `{ requestId }` | `{ cancelled }` |
| `upload` | `{ uploadId, offset }` + at most 4 MB | `{ received }` (next offset; send again from there) |
| `events` | `{ after }` | `{ cursor, changes: [{ kind: 'notes' \| 'garden', ids }] }`; waits up to 20 s for news |
| `notes.snapshot` / `notes.changes` / `notes.read` / `notes.apply` | as in `host/remote/notes-sync-store.mjs` | the same results; a conflict is `{ conflict: true, … }` |
| `notes.readMany` | `{ ids }` (at most 200) | `{ notes, missing, remaining }`; stops near 4 MB |
| `notes.trash` | | `{ items: [{ id, label, kind, deletedAt }] }`, newest first |
| `notes.search` | `{ query, limit? }` | `{ results: [{ id, label, quote, updatedAt, path }] }` |
| `notes.activity` | | `{ items, reminders }` — the newest 1,000 inbox entries across all filters and up to 500 upcoming page and row reminders |
| `notes.inbox` | `{ id, action, until? }` for one item. Actions are read, unread, archive, restore and later (until in Unix milliseconds) | `{ unread }` |
| `notes.comments` | `{ pageId }` | open comments as `[{ id, by, text }]` |
| `notes.comment` | `{ pageId, id, text }` with a stable random thread ID | `{ id }` — creates a page thread once, preserving any subsequent replies on retry |
| `notes.chats` | | `{ enabled, chats: [{ id, title, running }] }` from Notes AI |
| `notes.chat` | `{ id }` | `{ id, title, running, messages: [{ id, role, text, status?, error? }] }` |
| `notes.ask` | `{ text, chatId? }` | `{ chatId }` — omit the ID to start a conversation, then read it while running |
| `notes.asset` | `{ noteId, url, offset?, etag? }` | `{ name, mime, size, etag, offset, nextOffset }` + bytes |
| `notes.upload` | `{ name, mime }` + bytes | `{ name, url, mime, size }` |
| `database.page` / `database.row` / `database.patch` / `database.addRow` / `database.options` | as `notesDatabase*` in `src/types.ts`; `database.options` takes `{ id }` | the same results |
| `database.convert` (optional) | `{ id, revision, property, type, preview? }` | `{ revision, converted, lost }`, same conversion as the desktop |
| `database.templateRow` (optional) | `{ id, revision, templateId }` | the added row in a database with the new revision |
| `garden` | `{ action, value }` as in `docs/garden.md` | the same results |

`meeting.upload` uses a stable `meeting-` identifier scoped to the paired device. Send
`startedAt` in Unix milliseconds, `format` as aac, caf, m4a, mp4, 3gp or wav, and
`total` in bytes (up to 1 GB). Ask with offset zero and no payload to resume or poll.
Only the requested next offset appends. Increment `retry` once per manual retry of a failed
meeting. Completed uploads enter the regular Meetings store once, even after a restart.
Older computers answer `unknown` and the phone keeps the recording.

`transcribe` answers within 20 s even when the model is still working; the client continues
with `transcribe.wait`. Sending the same `requestId` again joins the running job and never
transcribes twice. Results stay available for ten minutes. After an error the same
`requestId` may be sent again with its audio.

`events` answers at once with both kinds and empty `ids` when `after` is missing or unknown:
synchronize everything, then wait from the new `cursor`. `path` in search results is the parent
titles joined with ` / `. `requestId` and `uploadId` have the same form as `id`.

`cleanup` is `none` (default), `light`, `medium` or `high`. When the cleanup itself fails, `text`
is the raw text. `language` overrides the
computer's setting for that recording. Phone audio is never pasted into an application on
the computer.

## Notes compatibility

The activity, inbox, comment and chat calls are optional. Older computers return `unknown`.
The phone keeps pending actions and comments separately for each host and retries them
after page sync. A question requires a live connection and is never queued. Chat history
belongs to the computer's Notes AI. Phone questions use Ask with read-only access to
the first workspace, web search off and no connector, browser or file arguments.
Local notifications are scheduled by the phone from the latest reminder snapshot.
No notification token is exchanged.

The phone connects to the first workspace, even when another workspace is open on the computer.
The full snapshot participates in revision checks. The phone hides archived branches and database
template pages from navigation, recents and search. The database archive is separate from Trash.

For a rich edit, `notes.apply` with `operation: "save"` carries a sibling `schema` object.
Its `nodes` and `marks` maps list the attribute names understood by the editor for each type.
The phone records this with the queued edit. The worker checks it against the stored document
inside the same transaction as the revision check. Unknown types or attributes cause a refusal
and the phone retains its draft. Older senders can still edit plain paragraphs, rename without
changing the body and append intact blocks. A missing schema cannot authorize replacing rich content.

Database screens read computed `rows` and relation titles from `related`. They send only writable
properties. A cell edit checks the values seen when editing began against `database.row` and uses
that row's database revision for the patch. Conflicting values are kept on the phone, with the
computer's value left intact. For linked views, the container owns the tabs and the source owns the rows.

The phone uses the existing `database.patch` fields `views`, `properties`, `renameOption`, `reorder`
and `rows`. A linked view uses the container revision for tabs and the source revision for
properties and rows. Option renames use the dedicated field because values store names.
The phone queues changes per computer in the existing key-value store. Each step carries the
revision seen by the editor or a reference to its predecessor. Only that step's receipt advances
the next revision. On conflict the phone keeps the pending changes for review and shows
the computer's current version after refresh.

Type changes use `database.convert` with `preview: true` first and the same revision after
confirmation. A queued template or blank row (`templateId: "none"`) uses `database.templateRow`.
The revision check and creation are one transaction so a repeated request after a lost reply
cannot create a second row. Check the database before retrying a conflicting request.
Older computers reply `unknown` to these operations. Update the computer to convert or retry a
queued template. Ordinary online creation still uses `database.addRow`.

## Errors

In clear text, JSON `{ error, code }`:

| status | code | meaning |
| --- | --- | --- |
| 400 | `frame` | not a valid frame for this key |
| 401 | `session` | open a new session and send again |
| 401 | `unpaired` | this phone was removed |
| 403 | `code` | there is no active pairing code |
| 403 | `origin` | sent by a web page |
| 404 | `unknown` | no such address |
| 413 | `large` | the body is too large |
| 429 | `busy` | too many requests; wait for `retry-after` seconds |

In a reply frame: `invalid` (arguments), `unknown` (operation), `duplicate` (repeated `id`),
`gone` (no such recording or upload any more: send it again), `cancelled`, `changed` (the
attachment changed: download it again from the start) and `failed`. `error` is a sentence for
the user.

`tests/fixtures/link-vectors.json` holds fixed keys, nonces and frames to check a client against.

## Limits and safety

- Off until **Phone** is turned on in LocalFlow on the computer. Removing a phone ends its
  sessions at once.
- Only the operations above exist. There is no file path, shell or settings access.
- Per device: 8 sessions (the oldest is dropped), 6 calls at a time. Per address: 30 pairing
  or session requests a minute. Dictation uploads are kept in the profile's temporary folder and
  deleted after transcription. Unfinished room uploads survive restarts in `link/meetings`.
  Removing a phone clears its unfinished uploads. A new upload clears parts older than a week.
- Requests with an `Origin` header are refused.
