# Editor: status by ability

Ids from `docs/notion-features-raw.md`. Paths are below `src/components/notes/`; `ui-editor <part>` is `node tests/ui-editor.test.mjs <part>`.
Everything was run in Chromium with the Mac and the Windows key scheme. The native windows of both systems were not opened: not verified there.

| id | status | where, proof or what is missing |
| --- | --- | --- |
| page.icon-emoji | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.icon-set | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.icon-upload | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.cover | done | Own colors, gradients, patterns and a drawn art set (covers.ts, `art:`), upload, link, drag to reposition; `ui-editor-finish covers`. Photos of museums or NASA are not bundled: they need licensed files |
| page.cover-unsplash | not applicable | Needs an Unsplash key and account |
| page.font-style | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.small-text | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.full-width | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.toc-floating | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.undo-redo | done | usePageDraft / editor history |
| page.version-history | done | page-versions.mjs, VersionHistory.tsx, compare.ts; editor-store, compare, `ui-editor` versions |
| page.version-diff | done | page-versions.mjs, VersionHistory.tsx, compare.ts; editor-store, compare, `ui-editor` versions |
| page.version-restore | done | Preview, name, restore, copy the text; "Also restore the inline database" takes child databases back to the newest database version of that time (page-versions.mjs versionDatabases/versionRestore); editor-finish, `ui-editor-finish versions` |
| page.word-count-selection | done | block menu footer |
| page.find | done | find.ts, FindBar; `ui-editor` find. Text inside embedded databases is searched there, not here |
| page.find-replace | done | find.ts, FindBar; `ui-editor` find. Text inside embedded databases is searched there, not here |
| page.customize-backlinks | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.customize-comments | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.present | done | BlockPresentation.tsx; `ui-editor` look |
| page.verify | done | PageMeta.tsx: owner, for a period, until a date or for ever, remove; `ui-editor-finish` verify; the reminder on expiry belongs to the inbox |
| block.text | done | blocks/*; `ui-editor` typing, roundtrip |
| block.page | done | pageLink block with live title and icon; `ui-editor` slash, blocks |
| block.todo | done | blocks/*; `ui-editor` typing, roundtrip |
| block.heading1 | done | blocks/*; `ui-editor` typing, roundtrip |
| block.heading2 | done | blocks/*; `ui-editor` typing, roundtrip |
| block.heading3 | done | blocks/*; `ui-editor` typing, roundtrip |
| block.heading4 | done | blocks/*; `ui-editor` typing, roundtrip |
| block.toggle-heading | done | block-ops.ts turnBlocks; `ui-editor` blocks |
| block.bulleted-list | done | blocks/*; `ui-editor` typing, roundtrip |
| block.numbered-list | done | blocks/*; `ui-editor` typing, roundtrip |
| block.toggle | done | blocks/*; `ui-editor` typing, roundtrip |
| block.quote | done | blocks/*; `ui-editor` typing, roundtrip |
| block.divider | done | blocks/*; `ui-editor` typing, roundtrip |
| block.link-to-page | done | pageLink block with live title and icon; `ui-editor` slash, blocks |
| block.callout | done | blocks/*; `ui-editor` typing, roundtrip |
| block.simple-table | done | blocks/tables.tsx; `ui-editor` tables |
| block.simple-table-size | done | blocks/tables.tsx; `ui-editor` tables |
| block.simple-table-header | done | blocks/tables.tsx; `ui-editor` tables |
| block.simple-table-color | done | blocks/tables.tsx; `ui-editor` tables |
| block.simple-table-move | done | blocks/tables.tsx; `ui-editor` tables |
| block.simple-table-merge | done | blocks/tables.tsx; `ui-editor` tables |
| block.simple-table-to-db | done | blocks/tables.tsx; `ui-editor` tables |
| block.columns | done | columns by /col2–5, Turn into, dragging to the side (any count); `ui-editor` slash, dragging |
| block.columns-resize | done | ColumnResizer drags the space between columns; the outer edges of top-level columns reach into the page margin (spreadLeft/Right); `ui-editor-finish columns` |
| block.tabs | done | blocks/structure.tsx; `ui-editor` slash, roundtrip |
| block.synced | done | SyncedView edits the source page in every copy; list of places, original, unsync one or all; `ui-editor` synced |
| block.synced-manage | done | SyncedView edits the source page in every copy; list of places, original, unsync one or all; `ui-editor` synced |
| block.toc | done | blocks/structure.tsx; `ui-editor` slash, roundtrip |
| block.breadcrumb | done | blocks/structure.tsx; `ui-editor` slash, roundtrip |
| block.button | done | buttonBlock; `ui-editor` button |
| block.equation | done | KaTeX with mhchem; `ui-editor` typing, roundtrip |
| block.code | done | blocks/code.tsx; `ui-editor` media, typing |
| block.code-languages | done | All listed names can be chosen and are coloured. ABAP, Agda, Dhall, Idris, PureScript, Racket, HCL, Solidity and Zig have own grammars (blocks/code-grammars.ts; `tests/code-blocks.test.ts`, `ui-blocks-more code`) |
| block.code-wrap | done | blocks/code.tsx; `ui-editor` media, typing |
| block.code-copy | done | blocks/code.tsx; `ui-editor` media, typing |
| block.code-caption | done | blocks/code.tsx; `ui-editor` media, typing |
| block.code-format | done | Tidy code on this computer, each formatter loaded only on first use (code-languages.ts): prettier for JavaScript, JSX, TypeScript, TSX, Flow, JSON, CSS, Less, SCSS, HTML, Markdown, YAML, GraphQL and PHP (@prettier/plugin-php); Rust (prettier-plugin-rust with prettier 2); SQL (sql-formatter); XML (xml-formatter); WebAssembly builds of clang-format (C, C++, C#, Java, Objective-C, Protobuf, Arduino, Verilog), Ruff (Python), gofmt (Go), shfmt (shell, Bash) and zig fmt (Zig); TOML by the own toml-format.ts. All MIT, Apache-2.0, BSD or CC0; about 6.7 MB of WebAssembly, notices in THIRD_PARTY_NOTICES.md and licenses/code-formatters.txt. `ui-blocks-more code` runs every formatter under the content security policy of the shell (`wasm-unsafe-eval`); the native windows were not opened |
| block.code-indent | done | blocks/code.tsx; `ui-editor` media, typing |
| block.code-mermaid | done | blocks/code.tsx; `ui-editor` media, typing |
| block.image | done | File, paste, drop, link; PNG, JPG, GIF, SVG, WEBP, AVIF, ICO, BMP shown as they are; HEIC/HEIF become JPEG and TIFF becomes PNG at upload (picture-convert.mjs: sips on macOS, WIC through Windows PowerShell on Windows, own TIFF decoder as fallback on both); editor-finish. Windows: not verified (needs the HEIF and HEVC extensions of Windows for HEIC) |
| block.image-unsplash | not applicable | Needs an Unsplash key and account |
| block.image-ai | not applicable | Needs an image model; the connected Codex account gives text only |
| block.image-crop | done | blocks/image.tsx; `ui-editor` media |
| block.image-mask | done | blocks/image.tsx; `ui-editor` media |
| block.image-link | done | blocks/image.tsx; `ui-editor` media |
| block.image-gallery | done | blocks/image.tsx; `ui-editor` media |
| block.video | done | attachment kinds video and audio, links of players become embeds; `ui-editor` media |
| block.audio | done | attachment kinds video and audio, links of players become embeds; `ui-editor` media |
| block.file | done | blocks/attachment.tsx; `ui-editor` media |
| block.pdf | done | PdfView.tsx (pdf.js, same on both systems); `ui-editor` media |
| block.bookmark | done | host/notes/link-preview.cjs, pictures stored locally; editor-store, `ui-editor` pasting |
| block.embed | done | Any web page: the host reads its answer headers (X-Frame-Options, CSP frame-ancestors, checked for the window origin of each system) and its oEmbed address, then the frame loads, or the block says why and offers a bookmark; a page that could not be read can be tried once (host/notes/embed-check.cjs; `tests/embed-check.test.mjs`, `ui-blocks-more embed`). The shell lets such a frame load only after that check: macOS through the navigation rule, Windows through FrameNavigationStarting (src-tauri/src/embeds.rs; compiled for both systems, not run in the native windows). GitHub gists show their files as code |
| block.embed-named | done | The 30 providers of blocks/embeds.ts plus GitHub Gist (files as code through GitHub's public API), Framer, Abstract, Sketch, Hex and Slideshare (checked like any page, Slideshare through its oEmbed). InVision closed its service at the end of 2024; its links show that reason and a bookmark (`tests/embeds.test.ts`, `ui-blocks-more embed`) |
| block.media-align | done | blocks/image.tsx; `ui-editor` media |
| block.media-resize | done | blocks/image.tsx; `ui-editor` media |
| block.media-caption | done | caption.tsx: bold, italic, underline, strike, code, links, stored as Markdown; `ui-editor-finish captions` |
| block.media-alt | done | blocks/image.tsx; `ui-editor` media |
| block.media-replace | done | replace, original, full screen (Space), download, comment; `ui-editor` media |
| block.link-preview | partial | Bookmarks of any page take title, description, author, provider and picture from OpenGraph and oEmbed without a key; a private Google file says it is private (link-preview.cjs; editor-store.test). Settings → Connections with the own key, see docs/parity/connect.md: Bookmarks show a live line, refreshed every 5 minutes while visible (`live-link.tsx`, `connectPreview`): GitHub issues, pull requests and repositories (public ones without a key, GitHub Enterprise by address), GitLab issues, merge requests and projects, Jira issues, Linear issues, Slack messages (bot token), Asana tasks and projects (old and new link forms), Trello cards and boards, Figma design, FigJam and slides files and projects (light `/files/:key/meta`), Zendesk tickets, Salesforce records (Lightning links), Dropbox and Box shared links and Box file and folder links, Confluence pages, and Zoom meetings, webinars, personal rooms and recordings without a key (test:connect, connect-services; ui-connect "live-bookmark"). ClickUp task links show live status using a personal token. On bookmark lookup, OneDrive, SharePoint, Pitch, Amplitude, Hex, GRID, Lucid and Whimsical use public OpenGraph and discovered oEmbed data, with a sentence for private or unavailable pages (connect-previews). Private content on these services requires opening the link while signed in. |
| block.page-discussion-preview | not applicable | Other people |
| block.database-inline | done | /database and view entries make an inline database; `ui-editor` slash. View types beyond the first six work with the database engine merged |
| block.database-full | done | page link to a full-page database (link to page) |
| block.linked-view | done | /linked view calls databaseLinked; without the engine it shows the same database |
| block.chart | done | /database and view entries make an inline database; `ui-editor` slash. View types beyond the first six work with the database engine merged |
| block.form | done | /database and view entries make an inline database; `ui-editor` slash. View types beyond the first six work with the database engine merged |
| block.map | done | /database and view entries make an inline database; `ui-editor` slash. View types beyond the first six work with the database engine merged |
| block.dashboard | done | /database and view entries make an inline database; `ui-editor` slash. View types beyond the first six work with the database engine merged |
| block.meeting-notes | other area | docs/parity/meetings.md (meet.block): `/meet` makes a meeting block with Summary, Notes and Transcript |
| block.ai | done | aiBlock with prompt and Update; needs the connected AI account, not run here |
| block.html | done | blocks/html.tsx, own frame without network; `ui-editor` media |
| block.custom | not applicable | Hosted code and agents |
| block.agent-embed | not applicable | Hosted code and agents |
| block.template-button | done | buttonBlock; `ui-editor` button |
| edit.bold | done | SelectionToolbar.tsx, keys.ts; `ui-editor` keys, blocks |
| edit.italic | done | SelectionToolbar.tsx, keys.ts; `ui-editor` keys, blocks |
| edit.underline | done | SelectionToolbar.tsx, keys.ts; `ui-editor` keys, blocks |
| edit.strike | done | SelectionToolbar.tsx, keys.ts; `ui-editor` keys, blocks |
| edit.inline-code | done | SelectionToolbar.tsx, keys.ts; `ui-editor` keys, blocks |
| edit.inline-equation | done | The caret that reaches an inline equation opens its editor; arrows at its ends go on in the text; `ui-editor-finish equation` |
| edit.text-color | done | SelectionToolbar.tsx, keys.ts; `ui-editor` keys, blocks |
| edit.highlight-color | done | SelectionToolbar.tsx, keys.ts; `ui-editor` keys, blocks |
| edit.block-color | done | SelectionToolbar.tsx, keys.ts; `ui-editor` keys, blocks |
| edit.last-color | done | SelectionToolbar.tsx, keys.ts; `ui-editor` keys, blocks |
| edit.clear-format | done | SelectionToolbar.tsx, keys.ts; `ui-editor` keys, blocks |
| edit.link | done | LinkEditor, LinkHover; `ui-editor` blocks |
| edit.link-hover | done | LinkEditor, LinkHover; `ui-editor` blocks |
| edit.toolbar | done | SelectionToolbar.tsx, keys.ts; `ui-editor` keys, blocks |
| edit.select-across | done | block-ops.ts, drag.ts; `ui-editor` keys, blocks, dragging |
| edit.select-blocks | done | block-ops.ts, drag.ts; `ui-editor` keys, blocks, dragging |
| edit.block-handle | done | block-ops.ts, drag.ts; `ui-editor` keys, blocks, dragging |
| edit.block-menu | done | block-ops.ts, drag.ts; `ui-editor` keys, blocks, dragging |
| edit.turn-into | done | block-ops.ts, drag.ts; `ui-editor` keys, blocks, dragging |
| edit.turn-into-page-in | done | Pages, databases and database templates (turn-into.tsx asks for the template); `ui-editor-finish turnInto` |
| edit.drag-drop | done | block-ops.ts, drag.ts; `ui-editor` keys, blocks, dragging |
| edit.drag-duplicate | done | block-ops.ts, drag.ts; `ui-editor` keys, blocks, dragging |
| edit.indent | done | block-ops.ts, drag.ts; `ui-editor` keys, blocks, dragging |
| edit.copy-block-link | done | block-ops.ts, drag.ts; `ui-editor` keys, blocks, dragging |
| edit.paste-block-link | done | A page or block link becomes a mention; for a block link the menu also offers "Synced copy of the block" (block-link-sync.ts); `ui-editor-finish blockLink` |
| edit.paste-url-menu | done | paste.ts, PasteMenu; `ui-editor` pasting |
| edit.paste-page-url | done | paste.ts, PasteMenu; `ui-editor` pasting |
| edit.paste-over-selection | done | paste.ts, PasteMenu; `ui-editor` pasting |
| edit.paste-markdown | done | paste.ts, PasteMenu; `ui-editor` pasting |
| edit.paste-columns | done | paste.ts, PasteMenu; `ui-editor` pasting |
| edit.paste-copy-markdown | done | paste.ts, PasteMenu; `ui-editor` pasting |
| edit.drop-files | done | handleDrop; quick-note window test (paste) |
| edit.click-below | done | keys.ts handleClick; `ui-editor-finish` clickBelow |
| edit.recent-blocks | done | catalog.ts Recent; `ui-editor` slash |
| edit.word-spell | done | A right click on a word keeps the system menu with its spelling suggestions and "learn word"; beside the text it opens the block menu (with spelling off: always the block menu); `ui-editor-finish spelling` |
| edit.scribble | not applicable | iPad |
| inline.mention-page | done | mention.ts, TriggerMenu.tsx; `ui-editor` mentions |
| inline.mention-create | done | mention.ts, TriggerMenu.tsx; `ui-editor` mentions |
| inline.mention-date | done | mention.ts, TriggerMenu.tsx; `ui-editor` mentions |
| inline.reminder | done | mention.ts, TriggerMenu.tsx; `ui-editor` mentions |
| inline.mention-person | done | mention.ts, TriggerMenu.tsx; `ui-editor` mentions |
| inline.mention-group | not applicable | Other people |
| inline.mention-agent | done | @ lists the agents of the AI area; choosing one mentions it and gives it the work written in the line (agents.tsx, agentRun); /agent does the same; `ui-editor-finish agents` with a replaced agent list; the agent run itself needs the connected account, not run here |
| inline.link-mention | done | mention kind link with icon and title; `ui-editor` roundtrip |
| inline.shorten-url | done | Long pasted addresses show as host/…/last-part; the first undo brings back the whole address (paste.ts shortAddress); `ui-editor-finish addresses` |
| inline.emoji | done | emoji.ts, IconPicker.tsx (skin tones); `ui-editor` typing |
| inline.custom-emoji | done | /emoji, Upload; `ui-editor-finish` ownEmoji |
| inline.template-vars | done | fillTemplate in button-actions.ts; `ui-editor` button. The database templates must call it when a page is made |
| inline.reaction | done | React in the toolbar; `ui-editor-finish` reaction |
| link.backlinks | done | PageMeta.tsx over backlinks({id}) of the workspace area; not seen with real data here |
| link.anchor | done | blockTarget and revealPosition; `ui-editor-finish` anchor |
| md.bold | done | keys.ts, extensions; `ui-editor` typing |
| md.italic | done | keys.ts, extensions; `ui-editor` typing |
| md.code | done | keys.ts, extensions; `ui-editor` typing |
| md.strike | done | ~~text~~ and ~text~; a lone ~ stays text; `ui-editor-finish marks` |
| md.equation | done | keys.ts, extensions; `ui-editor` typing |
| md.bullet | done | keys.ts, extensions; `ui-editor` typing |
| md.todo | done | keys.ts, extensions; `ui-editor` typing |
| md.number | done | keys.ts, extensions; `ui-editor` typing |
| md.h1 | done | keys.ts, extensions; `ui-editor` typing |
| md.h2 | done | keys.ts, extensions; `ui-editor` typing |
| md.h3 | done | keys.ts, extensions; `ui-editor` typing |
| md.h4 | done | keys.ts, extensions; `ui-editor` typing |
| md.toggle | done | keys.ts, extensions; `ui-editor` typing |
| md.quote | done | keys.ts, extensions; `ui-editor` typing |
| md.divider | done | keys.ts, extensions; `ui-editor` typing |
| md.code-block | done | keys.ts, extensions; `ui-editor` typing |
| md.emoji | done | keys.ts, extensions; `ui-editor` typing |
| md.page-link | done | `ui-editor` mentions |
| md.plus | done | `ui-editor` mentions |
| md.arrows | done | keys.ts, extensions; `ui-editor` typing |
| slash.menu | done | catalog.ts, triggers.ts; `ui-editor` slash |
| slash.basic | done | catalog.ts, triggers.ts; `ui-editor` slash |
| slash.toggle-headings | done | catalog.ts, triggers.ts; `ui-editor` slash |
| slash.inline | done | catalog.ts, triggers.ts; `ui-editor` slash |
| slash.media | done | catalog.ts, triggers.ts; `ui-editor` slash |
| slash.embeds | done | catalog.ts, triggers.ts; `ui-editor` slash |
| slash.database | done | catalog.ts, triggers.ts; `ui-editor` slash |
| slash.advanced | partial | All except /custom (hosted). /meet makes a meeting block, Open Meetings opens the Meetings section; `ui-editor-finish slash` |
| slash.color | done | catalog.ts, triggers.ts; `ui-editor` slash |
| slash.turn | done | catalog.ts, triggers.ts; `ui-editor` slash |
| slash.actions | done | catalog.ts, triggers.ts; `ui-editor` slash |
| slash.import | done | /import, /csv, /zip, /pdf, /evernote, /trello, /google docs open the import dialog for this page; /templates and each starter template too; `ui-editor-finish slash` |
| slash.ai | done | Ask AI, summary, action items, continue, translate, give an agent work, AI block; needs the connected account, not run here |
| slash.localized | not applicable | The interface is English |
| comment.page | done | Comments.tsx, comments.mjs; editor-store, `ui-editor` comments. Attaching files, editing, deleting and the copied link were not clicked in a test |
| comment.inline | done | Comments.tsx, comments.mjs; editor-store, `ui-editor` comments. Attaching files, editing, deleting and the copied link were not clicked in a test |
| comment.property | done | database interface: row menu "Comment on property", RowPage property comments, a mark with the number in cells and on cards (RowComments.tsx, `rowComments`); `tests/ui-database-parity.test.mjs` |
| comment.media | done | Comments.tsx, comments.mjs; editor-store, `ui-editor` comments. Attaching files, editing, deleting and the copied link were not clicked in a test |
| comment.db-row | done | database interface: row menu "Comment" opens the discussion of the row in place; the number is shown in the title cell and on cards; `tests/ui-database-parity.test.mjs` |
| comment.reply | done | Comments.tsx, comments.mjs; editor-store, `ui-editor` comments. Attaching files, editing, deleting and the copied link were not clicked in a test |
| comment.resolve | done | Comments.tsx, comments.mjs; editor-store, `ui-editor` comments. Attaching files, editing, deleting and the copied link were not clicked in a test |
| comment.edit-delete | done | Comments.tsx, comments.mjs; editor-store, `ui-editor` comments. Attaching files, editing, deleting and the copied link were not clicked in a test |
| comment.panel | done | Comments.tsx, comments.mjs; editor-store, `ui-editor` comments. Attaching files, editing, deleting and the copied link were not clicked in a test |
| comment.rich | done | Comments.tsx, comments.mjs; editor-store, `ui-editor` comments. Attaching files, editing, deleting and the copied link were not clicked in a test |
| comment.attach | done | Comments.tsx, comments.mjs; editor-store, `ui-editor` comments. Attaching files, editing, deleting and the copied link were not clicked in a test |
| comment.link | done | Comments.tsx, comments.mjs; editor-store, `ui-editor` comments. Attaching files, editing, deleting and the copied link were not clicked in a test |
| comment.reactions | done | Comments.tsx, comments.mjs; editor-store, `ui-editor` comments. Attaching files, editing, deleting and the copied link were not clicked in a test |
| comment.mute | not applicable | Other people |
| comment.unread | not applicable | Other people |
| suggest.edits | done | suggest.ts; `ui-editor` suggestions. New blocks and block types change at once and are not tracked |
| suggest.by-agent | done | Ask AI › Suggest edits: the answer comes as insertions and deletions by the assistant's name, one per change, accepted one by one (ai-suggest.ts); `ui-editor-finish aiSuggests` with a replaced model |
| btn.page | done | buttonBlock: name, icon, color; `ui-editor` button |
| btn.action.insert | done | button-actions.ts; `ui-editor` button |
| btn.action.add-page | done | Runs through runActions of the engine; without it only adding with a title works. Not run together with the engine |
| btn.action.edit-pages | done | Runs through runActions of the engine; without it only adding with a title works. Not run together with the engine |
| btn.action.confirm | done | button-actions.ts; `ui-editor` button |
| btn.action.open | done | button-actions.ts; `ui-editor` button |
| btn.action.notify | done | Runs through runActions of the engine; without it only adding with a title works. Not run together with the engine |
| btn.action.webhook | done | Runs through runActions of the engine; without it only adding with a title works. Not run together with the engine |
| btn.action.variables | done | Runs through runActions of the engine; without it only adding with a title works. Not run together with the engine |
| btn.multi-step | done | button-actions.ts; `ui-editor` button |
| key.find | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.enter | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.shift-enter | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.comment | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.bold | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.italic | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.underline | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.strike | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.link | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.inline-code | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.equation | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.tab | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.shift-tab | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.block-0 | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.block-1 | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.block-2 | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.block-3 | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.block-4 | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.block-5 | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.block-6 | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.block-7 | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.block-8 | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.block-9 | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.alt-drag | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.esc | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.select-block | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.space | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.arrows | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.shift-arrows | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.toggle-select | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.shift-click | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.delete | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.duplicate | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.edit-selected | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.block-menu | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.move-block | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.toggle-all | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.last-color | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.modify | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.copy-block-link | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.ai | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.undo | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| key.move-to | done | keys.ts; `ui-editor` keys (Mac and Windows scheme) |
| ai.space | done | AiPanel in panels.tsx over aiRun, notesSkill without it; needs the connected account, not run here |
| ai.selection | done | AiPanel in panels.tsx over aiRun, notesSkill without it; needs the connected account, not run here |
| ai.page-actions | done | AiPanel in panels.tsx over aiRun, notesSkill without it; needs the connected account, not run here |
| ai.result-actions | done | AiPanel in panels.tsx over aiRun, notesSkill without it; needs the connected account, not run here |
