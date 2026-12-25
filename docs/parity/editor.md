# Editor: status by ability

Ids from `docs/notion-features-raw.md`. Paths are below `src/components/notes/`; `ui-editor <part>` is `node tests/ui-editor.test.mjs <part>`.
Everything was run in Chromium with the Mac and the Windows key scheme. The native windows of both systems were not opened: not verified there.

| id | status | where, proof or what is missing |
| --- | --- | --- |
| page.icon-emoji | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.icon-set | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.icon-upload | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.cover | partial | Own colors, gradients and patterns, upload, link, drag to reposition. No museum pictures: their use needs a server or licence check |
| page.cover-unsplash | not applicable | Needs an Unsplash key and account |
| page.font-style | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.small-text | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.full-width | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.toc-floating | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.undo-redo | done | usePageDraft / editor history |
| page.version-history | done | page-versions.mjs, VersionHistory.tsx, compare.ts; editor-store, compare, `ui-editor` versions |
| page.version-diff | done | page-versions.mjs, VersionHistory.tsx, compare.ts; editor-store, compare, `ui-editor` versions |
| page.version-restore | partial | Preview, name, restore, copy the text. Inline databases are not restored with the page |
| page.word-count-selection | done | block menu footer |
| page.find | done | find.ts, FindBar; `ui-editor` find. Text inside embedded databases is searched there, not here |
| page.find-replace | done | find.ts, FindBar; `ui-editor` find. Text inside embedded databases is searched there, not here |
| page.customize-backlinks | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.customize-comments | done | PageDesign.tsx, IconPicker.tsx, covers.ts; `ui-editor` look |
| page.present | done | BlockPresentation.tsx; `ui-editor` look |
| page.verify | done | PageMeta.tsx: owner, until a date or for ever; no test; the reminder on expiry belongs to the inbox |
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
| block.columns-resize | partial | ColumnResizer drags the space between columns; columns do not grow past the page margin, use Full width |
| block.tabs | done | blocks/structure.tsx; `ui-editor` slash, roundtrip |
| block.synced | done | SyncedView edits the source page in every copy; list of places, original, unsync one or all; `ui-editor` synced |
| block.synced-manage | done | SyncedView edits the source page in every copy; list of places, original, unsync one or all; `ui-editor` synced |
| block.toc | done | blocks/structure.tsx; `ui-editor` slash, roundtrip |
| block.breadcrumb | done | blocks/structure.tsx; `ui-editor` slash, roundtrip |
| block.button | done | buttonBlock; `ui-editor` button |
| block.equation | done | KaTeX with mhchem; `ui-editor` typing, roundtrip |
| block.code | done | blocks/code.tsx; `ui-editor` media, typing |
| block.code-languages | partial | All listed names can be chosen. ABAP, Agda, Dhall, Idris, PureScript, Racket, HCL, Solidity and Zig have no grammar in highlight.js and use the closest one |
| block.code-wrap | done | blocks/code.tsx; `ui-editor` media, typing |
| block.code-copy | done | blocks/code.tsx; `ui-editor` media, typing |
| block.code-caption | done | blocks/code.tsx; `ui-editor` media, typing |
| block.code-format | partial | Tidy code for JavaScript, JSX, TypeScript, TSX, Flow, JSON, CSS, Less, SCSS, HTML, Markdown, YAML and GraphQL (prettier). Other languages need their own formatter |
| block.code-indent | done | blocks/code.tsx; `ui-editor` media, typing |
| block.code-mermaid | done | blocks/code.tsx; `ui-editor` media, typing |
| block.image | partial | File, paste, drop, link; PNG, JPG, GIF, SVG, WEBP, AVIF, ICO, BMP on both systems. HEIC and TIFF show only where the web view can (macOS); Windows needs a converter |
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
| block.embed | partial | 30 providers in a sandboxed frame (blocks/embeds.ts, tests/embeds.test.ts). Other sites forbid frames or are not on the list and become a bookmark |
| block.embed-named | partial | 30 providers in a sandboxed frame (blocks/embeds.ts, tests/embeds.test.ts). Other sites forbid frames or are not on the list and become a bookmark |
| block.media-align | done | blocks/image.tsx; `ui-editor` media |
| block.media-resize | done | blocks/image.tsx; `ui-editor` media |
| block.media-caption | partial | Captions are plain text |
| block.media-alt | done | blocks/image.tsx; `ui-editor` media |
| block.media-replace | done | replace, original, full screen (Space), download, comment; `ui-editor` media |
| block.link-preview | missing | Needs a sign-in at each service (GitHub, Jira, Slack …); a bookmark works without |
| block.page-discussion-preview | not applicable | Other people |
| block.database-inline | done | /database and view entries make an inline database; `ui-editor` slash. View types beyond the first six work with the database engine merged |
| block.database-full | done | page link to a full-page database (link to page) |
| block.linked-view | done | /linked view calls databaseLinked; without the engine it shows the same database |
| block.chart | done | /database and view entries make an inline database; `ui-editor` slash. View types beyond the first six work with the database engine merged |
| block.form | done | /database and view entries make an inline database; `ui-editor` slash. View types beyond the first six work with the database engine merged |
| block.map | done | /database and view entries make an inline database; `ui-editor` slash. View types beyond the first six work with the database engine merged |
| block.dashboard | done | /database and view entries make an inline database; `ui-editor` slash. View types beyond the first six work with the database engine merged |
| block.meeting-notes | missing | Belongs to the meeting session; the meeting page view is unchanged |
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
| edit.inline-equation | partial | Editor opens on click, not when the caret passes; `ui-editor` typing |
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
| edit.turn-into-page-in | partial | Pages and databases work (`ui-editor` blocks); a database template is no destination yet |
| edit.drag-drop | done | block-ops.ts, drag.ts; `ui-editor` keys, blocks, dragging |
| edit.drag-duplicate | done | block-ops.ts, drag.ts; `ui-editor` keys, blocks, dragging |
| edit.indent | done | block-ops.ts, drag.ts; `ui-editor` keys, blocks, dragging |
| edit.copy-block-link | done | block-ops.ts, drag.ts; `ui-editor` keys, blocks, dragging |
| edit.paste-block-link | partial | A page or block link becomes a mention; synced copies are made with Copy and sync in the synced block |
| edit.paste-url-menu | done | paste.ts, PasteMenu; `ui-editor` pasting |
| edit.paste-page-url | done | paste.ts, PasteMenu; `ui-editor` pasting |
| edit.paste-over-selection | done | paste.ts, PasteMenu; `ui-editor` pasting |
| edit.paste-markdown | done | paste.ts, PasteMenu; `ui-editor` pasting |
| edit.paste-columns | done | paste.ts, PasteMenu; `ui-editor` pasting |
| edit.paste-copy-markdown | done | paste.ts, PasteMenu; `ui-editor` pasting |
| edit.drop-files | done | handleDrop; quick-note window test (paste) |
| edit.click-below | done | keys.ts handleClick; no test |
| edit.recent-blocks | done | catalog.ts Recent; `ui-editor` slash |
| edit.word-spell | partial | Select the word, then right click: the system menu with suggestions. A right click on a line opens the block menu |
| edit.scribble | not applicable | iPad |
| inline.mention-page | done | mention.ts, TriggerMenu.tsx; `ui-editor` mentions |
| inline.mention-create | done | mention.ts, TriggerMenu.tsx; `ui-editor` mentions |
| inline.mention-date | done | mention.ts, TriggerMenu.tsx; `ui-editor` mentions |
| inline.reminder | done | mention.ts, TriggerMenu.tsx; `ui-editor` mentions |
| inline.mention-person | done | mention.ts, TriggerMenu.tsx; `ui-editor` mentions |
| inline.mention-group | not applicable | Other people |
| inline.mention-agent | missing | Belongs to the AI area |
| inline.link-mention | done | mention kind link with icon and title; `ui-editor` roundtrip |
| inline.shorten-url | missing | Pasted addresses stay complete; Mention and Bookmark show the title instead |
| inline.emoji | done | emoji.ts, IconPicker.tsx (skin tones); `ui-editor` typing |
| inline.custom-emoji | done | /emoji, Upload; no test |
| inline.template-vars | done | fillTemplate in button-actions.ts; `ui-editor` button. The database templates must call it when a page is made |
| inline.reaction | done | React in the toolbar; no test |
| link.backlinks | done | PageMeta.tsx over backlinks({id}) of the workspace area; not seen with real data here |
| link.anchor | done | blockTarget and revealPosition; no test |
| md.bold | done | keys.ts, extensions; `ui-editor` typing |
| md.italic | done | keys.ts, extensions; `ui-editor` typing |
| md.code | done | keys.ts, extensions; `ui-editor` typing |
| md.strike | partial | ~~text~~; a single ~ stays text |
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
| slash.advanced | partial | All except /meet (meeting session) and /custom (hosted) |
| slash.color | done | catalog.ts, triggers.ts; `ui-editor` slash |
| slash.turn | done | catalog.ts, triggers.ts; `ui-editor` slash |
| slash.actions | done | catalog.ts, triggers.ts; `ui-editor` slash |
| slash.import | missing | The import is a part of the workspace area; a slash entry can call it after merging |
| slash.ai | done | Ask AI, summary, action items, continue, AI block; needs the connected account, not run here |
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
| suggest.by-agent | missing | Belongs to the AI area; compareContent makes the needed marks from two versions |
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
