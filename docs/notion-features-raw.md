# Notion abilities: raw inventory

Read on 25 December 2026 from notion.com/releases (all entries the site still serves), notion.com/help and developers.notion.com. 976 abilities: local 756, account 46, people 37, hosted 117, admin 20.

How to read it:

- **kind** says what the ability needs by its nature, not how Notion sells it. local: one computer is enough. account: sign-in, sync, another device or your own login at another service. people: other users. hosted: a public server, paid service or store. admin: only for a company's administrators.
- Rows that need a language model are marked hosted. A model running on the computer would turn most of them into local. Speech to text is marked local for the same reason.
- **first shipped** comes from the changelog. "pre-2020" means it existed before the oldest entry the site still has. A bare year with "?" is an estimate, "?" alone means unknown. For formula functions the split between "pre-2020" and "2023-09" (Formulas 2.0) is from general knowledge.
- **†** marks a detail from general knowledge of the app that the pages read did not confirm. Check it in the app before relying on it.


## Workspace and sidebar

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| nav.sidebar-tree | Sidebar tree of pages nested to any depth, with expand/collapse arrows | pre-2020 | local |
| nav.sidebar-db-views | Views of a full-page database listed under it in the sidebar; click jumps to that view | pre-2020 | local |
| nav.sidebar-drag | Drag pages in the sidebar to reorder, nest, un-nest or move between sections | pre-2020 | local |
| nav.sidebar-toggle | Collapse/expand the sidebar (<< / >>, cmd/ctrl+\); peek on hover while hidden† | pre-2020 | local |
| nav.sidebar-resize | Drag the sidebar edge to resize | pre-2020 | local |
| nav.sidebar-section-collapse | Collapse each section by clicking its heading | pre-2020 | local |
| nav.sidebar-section-reorder | Reorder sections (drag, or Move up / Move down) | 2024-04 | local |
| nav.sidebar-section-sort | Sort a section Manual or by Last edited | 2024-06 | local |
| nav.sidebar-section-limit | Choose how many pages a section shows (5 up to all), with a More pane | 2024-06 | local |
| nav.sidebar-pane | Side pane listing a whole section: search, sort, keep open, new page | 2024-06 | local |
| nav.sidebar-tabs | Sidebar made of up to six tabs (Home, Chats, Meetings and own tabs); add, delete, reset a tab | 2026-03 | local |
| nav.sidebar-tab-items | Per tab: show, hide, reorder up to 25 shortcuts and 25 sections | 2026 | local |
| nav.sidebar-pin-view | Pin a database view into a sidebar tab (up to three per tab), keeps filter and sort | 2026 | local |
| nav.sidebar-page-shortcut | Add a shortcut to a page in one tab without making it a favourite | 2026 | local |
| nav.favorites | Star a page to list it in Favorites; reorder; remove | pre-2020 | local |
| nav.recents | Recents section and list of recently visited pages | pre-2020 | local |
| nav.recents-sync | Recent pages follow you across devices | 2021-09 | account |
| nav.private-section | Private section: pages only you see | pre-2020 | local |
| nav.shared-section | Shared section: pages shared with chosen people, pin/unpin | 2021-03 | people |
| nav.library | Library: full-page browser with tabs Teamspaces, Recents, Favorites, Shared, Private, Notetaker, Agents (also Skills) | 2026-02 | local |
| nav.library-filter | In Library: search by name, filter, choose shown details | 2026-02 | local |
| nav.library-bulk | In Library: select many pages and move, delete, unfavourite, or change icon at once | 2026-02 | local |
| nav.home | Home: greeting page/tab with recents, upcoming events, my tasks, a chosen database view, suggested pages | 2024-02 | local |
| nav.my-tasks | My tasks: every task assigned to you from all task databases in one list | 2024-02 | local |
| nav.home-calendar | Today's calendar events shown in Home, with join link and related notes | 2024-06 | account |
| nav.home-db-widget | Put any database view on Home | 2024-06 | local |
| nav.new-page-button | New page button in the sidebar, opens a draft whose location you choose later | 2024-04 | local |
| nav.new-item-menu | New menu: page, AI chat, meeting note, database, agent | 2026-03 | local |
| nav.breadcrumb | Breadcrumb path at the top of a page; click an ancestor; click own title to scroll to top | pre-2020 | local |
| nav.breadcrumb-siblings | Hover a breadcrumb item to list sibling pages, also inside databases | 2026-04 | local |
| nav.back-forward | Back and forward buttons and keys, also while previewing a page | pre-2020 | local |
| nav.open-on-start | Choose start page: last visited, top of sidebar, Home, or Notion AI | 2022-01 | local |
| nav.hover-preview | Hover a page link to preview the page content | 2023-11 | local |
| nav.side-peek-links | Open any page link in side peek (alt/option+click†) | 2023-04 | local |
| ws.name-icon | Set workspace name and icon | pre-2020 | local |
| ws.multiple | Create, switch, reorder, hide, leave and delete several workspaces | pre-2020 | local |
| ws.multi-account | Stay signed in to several accounts and switch between them | 2020-08 | account |
| ws.auto-account-switch | Opening a link switches to the account that has access | 2021-12 | account |
| ws.settings-search | Search inside Settings | 2025-02 | local |
| ws.quick-jump-settings | Type "home", "settings", "templates" in search to jump to that place | 2024-10 | local |
| ws.trash | Trash with search and filters (last edited by, in page, teamspace); open, restore, delete for good; auto-empty after 30 days | pre-2020 | local |
| ws.trash-undo-toast | Undo pop-up after trashing or moving an item | 2022-04 | local |
| ws.emoji-library | Library of own uploaded emojis (name, add, delete) | 2024-10 | local |
| ws.usage-storage | See file storage used | 2026? | account |
| ws.reset-app | Reset app data / clear cache† | ? | local |
| ws.custom-domain-handle | Choose workspace domain name for links | 2021-07 | hosted |

## Settings and preferences

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| set.theme | Appearance: system, light, dark; toggle with cmd/ctrl+shift+L | 2021-01 | local |
| set.high-contrast | High contrast: system, standard, high (per device) | 2026-07 | local |
| set.language | Interface language: English, Arabic, Chinese (simplified, traditional), Danish, Dutch, Finnish, French, German, Hebrew, Indonesian, Italian, Japanese, Korean, Norwegian, Portuguese, Spanish, Swedish, Thai, Vietnamese (Arabic, Hebrew, Italian, Chinese inferred from the site's languages) | 2020-08 | local |
| set.week-start | Start week on Monday or Sunday | pre-2020 | local |
| set.timezone | Time zone automatic or manual | 2023-09 | local |
| set.open-links-app | Open page links in the desktop app, or in the browser | 2022-12 | local |
| set.startup | On startup: continue where you left off (tabs) or a default page | 2024-04 | local |
| set.new-tab-search | New tab opens search (on/off) | 2024? | local |
| set.menu-bar | Show icon in menu bar / tray | 2023-11 | local |
| set.command-search-hotkey | Change the global hotkeys for Command Search and for AI | 2023-11 | local |
| set.open-at-login | Open app at login | 2023-11 | local |
| set.zoom | Zoom in, out, reset to 100% | 2020-01 | local |
| set.spellcheck | Spell check on/off, corrections by right click | pre-2020 | local |
| set.smart-quotes | Smart quotes and apostrophes | 2021-12 | local |
| set.default-skin-tone | Default emoji skin tone and default icon colour | 2022-12 | local |
| set.profile | Name, photo, drawn portrait (Notion Faces) | pre-2020 | local |
| set.profile-discoverable | Hide or show profile to people who know your email | ? | people |
| set.view-history-privacy | Do not record my page views, for all or one page | 2023-02 | people |
| set.beta-channel | Join the desktop beta | 2026? | local |
| set.auto-update | Automatic updates and Check for updates | pre-2020 | hosted |
| set.developer-mode | Developer mode: bar with page/block/database/data source IDs, right-click copy ID | 2026-08 | local |

## Pages

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| page.create | Create page with title and body; starter choices (table, board, list, gallery, calendar, timeline, form, import, template, AI) on an empty page | pre-2020 | local |
| page.create-notion-new | Create a page by typing notion.new in the browser | 2020-11 | hosted |
| page.subpage | Sub-pages without depth limit, as a block or inline in text | pre-2020 | local |
| page.icon-emoji | Page icon: emoji, random, remove, search | pre-2020 | local |
| page.icon-set | Page icon from built-in icon set (800+) in ten colours | 2022-08 | local |
| page.icon-upload | Page icon from uploaded image or image link | pre-2020 | local |
| page.icon-bulk | Change icons of several database pages at once | 2023-03 | local |
| page.cover | Cover: gallery (colours, gradients, art collections, NASA/Webb, museums), upload, link; change, reposition by drag, remove | pre-2020 | local |
| page.cover-unsplash | Search Unsplash for a cover | pre-2020 | hosted |
| page.font-style | Page font: Default, Serif, Mono | pre-2020 | local |
| page.small-text | Small text per page | pre-2020 | local |
| page.full-width | Full width per page | pre-2020 | local |
| page.toc-floating | Floating outline at the right edge for pages with two or more headings; can be turned off per page | 2024-06 | local |
| page.lock | Lock page against edits; unlock | pre-2020 | local |
| page.move-to | Move page or blocks to another page, database or workspace, with search | pre-2020 | local |
| page.duplicate | Duplicate page; copies numbered (1), (2) | pre-2020 | local |
| page.copy-link | Copy link to page (cmd/ctrl+L) | pre-2020 | local |
| page.undo-redo | Undo and redo | pre-2020 | local |
| page.version-history | Version history: a snapshot every ten minutes while editing and two minutes after the last edit; open any version | pre-2020 | local |
| page.version-diff | Highlights of what changed and who changed it between versions, change how edits are grouped | 2026-10 | local |
| page.version-restore | Restore a version; name/bookmark a version; copy blocks out; choose whether inline databases are restored too; preview first | pre-2020 | local |
| page.version-link | Share a link to one version | 2026? | people |
| page.archive | Archive a page: banner with date, hidden from search, sidebar and views; sub-pages follow; unarchive | 2026-03 | local |
| page.word-count | Word and character count of the page (••• menu) | ? | local |
| page.word-count-selection | Word and character count of the selected blocks | 2026? | local |
| page.last-edited | Shows when and by whom the page was last edited and created | 2022-08 | local |
| page.updates-log | Page updates panel: edits and activity list | pre-2020 | local |
| page.analytics | Page analytics: views over time, unique viewers, viewer list | 2023-02 | people |
| page.find | Find in page, also in closed toggles and databases; ignores accents | 2024-06 | local |
| page.find-replace | Find and replace in page† | ? | local |
| page.customize-backlinks | Backlinks display: always/expanded, on hover/pop-up, off | 2020-11 | local |
| page.customize-comments | Page discussions on/off; inline comments default or minimal | 2020-11 | local |
| page.present | Presentation mode: full-screen slides split at dividers, title slide, fit to screen, live toggles, arrow keys, start from a block | 2026-03 | local |
| page.translate | Translate whole page into another language (AI) | 2023-02 | hosted |
| page.open-new-window | Open page in new tab, new window, side peek, centre peek, full page | 2022-12 | local |
| page.print | Print from browser (desktop: export PDF first) | pre-2020 | local |
| page.turn-into-wiki | Turn page into wiki and undo | 2023-04 | local |
| page.set-as-instructions | Use page as AI instructions or as AI skill | 2025-09 | local |
| page.request-to-edit | Ask for access or edit access, with a note | 2022-06 | people |
| page.report | Report a public page | 2021-04 | people |
| page.verify | Verify a page until a date or for ever, with owner and reminder on expiry; check mark in links and search | 2025-03 | local |
| page.uid-url | Open page through its short ID address | 2023-05 | account |
| page.available-offline | Keep page available offline | 2025-08 | local |

## Blocks

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| block.text | Plain text paragraph; empty lines; line break inside block | pre-2020 | local |
| block.page | Sub-page block | pre-2020 | local |
| block.todo | To-do with checkbox, nestable, checked text struck through | pre-2020 | local |
| block.heading1 | Heading 1 | pre-2020 | local |
| block.heading2 | Heading 2 | pre-2020 | local |
| block.heading3 | Heading 3 | pre-2020 | local |
| block.heading4 | Heading 4 | 2026-03 | local |
| block.toggle-heading | Toggle headings 1–4: collapse the section below; turning a heading into one wraps blocks up to the next heading | 2021-12 | local |
| block.bulleted-list | Bulleted list; bullet shape cycles disc, circle, square by level; bullet style choice† | pre-2020 | local |
| block.numbered-list | Numbered list; 1 / a / i by level; choose style; start from any number | pre-2020 | local |
| block.toggle | Toggle list with any content inside; shows when empty | pre-2020 | local |
| block.quote | Quote, normal or large size, may hold other blocks | pre-2020 | local |
| block.divider | Divider | pre-2020 | local |
| block.link-to-page | Link to page block | pre-2020 | local |
| block.callout | Callout with icon (emoji, icon, image, none), text and background colour, any nested blocks, nested callouts | pre-2020 | local |
| block.simple-table | Simple table | 2021-11 | local |
| block.simple-table-size | Table: add/remove rows and columns with +, or drag the corner; drag column width; double-click to fit; fit to page width | 2021-11 | local |
| block.simple-table-header | Table: header row and header column | 2021-11 | local |
| block.simple-table-color | Table: text and background colour for cell, row, column; clear contents | 2021-12 | local |
| block.simple-table-move | Table: move, insert, duplicate, delete rows and columns | 2021-11 | local |
| block.simple-table-merge | Table: merge and unmerge cells | 2026-05 | local |
| block.simple-table-to-db | Turn simple table into database | 2021-11 | local |
| block.columns | Columns: 2 to 5 through /columns (/col2…), Turn into, drag to the side, alt/option+click on +; more by drag | 2022-07 | local |
| block.columns-resize | Resize columns, also beyond the page margin | 2022-09 | local |
| block.tabs | Tabs block: several titled tabs with own content | 2026-03 | local |
| block.synced | Synced block: same content in several places, edits show everywhere | 2021-06 | local |
| block.synced-manage | Synced block: list of places, jump to original, unsync one, unsync all | 2021-06 | local |
| block.toc | Table of contents block with colour | pre-2020 | local |
| block.breadcrumb | Breadcrumb block | pre-2020 | local |
| block.button | Button block | 2023-03 | local |
| block.equation | Block equation (KaTeX, mhchem) | pre-2020 | local |
| block.code | Code block with syntax colours | pre-2020 | local |
| block.code-languages | Languages: abap, agda, arduino, bash, basic, bnf/ebnf, c, clojure, coffeescript, c++, c#, coq, css, dart, dhall, diff, docker, elixir, elm, erlang, flow, fortran, f#, gherkin, glsl, go, graphql, groovy, haskell, html, idris, java, javascript, json, julia, kotlin, latex, less, lisp, livescript, llvm ir, lua, makefile, markdown, markup, mathematica, matlab, mermaid, nix, objective-c, ocaml, pascal, perl, php, plain text, powershell, prolog, protobuf, purescript, python, r, racket, reason, ruby, rust, sass, scala, scheme, scss, shell, sql, swift, toml, typescript, vb.net, verilog, vhdl, visual basic, webassembly, xml, yaml | pre-2020 | local |
| block.code-wrap | Code: wrap lines on/off | pre-2020 | local |
| block.code-copy | Code: copy button | pre-2020 | local |
| block.code-caption | Code: caption | 2020-11 | local |
| block.code-format | Code: format (tidy) code | 2023-09 | local |
| block.code-indent | Code: Enter keeps the indent | 2024-04 | local |
| block.code-mermaid | Mermaid diagrams: show code, preview, or split | 2021-12 | local |
| block.image | Image from file, paste, drag, link; types PNG, JPG, GIF, SVG, WEBP, HEIC, TIFF, ICO | pre-2020 | local |
| block.image-unsplash | Image from Unsplash search | pre-2020 | hosted |
| block.image-ai | Make or change an image from a prompt, with styles | 2026-03 | hosted |
| block.image-crop | Crop image | 2024-04 | local |
| block.image-mask | Mask image to a shape | 2024? | local |
| block.image-link | Make image a link to web or page | 2024-08 | local |
| block.image-gallery | Double-click opens image full screen, step through all images of the page, zoom, download | 2022-09 | local |
| block.video | Video from file or link (YouTube, Vimeo…) | pre-2020 | local |
| block.audio | Audio from file or link (Spotify, SoundCloud…) | pre-2020 | local |
| block.file | File block: upload or link, name, size, download | pre-2020 | local |
| block.pdf | PDF shown on the page | pre-2020 | local |
| block.bookmark | Web bookmark card: title, text, picture | pre-2020 | local |
| block.embed | Embed any web page by link (1,900+ sites) | pre-2020 | local |
| block.embed-named | Named embeds in the menu: Google Drive, Google Maps, Figma, Tweet, GitHub Gist, Loom, CodePen, Miro, Whimsical, Typeform, Framer, Invision, Abstract, Sketch, Excalidraw, Replit, Hex, Deepnote, Slideshare, Spotify, TikTok, Tableau, Canva, GIPHY… | pre-2020 | hosted |
| block.media-align | Media: align left, centre, right | 2022-08 | local |
| block.media-resize | Media and embeds: drag edges to resize | pre-2020 | local |
| block.media-caption | Media: caption with styled text | pre-2020 | local |
| block.media-alt | Image alt text | 2023? | local |
| block.media-replace | Media: replace, view original, full screen (space), download, comment | pre-2020 | local |
| block.link-preview | Live link preview card (GitHub, Jira, Slack, Asana, Trello, Linear, Zoom, Figma, Zendesk, Dropbox, OneDrive/SharePoint, Pitch, Amplitude, Hex, GRID, GitLab, Box, Lucid, Whimsical, ClickUp) | 2021-11 | account |
| block.page-discussion-preview | Preview block or mention of one comment | 2022-08 | people |
| block.database-inline | Inline database | pre-2020 | local |
| block.database-full | Full-page database block | pre-2020 | local |
| block.linked-view | Linked view of an existing database | pre-2020 | local |
| block.chart | Chart block (/chart) | 2024-08 | local |
| block.form | Form block (/form) | 2024-10 | local |
| block.map | Map block (/map) | 2025-11 | local |
| block.dashboard | Dashboard block (/dash) | 2026-03 | local |
| block.meeting-notes | Meeting notes block with Summary, Notes, Transcript | 2025-05 | local |
| block.ai | AI block that keeps a generated text and can be refreshed | 2023-02 | hosted |
| block.html | Interactive HTML block made by the agent (calculator, quiz, chart) | 2026-07 | local |
| block.custom | Custom block: code-made block, view or full page fed by your data | 2026-12 | hosted |
| block.agent-embed | Embed a custom agent chat in a page | 2026-09 | hosted |
| block.template-button | Template button (old form of button) | pre-2020 | local |

## Editor, text and inline items

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| edit.bold | Bold | pre-2020 | local |
| edit.italic | Italic | pre-2020 | local |
| edit.underline | Underline | 2020-06 | local |
| edit.strike | Strikethrough | pre-2020 | local |
| edit.inline-code | Inline code | pre-2020 | local |
| edit.inline-equation | Inline equation (KaTeX) with editor that opens as the caret passes | 2020-06 | local |
| edit.text-color | Text colour: default, gray, brown, orange, yellow, green, blue, purple, pink, red | pre-2020 | local |
| edit.highlight-color | Background colour: same ten | pre-2020 | local |
| edit.block-color | Colour a whole block, text or background | pre-2020 | local |
| edit.last-color | Repeat the last colour used | pre-2020 | local |
| edit.clear-format | Clear formatting† | ? | local |
| edit.link | Link text to web address, page, or new page; edit title and address in the pop-up; copy; remove | pre-2020 | local |
| edit.link-hover | Hover a link: address, copy, edit | 2020-11 | local |
| edit.toolbar | Toolbar over selected text: turn into, styles, link, colour, equation, comment, react, suggest, ask AI, skills | pre-2020 | local |
| edit.select-across | Select part of the text across several blocks | 2022-01 | local |
| edit.select-blocks | Select whole blocks by dragging from the margin, Esc, shift+arrows, shift+click, cmd/ctrl+A steps | pre-2020 | local |
| edit.block-handle | ⋮⋮ handle: drag, click for menu; + button inserts below (alt/option: above†) | pre-2020 | local |
| edit.block-menu | Block menu with search: turn into, turn into page in…, colour, copy link to block, duplicate, move to, delete, comment, suggest edits, ask AI, present from here, last edited by | pre-2020 | local |
| edit.turn-into | Turn one or many blocks into: text, heading 1–4, toggle heading 1–4, page, to-do, bulleted, numbered, toggle, code, quote, callout, block equation, synced block, 2–5 columns | pre-2020 | local |
| edit.turn-into-page-in | Turn blocks into pages in another page, a database, or a database template | 2020-09 | local |
| edit.drag-drop | Drag blocks to reorder, nest, make columns, or into a database (they become pages); blue guides | pre-2020 | local |
| edit.drag-duplicate | Alt/option+drag duplicates | pre-2020 | local |
| edit.indent | Tab and shift+tab nest and un-nest | pre-2020 | local |
| edit.copy-block-link | Copy link to block; for many blocks at once | pre-2020 | local |
| edit.paste-block-link | Paste a block link as inline mention, or paste copied blocks as synced | 2022-04 | local |
| edit.paste-url-menu | Pasting a link offers: mention, bookmark, embed, plain link, preview (and import for Google Docs) | pre-2020 | local |
| edit.paste-page-url | Pasting a page link offers mention or link to page; several links at once | 2020-11 | local |
| edit.paste-over-selection | Paste a link over selected text to link it | pre-2020 | local |
| edit.paste-markdown | Paste Markdown and rich text and get blocks; paste as plain text | pre-2020 | local |
| edit.paste-columns | Copy and paste keeps columns | 2021-09 | local |
| edit.paste-copy-markdown | Copy goes out as Markdown/rich text for other apps | pre-2020 | local |
| edit.drop-files | Drop files from the desktop: image, video, audio, PDF or file block | pre-2020 | local |
| edit.click-below | Click under the last block makes a new block | 2022-09 | local |
| edit.recent-blocks | Menu shows most used and recently used blocks first | ? | local |
| edit.word-spell | Right-click a misspelt word: suggestions, add word† | 2022-09 | local |
| edit.scribble | Handwriting with Apple Pencil (iPadOS Scribble) | 2020-09 | local |
| inline.mention-page | Mention a page with @ or [[; title follows renames | pre-2020 | local |
| inline.mention-create | Create a page from @, [[ or +: sub-page here, or in another place | 2020-09 | local |
| inline.mention-date | Mention a date: today, yesterday, tomorrow, next Wednesday, 1/12, with time, range; relative display turns into a date as time passes | pre-2020 | local |
| inline.reminder | Inline reminder (@remind tomorrow 9am), lead time choice, date format, turns red when due | pre-2020 | local |
| inline.mention-person | Mention a person | pre-2020 | people |
| inline.mention-group | Mention a group, hover shows members | 2023-04 | people |
| inline.mention-agent | Mention an agent to give it work | 2026-02 | hosted |
| inline.link-mention | Web link as short mention with site icon, title, hover preview | 2024-06 | local |
| inline.shorten-url | Long pasted addresses shown short | 2024-02 | local |
| inline.emoji | Emoji by typing :name, search in any interface language, skin tones | 2020-05 | local |
| inline.custom-emoji | Own emoji inline | 2024-10 | local |
| inline.template-vars | In templates: @today, @now, @me become the values at use ("date when duplicated") | 2021-09 | local |
| inline.reaction | React with an emoji to a piece of text | 2025? | people |
| link.backlinks | Backlinks: list and count of pages that mention this page | 2020-09 | local |
| link.anchor | Link to a heading or block scrolls to it | pre-2020 | local |

## Markdown typing shortcuts

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| md.bold | **text** → bold | pre-2020 | local |
| md.italic | *text* → italic | pre-2020 | local |
| md.code | `text` → inline code | pre-2020 | local |
| md.strike | ~text~ → strikethrough | pre-2020 | local |
| md.equation | $$formula$$ → inline equation | 2020-06 | local |
| md.bullet | *, - or + then space → bulleted list | pre-2020 | local |
| md.todo | [] → to-do | pre-2020 | local |
| md.number | 1. , a. or i. then space → numbered list | pre-2020 | local |
| md.h1 | # space → heading 1 | pre-2020 | local |
| md.h2 | ## space → heading 2 | pre-2020 | local |
| md.h3 | ### space → heading 3 | pre-2020 | local |
| md.h4 | #### space → heading 4† | 2026-03 | local |
| md.toggle | > space → toggle; # in an empty toggle or > in an empty heading → toggle heading | pre-2020 | local |
| md.quote | " space or \| space → quote | 2020-09 | local |
| md.divider | --- → divider | pre-2020 | local |
| md.code-block | ``` → code block† | pre-2020 | local |
| md.emoji | :name → emoji | 2020-05 | local |
| md.page-link | [[ → link or create page | 2020-09 | local |
| md.plus | + → create or link page | 2020-09 | local |
| md.arrows | -> becomes an arrow, and similar replacements† | ? | local |

## Slash commands

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| slash.menu | / opens menu of blocks and actions with search; Esc closes; not opened inside numbers | pre-2020 | local |
| slash.basic | Basic: /text /plain /page /bullet /num /todo /toggle /div /quote /h1 /h2 /h3 (/# /## /###), /h4†, /table, /callout, /link (/ltp) | pre-2020 | local |
| slash.toggle-headings | Toggle headings 1–4 and /turntoggleh1-style commands | 2021-12 | local |
| slash.inline | Inline: /mention, /date, /reminder, /equation, /emoji | pre-2020 | local |
| slash.media | Media: /image /pdf /bookmark (/book) /video /audio /code /file /embed | pre-2020 | local |
| slash.embeds | Embeds by name: /drive /tweet /maps /figma /loom /miro /whimsical /codepen /gist /typeform /framer /sketch /excalidraw /repl /hex /deepnote … | pre-2020 | local |
| slash.database | Database: /database, /table view, /board, /gallery, /list, /calendar, /timeline, /feed, /map, /chart (vertical bar, horizontal bar, line, donut, number), /dash, /form, /linked view, custom view | pre-2020 | local |
| slash.advanced | Advanced: /toc /button (/template) /bread /math (/latex) /synced /col2…/col5 /tabs /mermaid /meet /custom | pre-2020 | local |
| slash.color | /red, /red background, /default … colours the block | pre-2020 | local |
| slash.turn | /turn… turns the block into another type | pre-2020 | local |
| slash.actions | Actions: /duplicate /moveto /delete /comment† | pre-2020 | local |
| slash.import | /import, /csv, /zip, /pdf, /evernote, /trello, /google docs start an import | pre-2020 | local |
| slash.ai | AI: /ai image, write, summarise, action items, translate, skills | 2023-02 | hosted |
| slash.localized | English commands also work in other interface languages | 2020-08 | local |

## Comments and suggestions

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| comment.page | Comment on a page; each top-level comment is its own discussion | pre-2020 | local |
| comment.inline | Comment on selected text or a block | pre-2020 | local |
| comment.property | Comment on a property value (not on name, formula, rollup, button, ID) | 2024-08 | local |
| comment.media | Comment on media | pre-2020 | local |
| comment.db-row | Comment on a row or card from the view by right click | 2024-06 | local |
| comment.reply | Replies in threads, one level | pre-2020 | people |
| comment.resolve | Resolve and reopen a thread | pre-2020 | local |
| comment.edit-delete | Edit, delete comment; up-arrow edits the last one | pre-2020 | local |
| comment.panel | Panel with all discussions; filter by person, open or resolved | 2021-09 | local |
| comment.rich | Comments with styles, date mentions, mentions, emoji | pre-2020 | local |
| comment.attach | Attach images, GIFs, video, files to comment | 2021-09 | local |
| comment.link | Copy link to a comment | 2021-09 | local |
| comment.reactions | Emoji reactions on comments | 2022-08 | people |
| comment.mute | Mute replies in a discussion | 2026-04 | people |
| comment.unread | Mark comments unread, go to newest comments | 2025-11 | people |
| suggest.edits | Suggest edits mode: additions and removals shown, accept or reject, talk about each (text, to-do, headings, lists) | 2024-07 | people |
| suggest.by-agent | Agent suggests edits, you accept one by one | 2026-08 | hosted |

## Databases: structure

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| db.create | Create full-page or inline database from blank, template, linked source, AI, or CSV | pre-2020 | local |
| db.inline-full | Turn inline into full page and back; open inline as page | pre-2020 | local |
| db.title-desc-icon | Title, icon, cover, description text; hide title in a view | pre-2020 | local |
| db.row-page | Every row is a page with properties and free content | pre-2020 | local |
| db.new-row | Add row: New button, + in view, in a group, on a day, at a timeline spot; new row takes values from active filters | pre-2020 | local |
| db.new-row-esc | Esc removes an empty new row | 2022-04 | local |
| db.row-menu | Row menu: open in…, delete, duplicate, copy link, rename, move to, edit property, comment, edit icon | pre-2020 | local |
| db.bulk-edit | Select rows or cards and edit a property, move, duplicate, delete | 2023-02 | local |
| db.lock | Lock database (structure and views), values stay editable | pre-2020 | local |
| db.duplicate | Duplicate with or without content | 2023-12 | local |
| db.data-sources | Several data sources in one database: add, link, move, unlink, trash | 2025? | local |
| db.linked | Linked database: own views, shared rows and properties | pre-2020 | local |
| db.convert-from-table | Make a database from a simple table | 2021-11 | local |
| db.convert-to-tasks | Turn into task database (status, assignee, due) and undo | 2023-05 | local |
| db.search | Search inside a database (title and property values) | pre-2020 | local |
| db.load-limit | Load limit: 10, 25, 50, 100 rows, load more | 2020-11 | local |
| db.drop-files | Drop files or blocks into a database to make rows | pre-2020 | local |
| db.paste-rows | Paste cells or lists; paste one value in many cells | 2021-12 | local |
| db.csv-merge | Merge CSV into an existing database with column mapping | 2025-07 | local |
| db.archived-view | View archived pages of the database | 2026-03 | local |
| db.deleted-props | List of deleted properties: restore or delete for good | 2023? | local |
| db.settings-menu | Settings panel: view settings and database settings in one place | 2022-03 | local |
| db.suggested-props | Suggested properties when adding one | 2024-07 | local |
| db.page-history | Version history and restore for databases (rows, properties, views) | pre-2020 | local |
| db.limits | Limits: 500 properties per database | 2026? | local |
| db.build-with-ai | Build database from a description with preview | 2025-02 | hosted |
| db.gallery-templates | Ready setups on creation: tasks, projects, meeting notes, docs, brainstorm | 2025-02 | local |
| db.wiki-views | Wiki: views Home, All pages, Pages I own, plus Owner and Verification properties | 2023-04 | local |

## Row pages and layouts

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| row.peek | Open row in side peek, centre peek or full page, per view | 2022-07 | local |
| row.peek-nav | Next and previous row from the open page | 2022-01 | local |
| row.props-visibility | Per property on the page: always show, hide when empty, always hide | 2020-11 | local |
| row.props-reorder | Reorder, rename, change type, duplicate, delete property from the page | pre-2020 | local |
| row.layout-builder | Custom layout for all pages of a database, with preview, apply to all, reset | 2024-10 | local |
| row.layout-pinned | Layout: pin up to 15 properties under the title | 2024-10 | local |
| row.layout-group | Layout: property group with named sections and search over properties | 2024-10 | local |
| row.layout-panel | Layout: details panel at the side, open and close | 2024-10 | local |
| row.layout-modules | Layout: own module for a property (relation, long text, sub-items), move up/down, to panel, to page, remove | 2024-10 | local |
| row.layout-tabs | Layout: tabbed structure, tab with content and tabs with views of other databases | 2025-03 | local |
| row.layout-options | Layout options: property icons, discussions, inline comments, backlinks, full width | 2024-10 | local |
| row.relation-section | Show a relation as its own page section | 2022-08 | local |
| row.copy-value | Copy button on property values | 2021-09 | local |

## Properties

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| prop.title | Name (title), cannot be deleted, can be renamed and hidden in gallery | pre-2020 | local |
| prop.text | Text with styles, links, mentions | pre-2020 | local |
| prop.number | Number | pre-2020 | local |
| prop.number-format | Number formats: number, with commas, percent, US/Australian/Canadian/Singapore/Hong Kong/New Zealand/New Taiwan dollar, euro, pound, yen, yuan, won, ruble, rupee, Pakistani rupee, real, lira, rupiah, franc, krona, Norwegian krone, Danish krone, zloty, forint, koruna, leu, baht, ringgit, Vietnamese dong, Philippine/Mexican/Chilean/Colombian/Argentine/Uruguayan peso, Peruvian sol, rand, naira, shekel, dirham, riyal, bitcoin | pre-2020 | local |
| prop.number-decimals | Decimal places (default, 0 and up) | 2023? | local |
| prop.number-visual | Show number as number, bar or ring: colour, divide by, show the number | 2022-08 | local |
| prop.select | Select: one tag | pre-2020 | local |
| prop.multi-select | Multi-select: many tags | pre-2020 | local |
| prop.options-edit | Options: add while typing, rename, colour (ten), description†, reorder, sort manually, A–Z or Z–A, delete | pre-2020 | local |
| prop.status | Status with groups To-do, In progress, Complete; own options, colours, default; show as select or checkbox | 2022-06 | local |
| prop.date | Date, range, time, reminder | pre-2020 | local |
| prop.date-format | Date formats: full, short, month/day/year, day/month/year, year/month/day, relative; time 12 h, 24 h, hidden; time zone | pre-2020 | local |
| prop.date-reminder | Reminder on a date: at the time, minutes/hours before, day before, week before† | pre-2020 | local |
| prop.date-natural | Type dates in words | pre-2020 | local |
| prop.date-shift-click | Shift+click in the picker sets end date | 2023-08 | local |
| prop.checkbox | Checkbox, also toggled in every view | pre-2020 | local |
| prop.url | URL: click opens, edit button, short or full address | pre-2020 | local |
| prop.email | Email: click writes mail | pre-2020 | local |
| prop.phone | Phone: click calls | pre-2020 | local |
| prop.files | Files & media: many files, upload, link, reorder, download, full screen, rename† | pre-2020 | local |
| prop.person | Person: people or groups, limit to one, default none or creator, notification choice | pre-2020 | people |
| prop.relation | Relation to a database | pre-2020 | local |
| prop.relation-twoway | Relation: one-way or shown on both databases | 2022-05 | local |
| prop.relation-self | Relation to the same database | pre-2020 | local |
| prop.relation-limit | Relation limit: one page or no limit | 2022-08 | local |
| prop.relation-shown-props | Choose which properties of linked pages show in the relation, and their order | 2022-06 | local |
| prop.relation-picker | Relation picker with search, create new page, remove | 2022-06 | local |
| prop.rollup | Rollup over a relation | pre-2020 | local |
| prop.rollup-fns | Rollup functions: show original, show unique, count all, count values, count unique, count empty, count not empty, percent empty, percent not empty; checkbox: checked, unchecked, percent checked, percent unchecked; status/select: count and percent per group; number: sum, average, median, min, max, range; date: earliest, latest, range | pre-2020 | local |
| prop.rollup-format | Rollup number format, decimals, bar or ring | 2026-04 | local |
| prop.formula | Formula property | pre-2020 | local |
| prop.created-time | Created time | pre-2020 | local |
| prop.created-by | Created by | pre-2020 | local |
| prop.edited-time | Last edited time | pre-2020 | local |
| prop.edited-by | Last edited by | pre-2020 | local |
| prop.unique-id | ID: automatic number with prefix, never changes, own address | 2023-05 | local |
| prop.button | Button property | 2024-02 | local |
| prop.place | Place: address, place name, current location | 2025-11 | hosted |
| prop.verification | Verification with expiry, and Owner | 2023-04 | local |
| prop.connected | Connected properties: Google Drive file, Figma file, Zendesk ticket, GitHub pull request | 2023-08 | account |
| prop.ai-autofill | AI autofill for text, select, multi-select: summary, key info, tags, translation, own prompt; run on create, on update, or now | 2023-05 | hosted |
| prop.ai-agent-autofill | Autofill by agent: many steps, web and workspace sources, on a schedule | 2026-04 | hosted |
| prop.add | Add property: pick type first, search types, insert left or right | 2022-09 | local |
| prop.rename | Rename property | pre-2020 | local |
| prop.icon | Property icon | 2022-11 | local |
| prop.description | Property description | 2023-12 | local |
| prop.change-type | Change type with conversion of values | pre-2020 | local |
| prop.duplicate | Duplicate property | pre-2020 | local |
| prop.delete | Delete property | pre-2020 | local |
| prop.access | Column permissions per person or agent | 2026-10 | people |

## Views: general

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| view.multiple | Many views per database as tabs; add, name, reorder, duplicate, delete | pre-2020 | local |
| view.icon | View icon | 2022-11 | local |
| view.description | View description | 2023-12 | local |
| view.tab-display | Tabs show icon only, text only, both | 2026-04 | local |
| view.copy-link | Copy link to view | pre-2020 | local |
| view.switch-layout | Change layout of a view at any time | pre-2020 | local |
| view.copy-existing | Make a view from an existing view of any source | 2022-03 | local |
| view.prop-visibility | Per view: show, hide, reorder properties; show/hide all | pre-2020 | local |
| view.wrap | Wrap all content, or per property | 2022-04 | local |
| view.page-icon | Show or hide page icon | 2024-02 | local |
| view.open-pages-in | Open pages in: side peek, centre peek, full page | 2022-07 | local |
| view.load-limit | Load limit per view | 2020-11 | local |
| view.conditional-color | Conditional colour: rules by select, multi-select, status, title, text, number, date, person, checkbox, formula, relation, rollup; whole row or only the property (table); in table, board, list, calendar, timeline, feed | 2025-11 | local |
| view.personal-changes | Unsaved filter and sort changes stay yours: Save for everyone, Reset | 2022-03 | local |
| view.show-title | Show or hide database title above a linked view | 2022-03 | local |
| view.drag-rows | Drag rows or cards by hand when no sort is set | pre-2020 | local |

## Views: layouts

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| view.table | Table view | pre-2020 | local |
| view.table-columns | Table: drag columns, resize, double-click to fit | pre-2020 | local |
| view.table-freeze | Table: freeze up to a column | 2023-09 | local |
| view.table-vertical-lines | Table: vertical lines on/off | 2022-11 | local |
| view.table-row-lines | Table: row numbers/row height choices† | ? | local |
| view.table-calc | Column calculations: none, count all, values, unique, empty, not empty, percent empty, percent not empty; checkbox checked/unchecked and percent; sum, average, median, min, max, range; earliest, latest date, date range; also per group | pre-2020 | local |
| view.table-fill | Table: drag the corner of a cell to fill, cmd/ctrl+D down, cmd/ctrl+R right | 2022-08 | local |
| view.table-cells | Table: select a range of cells, copy, paste, clear | pre-2020 | local |
| view.board | Board view, columns by status, select, multi-select, person, relation and most types | pre-2020 | local |
| view.board-drag | Board: drag cards between columns, reorder columns | pre-2020 | local |
| view.board-subgroup | Board: sub-groups as rows | 2021-10 | local |
| view.board-color | Board: colour columns on/off | 2021-10 | local |
| view.board-column-menu | Board: hide column, collapse, add card in column, delete or rename group | pre-2020 | local |
| view.board-calc | Board: count or calculation in each column head | pre-2020 | local |
| view.board-edit-props | Board: edit properties on the card | 2022-08 | local |
| view.card-preview | Board and gallery card picture: none, page cover, page content, a files property | pre-2020 | local |
| view.card-size | Card size small, medium, large | pre-2020 | local |
| view.card-fit | Fit image on/off, reposition | pre-2020 | local |
| view.card-layout | Card layout: compact or list; property full line or inline | 2025? | local |
| view.gallery | Gallery view, name can be hidden | pre-2020 | local |
| view.list | List view, properties at the right, edit in place, tab between | pre-2020 | local |
| view.calendar | Calendar view by a date property | pre-2020 | local |
| view.calendar-range | Calendar: month or week | 2023-04 | local |
| view.calendar-weekends | Calendar: weekends on/off | 2024-02 | local |
| view.calendar-drag | Calendar: drag to another day, stretch over days | pre-2020 | local |
| view.calendar-nodate | Calendar: list of items without a date | pre-2020 | local |
| view.calendar-nav | Calendar: previous, next, today, endless scroll | pre-2020 | local |
| view.timeline | Timeline view by one date range or separate start and end properties | 2020-11 | local |
| view.timeline-zoom | Timeline zoom: hours, day, week, two weeks, month, quarter, year, five years | 2020-11 | local |
| view.timeline-table | Timeline: table at the left with own properties and calculations, show/hide | 2020-11 | local |
| view.timeline-drag | Timeline: drag to move, drag edges to change length, jump arrows to off-screen items, Today | 2020-11 | local |
| view.timeline-deps | Timeline: dependency arrows, drag to connect | 2022-12 | local |
| view.feed | Feed view: pages stacked as posts, with reactions and comments | 2025-07 | local |
| view.map | Map view: pins by place property, zoom, height, map by, up to 100 pins | 2025-11 | hosted |
| view.custom | Custom view built with code | 2026-12 | hosted |
| view.form | Form view | 2024-10 | local |
| view.dashboard | Dashboard view: up to 12 widgets, 4 per row, from one or more sources | 2026-03 | local |
| view.dashboard-edit | Dashboard: edit and view modes, add, duplicate, delete, move, resize width and height | 2026-03 | local |
| view.dashboard-filter | Dashboard: global filters over several widgets | 2026-03 | local |

## Filters

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| filter.quick | Quick filters as chips at the top of the view | 2022-03 | local |
| filter.advanced | Advanced filter: AND/OR groups nested three deep; turn a quick filter into advanced; duplicate, delete rule | 2020-05 | local |
| filter.text | Text, title, URL, email, phone: is, is not, contains, does not contain, starts with, ends with, is empty, is not empty | pre-2020 | local |
| filter.number | Number, ID: =, ≠, >, <, ≥, ≤, is empty, is not empty | pre-2020 | local |
| filter.select | Select: is, is not (one or several), is empty, is not empty | pre-2020 | local |
| filter.multi-select | Multi-select: contains, does not contain, is empty, is not empty | pre-2020 | local |
| filter.status | Status: is, is not, by option or by group, is empty, is not empty | 2022-06 | local |
| filter.date | Date, created and edited time: is, is before, is after, on or before, on or after, is empty, is not empty, is between†, is relative to today† | pre-2020 | local |
| filter.date-start-end | For ranges choose start or end date† | ? | local |
| filter.date-values | Date values: today, tomorrow, yesterday, one week ago/from now, one month ago/from now, exact date | pre-2020 | local |
| filter.date-within | Is within: past week, month, year; this week; next week, month, year; custom number of days, weeks, months, years† | pre-2020 | local |
| filter.checkbox | Checkbox: is, is not | pre-2020 | local |
| filter.person | Person, created by, edited by: contains, does not contain, "me", is empty, is not empty | pre-2020 | local |
| filter.relation | Relation: contains, does not contain, is empty, is not empty | pre-2020 | local |
| filter.relation-self | In a template: filter a linked view by the page being made | 2020-05 | local |
| filter.files | Files: is empty, is not empty | pre-2020 | local |
| filter.formula | Formula: operators of its result type (text, number, date, checkbox) | pre-2020 | local |
| filter.rollup | Rollup: any, every, none with the operators of the type; or number/date operators | pre-2020 | local |
| filter.verification | Verification: verified, expired, none | 2025-03 | local |
| filter.place | Place: text in name or address | 2025-11 | local |
| filter.subitems | Filter scope: parents only, parents and sub-items, sub-items only | 2025-11 | local |

## Sorts and groups

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| sort.property | Sort by property ascending or descending; several sorts, drag for priority | pre-2020 | local |
| sort.logic | Sort logic: text A–Z, number, date, options in their own order, checkbox | pre-2020 | local |
| sort.manual | Manual order when unsorted | pre-2020 | local |
| sort.save | Save sort for all or keep it yours | 2022-03 | local |
| group.any-view | Group table, list, gallery, timeline, board, with toggles | 2021-10 | local |
| group.by-type | Group by select, multi-select, status (option or group), person, relation, checkbox, created by, edited by, formula | 2021-10 | local |
| group.by-date | Group dates: relative, day, week, month, year | 2021-10 | local |
| group.by-text | Group text: exact or first letter | 2021-10 | local |
| group.by-number | Group numbers in ranges: from, to, step | 2021-10 | local |
| group.sort | Group order: manual, ascending, descending | 2021-10 | local |
| group.hide | Hide or show groups, hide empty groups | 2021-10 | local |
| group.new | Add a group (new option) from the view | pre-2020 | local |
| group.toggle-all | Open or close all groups (cmd/ctrl+alt+T) | 2022-08 | local |

## Sub-items, dependencies, sprints

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| sub.enable | Sub-items on/off; choose parent and sub-item relation | 2022-12 | local |
| sub.display | Sub-items shown: nested with toggle, parents only with count, flat list; on cards as property | 2022-12 | local |
| sub.add | Add sub-item under a row; drag to nest | 2022-12 | local |
| sub.toggle-column | Choose the column that shows the arrow | 2025? | local |
| sub.duplicate-delete | Duplicate, move and delete include sub-items | 2022-12 | local |
| dep.enable | Dependencies: blocked by and blocking | 2022-12 | local |
| dep.shift | Date shift: only on overlap, keep gap, never | 2023-08 | local |
| dep.weekends | Avoid weekends when shifting | 2023-08 | local |
| sprint.enable | Sprints on a task database: sprint board (current, planning, backlog) and sprints database | 2023-05 | local |
| sprint.settings | Sprint length 1–8 weeks, start day, unfinished tasks to next, backlog or stay, automatic completion | 2023-05 | local |
| sprint.complete | Complete sprint | 2023-05 | local |

## Database templates

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| tmpl.create | Templates per database: title, property values, content, sub-pages, icon, cover | pre-2020 | local |
| tmpl.default | Default template for all views or one view | 2022-08 | local |
| tmpl.repeat | Repeat daily, weekly, monthly, yearly: interval, days, start, time | 2022-11 | local |
| tmpl.manage | Edit, duplicate, delete, reorder† templates | pre-2020 | local |
| tmpl.dynamic | @today, @now, @me in text, title and properties | 2021-09 | local |
| tmpl.nested | Databases inside templates with own templates, up to three levels | ? | local |
| tmpl.linked-filter | Linked views in a template filtered by the new page | 2020-05 | local |

## Template gallery

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| tgal.starter | Built-in starter templates in the app | pre-2020 | local |
| tgal.gallery | Public gallery with 20,000+ templates, browse in app | 2021-11 | hosted |
| tgal.duplicate | Duplicate a public page or template into own workspace | pre-2020 | hosted |
| tgal.sell | Sell templates, payments, reviews, statistics | 2024-10 | hosted |

## Formulas: editor and language

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| formula.editor | Formula editor with list of properties, built-ins, functions, help with examples, error messages | 2023-09 | local |
| formula.multiline | Line breaks, indents and comments /* */ in formulas† | 2023-09 | local |
| formula.preview | Live result preview for a chosen row, show result type | 2023-09 | local |
| formula.dot | Dot style calls: value.fn() besides fn(value) | 2023-09 | local |
| formula.rich-output | Results may be text with style, date, person, page, lists, not only plain text | 2023-09 | local |
| formula.relation-access | Reach into linked pages: relation.map(current.prop("X")) | 2023-09 | local |
| formula.current-index | Names current and index inside list functions | 2023-09 | local |
| formula.prop | prop("Name") reads any property type: title, text, number, select, status, multi-select (list), checkbox, date, person, relation (list of pages), rollup, email, URL, phone, ID, created and edited fields | pre-2020 | local |
| formula.op-math | Operators + - * / % ^ and + for joining text | pre-2020 | local |
| formula.op-compare | Operators == != > >= < <= | pre-2020 | local |
| formula.op-logic | and, or, not (also && \|\| !) | pre-2020 | local |
| formula.op-ternary | condition ? a : b | pre-2020 | local |
| formula.const-bool | Constants true and false | pre-2020 | local |
| formula.lists | List values [1, 2, 3] | 2023-09 | local |
| formula.in-actions | Formulas inside automations and buttons, with "Trigger page" and "This page" and who clicked | 2024-10 | local |
| formula.format-result | Number format and bar/ring for formula results | 2022-08 | local |
| formula.ai | Write, fix, explain formula from plain words | 2025-09 | hosted |
| formula.type-error | Shows what is missing or what type is expected | 2023-09 | local |

## Formulas: functions

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| formula.fn.if | if(condition, a, b) | pre-2020 | local |
| formula.fn.ifs | ifs(cond1, v1, cond2, v2, …, else) | 2023-09 | local |
| formula.fn.empty | empty(value): 0, "" and [] count as empty | pre-2020 | local |
| formula.fn.length | length(text or list) | pre-2020 | local |
| formula.fn.substring | substring(text, start, end?) | 2023-09 | local |
| formula.fn.contains | contains(text, search) | pre-2020 | local |
| formula.fn.test | test(text, regex) | pre-2020 | local |
| formula.fn.match | match(text, regex) → list | 2023-09 | local |
| formula.fn.replace | replace(text, regex, new): first match | pre-2020 | local |
| formula.fn.replaceAll | replaceAll(text, regex, new) | pre-2020 | local |
| formula.fn.lower | lower(text) | 2023-09 | local |
| formula.fn.upper | upper(text) | 2023-09 | local |
| formula.fn.trim | trim(text) | ? | local |
| formula.fn.repeat | repeat(text, n) | 2023-09 | local |
| formula.fn.link | link(label, url) | 2023-09 | local |
| formula.fn.style | style(text, …): b, u, i, c, s; gray, brown, orange, yellow, green, blue, purple, pink, red and the same with _background | 2023-09 | local |
| formula.fn.unstyle | unstyle(text, styles?) | 2023-09 | local |
| formula.fn.format | format(value) → text | pre-2020 | local |
| formula.fn.formatNumber | formatNumber(number, format, decimals?), e.g. "usd", 0 | ? | local |
| formula.fn.add | add(a, b) | pre-2020 | local |
| formula.fn.subtract | subtract(a, b) | pre-2020 | local |
| formula.fn.multiply | multiply(a, b) | pre-2020 | local |
| formula.fn.divide | divide(a, b) | pre-2020 | local |
| formula.fn.mod | mod(a, b) | pre-2020 | local |
| formula.fn.pow | pow(base, exponent) | pre-2020 | local |
| formula.fn.min | min(numbers or list) | pre-2020 | local |
| formula.fn.max | max(numbers or list) | pre-2020 | local |
| formula.fn.sum | sum(numbers or lists) | 2023-09 | local |
| formula.fn.median | median(numbers or lists) | 2024-04 | local |
| formula.fn.mean | mean(numbers or lists) | 2024-04 | local |
| formula.fn.abs | abs(n) | pre-2020 | local |
| formula.fn.round | round(n, decimals?), decimals may be negative | pre-2020 | local |
| formula.fn.ceil | ceil(n) | pre-2020 | local |
| formula.fn.floor | floor(n) | pre-2020 | local |
| formula.fn.sqrt | sqrt(n) | pre-2020 | local |
| formula.fn.cbrt | cbrt(n) | pre-2020 | local |
| formula.fn.exp | exp(n) | pre-2020 | local |
| formula.fn.ln | ln(n) | pre-2020 | local |
| formula.fn.log10 | log10(n) | pre-2020 | local |
| formula.fn.log2 | log2(n) | pre-2020 | local |
| formula.fn.sign | sign(n) → 1, 0, -1 | pre-2020 | local |
| formula.fn.pi | pi() | pre-2020 | local |
| formula.fn.e | e() | pre-2020 | local |
| formula.fn.toNumber | toNumber(text, date, checkbox) | pre-2020 | local |
| formula.fn.now | now() | pre-2020 | local |
| formula.fn.today | today() | 2024-04 | local |
| formula.fn.minute | minute(date) 0–59 | pre-2020 | local |
| formula.fn.hour | hour(date) 0–23 | pre-2020 | local |
| formula.fn.day | day(date) weekday 1 Monday – 7 Sunday | pre-2020 | local |
| formula.fn.date | date(date) day of month 1–31 | pre-2020 | local |
| formula.fn.week | week(date) ISO week 1–53 | 2023-09 | local |
| formula.fn.month | month(date) 1–12 | pre-2020 | local |
| formula.fn.year | year(date) | pre-2020 | local |
| formula.fn.dateAdd | dateAdd(date, n, unit); units years, quarters, months, weeks, days, hours, minutes | pre-2020 | local |
| formula.fn.dateSubtract | dateSubtract(date, n, unit) | pre-2020 | local |
| formula.fn.dateBetween | dateBetween(a, b, unit) | pre-2020 | local |
| formula.fn.dateRange | dateRange(start, end) | 2023-09 | local |
| formula.fn.dateStart | dateStart(range) (was start) | pre-2020 | local |
| formula.fn.dateEnd | dateEnd(range) (was end) | pre-2020 | local |
| formula.fn.timestamp | timestamp(date) → milliseconds | pre-2020 | local |
| formula.fn.fromTimestamp | fromTimestamp(ms) | pre-2020 | local |
| formula.fn.formatDate | formatDate(date, pattern): YYYY, MM, MMMM, DD, D, h, mm, A … | pre-2020 | local |
| formula.fn.parseDate | parseDate(ISO text) | 2023-09 | local |
| formula.fn.name | name(person) | 2023-09 | local |
| formula.fn.email | email(person) | 2023-09 | local |
| formula.fn.at | at(list, index) | 2023-09 | local |
| formula.fn.first | first(list) | 2023-09 | local |
| formula.fn.last | last(list) | 2023-09 | local |
| formula.fn.slice | slice(list, start, end?) | pre-2020 | local |
| formula.fn.concat | concat(lists…) | pre-2020 | local |
| formula.fn.sort | sort(list, by?†) | 2023-09 | local |
| formula.fn.reverse | reverse(list) | 2023-09 | local |
| formula.fn.join | join(list, separator) | pre-2020 | local |
| formula.fn.split | split(text, separator) | 2023-09 | local |
| formula.fn.unique | unique(list) | 2023-09 | local |
| formula.fn.includes | includes(list, value) | 2023-09 | local |
| formula.fn.find | find(list, condition) | 2023-09 | local |
| formula.fn.findIndex | findIndex(list, condition) | 2023-09 | local |
| formula.fn.filter | filter(list, condition) | 2023-09 | local |
| formula.fn.some | some(list, condition) | 2023-09 | local |
| formula.fn.every | every(list, condition) | 2023-09 | local |
| formula.fn.map | map(list, expression) | 2023-09 | local |
| formula.fn.flat | flat(list of lists) | 2023-09 | local |
| formula.fn.id | id(page?) | pre-2020 | local |
| formula.fn.equal | equal(a, b) | pre-2020 | local |
| formula.fn.unequal | unequal(a, b) | pre-2020 | local |
| formula.fn.let | let(name, value, expression) | 2023-09 | local |
| formula.fn.lets | lets(a, va, b, vb, …, expression) | 2023-09 | local |

## Automations

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| auto.create | Automations per database: name, several triggers, several actions, whole database or one view | 2023-09 | local |
| auto.any-all | Run when any trigger or when all triggers happen (within three seconds) | 2024? | local |
| auto.trigger.page-added | Trigger: page added | 2023-09 | local |
| auto.trigger.property-edited | Trigger: any property edited, or a chosen one edited | 2023-09 | local |
| auto.trigger.property-value | Trigger: property is set to, contains, starts with and similar conditions (name, text, number, select, status, multi-select, person, relation, checkbox, date†) | 2024? | local |
| auto.trigger.schedule | Trigger: every day, week, month, year†, with time, start and end date, time zone | 2025-02 | local |
| auto.action.edit-property | Action: edit property of the page; add, remove or replace single values | 2023-09 | local |
| auto.action.add-page | Action: add page to a database, with values and template | 2023-09 | local |
| auto.action.edit-pages | Action: edit pages in a database, all or by filter or variable | 2023-09 | local |
| auto.action.archive-pages | Action: archive pages | 2026-03 | local |
| auto.action.notify | Action: send app notification to people or a person property | 2024-04 | people |
| auto.action.mail | Action: send mail from own Gmail: to, cc, bcc, subject, message, sender name, reply-to | 2024-10 | account |
| auto.action.webhook | Action: POST to a web address with own headers and chosen properties, up to five | 2024-12 | local |
| auto.action.slack | Action: Slack message to channel | 2023-09 | account |
| auto.action.variables | Action: define variables from mentions and formulas for later actions | 2024-10 | local |
| auto.action.confetti | Confetti effect | 2026-01 | local |
| auto.mentions | @ mentions and formulas in action fields: trigger page, its properties, now, today, who triggered | 2024-10 | local |
| auto.manage | Edit, duplicate, delete, pause and resume an automation | 2023-09 | local |
| auto.errors | Error hints, pause on error, notice | 2025-02 | local |

## Buttons

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| btn.page | Button on a page: name, icon, colour | 2023-03 | local |
| btn.db | Button as database property | 2024-02 | local |
| btn.action.insert | Insert blocks above, below, at top or bottom of the page | 2023-03 | local |
| btn.action.add-page | Add page to a database with values and template | 2023-03 | local |
| btn.action.edit-pages | Edit pages in a database, with filter | 2023-03 | local |
| btn.action.edit-this | Edit properties of this page (database button) | 2024-02 | local |
| btn.action.confirm | Show confirmation with own text and button labels | 2023? | local |
| btn.action.open | Open page (existing or just made) or web address | 2023? | local |
| btn.action.notify | Send notification | 2024-12 | people |
| btn.action.mail | Send mail through Gmail | 2024-12 | account |
| btn.action.webhook | Send webhook | 2024-12 | local |
| btn.action.slack | Send Slack message | 2025-05 | account |
| btn.action.variables | Define variables | 2024-10 | local |
| btn.multi-step | Several actions in order, reorder, delete | 2023-03 | local |
| btn.trigger-automation | A button's change may start database automations | 2024? | local |

## Forms

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| form.create | Form from blank or from an existing database; questions tied to properties | 2024-10 | local |
| form.header | Title, description, icon, cover | 2024-10 | local |
| form.questions | Question types: text (short, long), number, select, multi-select, status†, date, checkbox, person, files, URL, email, phone, relation, place† | 2024-10 | local |
| form.question-options | Question: required, description, list or dropdown, most answers allowed, synced or own name, duplicate, delete, reorder | 2024-10 | local |
| form.conditional | Follow-up questions depend on earlier answers | 2025-03 | local |
| form.submit-screen | Submit button text and colour, thank-you title and text, "submit another"† | 2024-10 | local |
| form.preview | Preview | 2024-10 | local |
| form.share-web | Anyone on the web with the link can answer | 2024-10 | hosted |
| form.share-workspace | Members answer; set what they may do with their answer (none, view, comment, edit, full) | 2025-02 | people |
| form.close | Close form to new answers | 2024-10 | hosted |
| form.anonymous | Anonymous answers on/off | 2024-10 | people |
| form.branding | Hide the Notion logo | 2024-10 | hosted |
| form.email-copy | Mail to you for each answer, copy to person | 2024-10 | hosted |
| form.responses | Answers land as rows in a Responses table, can be filtered, charted | 2024-10 | local |
| form.automations | Automations on new answers | 2024-10 | local |
| form.embed | Embed form in other sites | 2024-10 | hosted |
| form.ai | Agent builds a form | 2025-12 | hosted |

## Charts

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| chart.vbar | Vertical bar chart | 2024-08 | local |
| chart.hbar | Horizontal bar chart | 2024-08 | local |
| chart.line | Line chart | 2024-08 | local |
| chart.donut | Donut chart | 2024-08 | local |
| chart.number | Number chart (one big value), title on/off | 2025? | local |
| chart.x | X axis: property, date steps, sort (manual, X up/down, Y up/down), visible groups, omit zero values | 2024-08 | local |
| chart.y | Y axis: count or property with an aggregate (sum, average, median, min, max, range, unique …), min and max of axis | 2024-08 | local |
| chart.group-by | Second grouping: stacked, side by side, 100 percent | 2024-08 | local |
| chart.cumulative | Cumulative values | 2024-08 | local |
| chart.color | Palettes: auto, colorful, gray, blue, yellow, green, purple, teal, orange, pink, red; colour by value | 2024-08 | local |
| chart.height | Height small, medium, large, extra large | 2024-08 | local |
| chart.grid | Grid lines none, horizontal, vertical, both | 2024-08 | local |
| chart.axis-names | Axis names none, X, Y, both | 2024-08 | local |
| chart.labels | Data labels; donut: none, value, name, both; value in the centre | 2024-08 | local |
| chart.line-style | Smooth line, gradient area | 2024-08 | local |
| chart.legend | Legend off, bottom, side; click hides a group | 2024-08 | local |
| chart.reference-line | Reference lines: value, label, colour, solid or dashed | 2025? | local |
| chart.caption | Caption | 2025? | local |
| chart.drilldown | Click a part to see its rows; save as a view | 2025-03 | local |
| chart.export | Copy PNG, save PNG or SVG, choose background | 2024? | local |
| chart.limits | Up to 200 groups and 50 sub-groups | 2024-08 | local |

## Search

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| search.quick | Search window (cmd/ctrl+P or K) with recent pages, over titles and content | pre-2020 | local |
| search.sort | Sort: best match, last edited newest/oldest, created newest/oldest | 2020-01 | local |
| search.filter | Filters: title only, created by, teamspace, in page, date (today, 7 days, 30 days, range; created or edited) | 2020-01 | local |
| search.archived | Filter content status: include archived | 2026-03 | local |
| search.exact | "Exact phrase" in quotes | 2022-08 | local |
| search.preview | Preview of result, marks for popular and verified | 2023-12 | local |
| search.open-options | Open result in new tab or window; copy its link | pre-2020 | local |
| search.cjk | Chinese, Japanese, Korean search | 2020-01 | local |
| search.pdf | Text inside uploaded PDFs is found | 2025-05 | local |
| search.command | Global search window from any app by hotkey, tray or menu bar | 2023-11 | local |
| search.connected-apps | Search across connected apps (Slack, Drive, GitHub, Jira, Gmail, Teams, SharePoint, OneDrive, Linear, Box, Salesforce, Asana, Zendesk, calendars) | 2025-05 | hosted |
| search.ai | Ask a question, answer with sources | 2023-11 | hosted |
| search.voice | Search and ask by voice on phone† | 2026-04 | hosted |

## Import

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| import.markdown | Text and Markdown (.txt, .md), many files | pre-2020 | local |
| import.word | Word (.docx), many files | pre-2020 | local |
| import.html | HTML with images | pre-2020 | local |
| import.csv | CSV as new database or into an existing one, column to property mapping | pre-2020 | local |
| import.pdf | PDF to page, many files | 2024-04 | local |
| import.zip | ZIP: docx, csv, txt, md, html, xlsx/xls, tsv/dsv, ods, epub, opml, keeps folders | 2023-09 | local |
| import.gdocs | Google Docs | 2024-04 | account |
| import.evernote | Evernote notebooks (by account) | pre-2020 | account |
| import.trello | Trello boards | pre-2020 | account |
| import.asana | Asana projects | 2023-05 | account |
| import.monday | Monday.com boards | 2024-02 | account |
| import.confluence | Confluence by ZIP (local), API, or link | 2020-12 | local |
| import.granola | Granola meeting notes | 2026? | account |
| import.jira | Jira projects | 2023? | account |
| import.others | Guides for Quip, Dropbox Paper, WorkFlowy, Hackpad, Excel through files | pre-2020 | local |
| import.progress | Import progress and result list | 2025? | local |
| import.open-md | Open .md, .markdown, .mdown, .mkdn, .mkd, .rmd files from the system as read-only preview, up to ten; be the default app | 2026? | local |

## Export and backup

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| export.pdf | PDF: paper size, scale 11–199 %, everything or no files/images, include sub-pages, comments | pre-2020 | local |
| export.html | HTML with sub-pages in folders, comments, files | pre-2020 | local |
| export.markdown | Markdown & CSV with sub-pages in folders, files; callouts as HTML | pre-2020 | local |
| export.options | Options: include databases (current view or default view), include content, include sub-pages, create folders for sub-pages, comments | pre-2020 | local |
| export.view-filter | Export only what the filtered view shows | 2022-04 | local |
| export.workspace | Export the whole workspace (HTML, Markdown, CSV) with index.html, private pages by choice | pre-2020 | local |
| export.members | Member list as CSV | 2020-01 | admin |
| export.chart-image | Chart as PNG or SVG (see charts) | 2024? | local |
| export.scheduled-api | Start exports by admin API | 2026? | admin |
| backup.snapshots | Server backups, support restores up to 30 days back | pre-2020 | hosted |

## Keyboard shortcuts (cmd = Mac, ctrl = Windows/Linux)

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| key.find | cmd/ctrl+F: find in page | pre-2020 | local |
| key.search | cmd/ctrl+P, or cmd/ctrl+K with nothing selected: search | pre-2020 | local |
| key.copy-page-link | cmd/ctrl+L: copy page link | pre-2020 | local |
| key.back | cmd/ctrl+[ : back | pre-2020 | local |
| key.forward | cmd/ctrl+] : forward | pre-2020 | local |
| key.peek-prev | ctrl+shift+K (Mac), ctrl+K (Windows): previous row in peek | 2022-01 | local |
| key.peek-next | ctrl+shift+J (Mac), ctrl+J (Windows): next row in peek | 2022-01 | local |
| key.dark-mode | cmd/ctrl+shift+L: dark/light | pre-2020 | local |
| key.sidebar | cmd/ctrl+\ : sidebar | pre-2020 | local |
| key.new-page | cmd/ctrl+N: new page | pre-2020 | local |
| key.new-window | cmd/ctrl+shift+N: new window | pre-2020 | local |
| key.open-new-window | option+shift+click: open page in new window | ? | local |
| key.open-new-tab | cmd/ctrl+click: open in new tab | 2022-12 | local |
| key.new-tab | cmd/ctrl+T: new tab | 2022-12 | local |
| key.close-tab | cmd/ctrl+W: close tab† | 2022-12 | local |
| key.reopen-tab | cmd/ctrl+shift+T: reopen closed tab | ? | local |
| key.switch-tab | ctrl+tab, ctrl+shift+tab: next and previous tab† | 2022-12 | local |
| key.workspace-number | ctrl+shift+number (Mac), alt+shift+number: go to workspace | 2022-12 | local |
| key.workspace-prev-next | ctrl+shift+[ or ] (Mac), alt+shift+[ or ]: previous, next workspace | 2026? | local |
| key.os-emoji | ctrl+cmd+space (Mac), win+. or win+; : system emoji picker | pre-2020 | local |
| key.enter | Enter: new block | pre-2020 | local |
| key.shift-enter | shift+Enter: line break; in list view new row under | pre-2020 | local |
| key.comment | cmd/ctrl+shift+M: comment | pre-2020 | local |
| key.bold | cmd/ctrl+B | pre-2020 | local |
| key.italic | cmd/ctrl+I | pre-2020 | local |
| key.underline | cmd/ctrl+U | 2020-06 | local |
| key.strike | cmd/ctrl+shift+S (also shift+X) | 2022-09 | local |
| key.link | cmd/ctrl+K with text selected: link | pre-2020 | local |
| key.inline-code | cmd/ctrl+E: inline code | pre-2020 | local |
| key.equation | cmd/ctrl+shift+E: inline equation | 2020-06 | local |
| key.tab | Tab: nest | pre-2020 | local |
| key.shift-tab | shift+Tab: un-nest | pre-2020 | local |
| key.block-0 | cmd+option+0 / ctrl+shift+0: text | pre-2020 | local |
| key.block-1 | …+1: heading 1 | pre-2020 | local |
| key.block-2 | …+2: heading 2 | pre-2020 | local |
| key.block-3 | …+3: heading 3 | pre-2020 | local |
| key.block-4 | …+4: to-do | pre-2020 | local |
| key.block-5 | …+5: bulleted list | pre-2020 | local |
| key.block-6 | …+6: numbered list | pre-2020 | local |
| key.block-7 | …+7: toggle | pre-2020 | local |
| key.block-8 | …+8: code block | pre-2020 | local |
| key.block-9 | …+9: page, or turn the line into a page | pre-2020 | local |
| key.zoom-in | cmd/ctrl++ : zoom in | pre-2020 | local |
| key.zoom-out | cmd/ctrl+- : zoom out | pre-2020 | local |
| key.zoom-reset | cmd/ctrl+0: 100 percent | 2020-01 | local |
| key.parent-page | cmd/ctrl+shift+U: up to parent page | pre-2020 | local |
| key.fill-right | cmd/ctrl+R in selected cells: fill right | 2022-08 | local |
| key.fill-down | cmd/ctrl+D in selected cells: fill down | 2022-08 | local |
| key.alt-drag | option/alt+drag: duplicate | pre-2020 | local |
| key.esc | Esc: select block, clear selection, close menu | pre-2020 | local |
| key.select-block | cmd/ctrl+A once: block, again: whole page | pre-2020 | local |
| key.space | Space on selected image: full screen; on an empty line: AI | pre-2020 | local |
| key.arrows | Arrows: select another block | pre-2020 | local |
| key.shift-arrows | shift+up/down: extend selection | pre-2020 | local |
| key.toggle-select | cmd+shift+click (Mac), alt+shift+click: add or remove a block | pre-2020 | local |
| key.shift-click | shift+click: select range | pre-2020 | local |
| key.delete | Backspace/Delete: delete selected blocks | pre-2020 | local |
| key.duplicate | cmd/ctrl+D: duplicate selected blocks | pre-2020 | local |
| key.edit-selected | Enter: edit text of selected block, open selected page | pre-2020 | local |
| key.block-menu | cmd/ctrl+/ : menu for blocks, rows or cards: type, colour, edit, move, duplicate | pre-2020 | local |
| key.move-block | cmd/ctrl+shift+arrows: move block | pre-2020 | local |
| key.toggle-all | cmd/ctrl+option/alt+T: open/close all toggles and groups | 2022-08 | local |
| key.last-color | cmd/ctrl+shift+H: last colour | pre-2020 | local |
| key.modify | cmd/ctrl+Enter: open page, check to-do, open toggle, full screen | pre-2020 | local |
| key.copy-block-link | alt/option+shift+L: copy link to block | 2022-10 | local |
| key.present | cmd+option+P, ctrl+alt+P: present | 2026-03 | local |
| key.ai | cmd/ctrl+shift+J: global AI window; cmd/ctrl+J: AI on selection† | 2024-07 | hosted |
| key.command-search | cmd/ctrl+shift+K: global search window (can be changed) | 2023-11 | local |
| key.undo | cmd/ctrl+Z, cmd/ctrl+shift+Z: undo, redo | pre-2020 | local |
| key.move-to | cmd/ctrl+shift+P: move to† | pre-2020 | local |
| key.refresh | cmd/ctrl+R: reload app | pre-2020 | local |
| key.search-copy | In the global search: cmd+L or cmd+shift+C copies link of result | 2023-11 | local |
| key.nav-ui | Tab and Enter through interface buttons | 2021-08 | local |

## Notifications and reminders

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| notif.inbox | Inbox grouped by page and thread, lock open | 2020-03 | local |
| notif.inbox-filter | Filter: unread and read, unread, archived, all updates; by type (access, discussions, mentions, automations and runs, updates, workspace) | 2023-04 | local |
| notif.inbox-actions | Mark read/unread, archive one, all, or only read ones; reply in place | 2020-03 | local |
| notif.reminders | Reminder notices in inbox, desktop and phone | pre-2020 | local |
| notif.desktop | Desktop notifications and app badge | pre-2020 | local |
| notif.push | Phone notifications with reply, archive, mark read | 2024-02 | account |
| notif.email | Mail notifications, always send option, digests | 2020-06 | hosted |
| notif.page-follow | Notify me per page: all comments, replies and mentions; database page: all updates, important updates | pre-2020 | people |
| notif.slack | Notices in Slack | 2023-04 | account |
| notif.teams | Notices in Microsoft Teams | 2026-10 | account |
| notif.meeting-detect | Notice that offers notes when a call starts | 2025-05 | local |
| notif.verification | Reminder when verification expires | 2023-04 | local |

## AI writing and chat

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| ai.space | Space on an empty line: ask AI to write | 2023-02 | hosted |
| ai.selection | Ask AI on selected text: improve, fix spelling and grammar, shorter, longer, change tone, simpler, explain, translate, own instruction | 2023-02 | hosted |
| ai.page-actions | On the page: summarise, find action items, brainstorm, outline, draft, table, diagram, flowchart | 2023-02 | hosted |
| ai.result-actions | Accept, insert below, replace, try again, discard, continue | 2023-02 | hosted |
| ai.saved-prompts | Favourite prompts | 2023-08 | hosted |
| ai.style | Write in own style by example | 2024-09 | hosted |
| ai.chat | Chat in side panel, floating window or full page | 2023-11 | hosted |
| ai.chat-context | Chat context: current page, selected blocks, @ pages, people, dates, databases, chosen sources, web on/off | 2024-06 | hosted |
| ai.chat-files | Attach files: PDF, images, CSV, XLSX, DOCX, PPTX, ZIP | 2024-09 | hosted |
| ai.chat-files-out | Make files to download: XLSX, PPTX, DOCX, PDF | 2026-07 | hosted |
| ai.chat-history | History with search, rename, icon, pin, delete, unread dot | 2024-06 | hosted |
| ai.chat-share | Share chat as read-only link | 2026-04 | hosted |
| ai.citations | Sources under answers, click to the block | 2024-06 | hosted |
| ai.model-picker | Choose model or Auto, effort level, compare speed, intelligence, cost; pin models | 2025-05 | hosted |
| ai.own-subscription | Use own ChatGPT plan, or own key (Enterprise test) | 2026-10 | hosted |
| ai.voice-input | Dictate prompts on desktop and phone | 2026-04 | local |
| ai.research | Research mode: long report from workspace, apps, web | 2025-05 | hosted |
| ai.plan-mode | Plan mode: questions and a plan before large changes | 2026-05 | hosted |
| ai.edit-pages | Agent makes and edits pages, also hundreds at once | 2025-09 | hosted |
| ai.edit-databases | Agent makes and edits databases, properties, views, forms, charts, templates | 2025-09 | hosted |
| ai.edit-inline | Agent edits selected text in place | 2026-04 | hosted |
| ai.query-db | Questions over databases, answers as tables and charts | 2025-07 | hosted |
| ai.comments-history | Agent reads comments and version history | 2025-11 | hosted |
| ai.undo | Undo what the agent did | 2025-09 | hosted |
| ai.instructions | Own instructions page, several, templates | 2025-09 | hosted |
| ai.memory | Memories: list, edit, delete, off switch; shared with MCP tools | 2026-10 | hosted |
| ai.personalize | Name, face, accessories of the agent | 2025-09 | local |
| ai.skills | Skills: pages with reusable instructions; run from selection, / in chat, block menu, or by themselves; library; download to other agents | 2026-03 | hosted |
| ai.routines | Routines: agent work on a schedule | 2026? | hosted |
| ai.browser | Agent uses web browser and own computer (code, files) | 2026-10 | hosted |
| ai.image | Images from chat | 2026-03 | hosted |
| ai.connectors | Sources: Slack, Google Drive, GitHub, Jira, Confluence, Teams, SharePoint, OneDrive, Outlook, Gmail, Google Calendar, Linear, Asana, Salesforce, Box, Zendesk, Discord† | 2024-06 | hosted |
| ai.mcp-client | Connect outside tools by MCP (150+ ready, or own address) | 2026-09 | hosted |
| ai.inbox-agent | Agent sorts and clears the inbox | 2026-09 | hosted |
| ai.mail-calendar | Agent reads, drafts, sends mail; finds time, books, changes events | 2026-04 | hosted |
| ai.help | Asks about how the app works | 2024-09 | hosted |
| ai.feedback | Thumbs up/down | 2023-11 | hosted |
| ai.off | Turn AI off | 2023-02 | local |

## Custom and external agents

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| agent.custom | Custom agents: name, instructions, sources, tools, model | 2026-02 | hosted |
| agent.trigger-schedule | Trigger: every day, week, month, year at a time | 2026-02 | hosted |
| agent.trigger-app | Trigger: comment added, page added to database, property updated, page removed, meeting notes finished, agent mentioned; with filters | 2026-02 | hosted |
| agent.trigger-slack | Trigger: Slack message, reaction, mention, keywords | 2026-02 | hosted |
| agent.trigger-mail-calendar | Trigger: mail and calendar events | 2026-02 | hosted |
| agent.approval | Ask before acting, or run by itself, "Review for me" | 2026-10 | hosted |
| agent.log | Log of runs, undo by version history | 2026-02 | hosted |
| agent.duplicate | Duplicate agent; templates; build by description | 2026-07 | hosted |
| agent.subagents | Agent hands work to other agents | 2026-09 | hosted |
| agent.share | Share agents with levels; agent directory | 2026-05 | people |
| agent.external | Outside agents (Claude, Cursor, Codex) get tasks from a board and mentions | 2026-07 | hosted |
| agent.sdk | Use agents in other apps by SDK | 2026-09 | hosted |
| agent.credits | Credits, limits, usage view | 2026-05 | hosted |

## Meeting notes

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| meet.block | /meet block or own meeting page | 2025-05 | local |
| meet.record | Record microphone and system sound; pause, resume, stop; stops when the call ends | 2025-05 | local |
| meet.transcribe | Live transcript with a new line at each speaker change, 20+ languages | 2025-05 | local |
| meet.summary | Summary with action items from transcript and own notes | 2025-05 | hosted |
| meet.citations | Summary points link to the place in the transcript | 2025-11 | hosted |
| meet.speakers | Speaker names (own microphone vs others, calendar name, Zoom, Google Meet add-on) | 2026-07 | local |
| meet.instructions | Summary kinds: auto, sales, standup, team, own instructions, default, retry | 2026-03 | hosted |
| meet.upload | Transcribe audio file (AAC, M4A, MP3, WAV) | 2026-07 | local |
| meet.save-audio | Keep audio on the device, download it | 2026? | local |
| meet.consent | Consent text to copy, spoken message, play by itself | 2026-03 | local |
| meet.skills | Buttons: catch me up, suggest questions, recap decisions, more detail, make tasks, finish my action items | 2026? | hosted |
| meet.database | Default meetings database, Filed in menu, keep a series in one place; title, date, attendees | 2025-11 | local |
| meet.tab | Meetings tab: upcoming events, history, search, filter, group | 2025-11 | local |
| meet.calendar-link | Notes linked with calendar event, join and transcribe | 2025-05 | account |
| meet.auto-start | Start by itself from calendar | 2026-12 | account |
| meet.share | Share with event participants | 2025? | people |
| meet.mobile | Record on phone, also with locked screen | 2026-01 | local |
| meet.agent-after | Agent runs after the meeting | 2026-07 | hosted |

## Calendar (Notion Calendar app)

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| cal.accounts | Google, iCloud, Outlook/365 calendars together; several accounts | 2024-01 | account |
| cal.db | Show up to 20 databases with dates as calendars, edit both ways, make and finish tasks | 2024-01 | local |
| cal.views | Day, week, month, own number of days; weekends, declined events, week numbers, all-day row, density | 2024-01 | local |
| cal.agenda | Agenda and list views, day views 1–3 on phone | 2024-01 | local |
| cal.events | Create, edit, move, stretch, delete, many at once; repeat; location; description; colour; reminders | 2024-01 | local |
| cal.event-types | Event, focus time, out of office, birthday | 2024-06 | account |
| cal.participants | Participants, optional, rooms, RSVP with note, mail participants | 2024-01 | people |
| cal.conferencing | Zoom, Google Meet, Teams and others, default per calendar | 2024-01 | account |
| cal.link-pages | Attach pages or notes to an event | 2024-01 | local |
| cal.scheduling | Scheduling links: one-off, repeating, avoid conflicts, expiry, booking window, reschedule, cancel | 2024-01 | hosted |
| cal.blocking | Block time on another calendar, one event or all, with or without details | 2024-01 | account |
| cal.timezones | Several time zones with names, travel to a zone | 2024-01 | local |
| cal.menu-bar | Next event in menu bar, join by hotkey, which events count | 2024-01 | local |
| cal.command-menu | Command menu (cmd/ctrl+K), shortcut list with ?; known keys: S scheduling, T today, O open database, Z time zone | 2024-01 | local |
| cal.widgets | Phone home and lock screen widgets | 2024-01 | local |
| cal.settings | Theme, language, time format, week start, start with system, notice time and sound | 2024-01 | local |
| cal.manage-colors | Hide, colour, order, default calendar | 2024-01 | local |

## Mail (Notion Mail app; search results say it closed on 22 September 2026)

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| mail.client | Gmail client on web, desktop, iPhone | 2025-04 | account |
| mail.auto-label | AI labels incoming mail by own description | 2025-04 | hosted |
| mail.views | Own views with groups, filters, properties | 2025-04 | account |
| mail.snippets | Snippets with attachments and scheduling links | 2025-04 | account |
| mail.editor | Block editor with / and AI drafts | 2025-04 | account |
| mail.schedule | /schedule puts free times in a mail | 2025-04 | hosted |
| mail.reminders | Reminders and shortcuts | 2025-04 | account |
| mail.multi-account | Several addresses | 2026-01 | account |
| mail.save-to-page | Save mail to a page or database | 2026-01 | account |
| mail.offline | Offline on phone | 2025-08 | account |

## Sites and publishing

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| site.publish | Publish page and sub-pages to the web, unpublish | pre-2020 | hosted |
| site.link-access | Anyone with the link: view, comment, edit | 2020-05 | hosted |
| site.expire | End date for a public link | 2022-10 | hosted |
| site.domain | notion.site name, own domain, home page | 2021-07 | hosted |
| site.slug | Own page address | 2024-10 | hosted |
| site.theme | Theme system, light, dark; favicon; share picture | 2024-06 | hosted |
| site.header | Header: breadcrumb, search, watermark, navigation links | 2024-06 | hosted |
| site.seo | Search engine indexing, title, description | 2023-12 | hosted |
| site.analytics | Google Analytics | 2024-06 | hosted |
| site.duplicate | Allow duplicate as template | pre-2020 | hosted |
| site.embed | Embed code for other sites | 2025? | hosted |
| site.manage | List of all public pages, forms, chats | 2023-12 | hosted |

## Sharing, people and permissions

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| share.invite | Invite people, groups, teamspace, guests to a page | pre-2020 | people |
| share.levels | Levels: full access, can edit, can edit content (database), can comment, can view, may create pages | 2022-02 | people |
| share.inherit | Sub-pages inherit, limit, widen, restore | 2020-11 | people |
| share.row-rules | Row access by person property | 2025-09 | people |
| share.presence | See who is on the page, jump to them, live typing | 2020-03 | people |
| share.roles | Owner, member, restricted member, guest, temporary member | pre-2020 | people |
| share.groups | Permission groups | pre-2020 | people |
| share.teamspaces | Teamspaces: open, closed, private; join, leave, archive, settings, defaults | 2022-08 | people |
| share.invite-link | Invite link, allowed mail domains | pre-2020 | people |
| share.directory | People directory and profiles with hover cards | 2026-01 | people |
| share.slack-contacts | Share with Slack contacts | 2023-08 | people |

## Desktop app

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| desk.apps | Mac (Apple Silicon and Intel) and Windows apps (exe, MSIX, Arm); no Linux app, browser only | pre-2020 | local |
| desk.tabs | Tabs: open, close, reorder, reopen, restore at start, hover preview | 2022-12 | local |
| desk.tab-pin | Pin tab | 2024-06 | local |
| desk.tab-groups | Tab groups | 2026? | local |
| desk.windows | Several windows | pre-2020 | local |
| desk.tray | Tray / menu bar icon | 2023-11 | local |
| desk.deep-links | Links open the app at the page or block | pre-2020 | local |
| desk.offline | Offline: read, make and edit pages without network, list of downloaded pages in Settings, sync and text merge later | 2025-08 | local |
| desk.offline-auto | Recent and favourite pages kept offline by themselves | 2025-08 | local |
| desk.file-association | Open Markdown files with the app | 2026? | local |

## Mobile and tablet

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| mob.apps | iPhone, iPad, Android phone and tablet apps | pre-2020 | account |
| mob.home | Home, chats, meetings, inbox by swipe; bottom bar with search and new page | 2026-05 | local |
| mob.toolbar | Toolbar over the keyboard: blocks, mention, comment, image, indent, colour, move, duplicate, delete, undo | 2021-07 | local |
| mob.widgets | Home screen widgets: page, favourites, recents, AI | 2020-11 | local |
| mob.quick-note | Android quick note widget and app icon shortcuts | 2021-03 | local |
| mob.share-sheet | Save web pages, photos, files from the system share sheet | pre-2020 | local |
| mob.shortcuts | iOS Shortcuts: create page, search, add text to page, open page; Siri; action button | 2021-09 | local |
| mob.spotlight | Pages in iPhone search | 2021-09 | local |
| mob.live-text | Text, links, QR codes in images (iOS) | 2022-10 | local |
| mob.swipe | Swipe and long-press actions in inbox | 2025-02 | local |
| mob.tablet | Tablet: sidebar, columns, keyboard shortcuts, drag, split view | 2020-04 | local |
| mob.agents-app | Separate Notion Agents app for iPhone | 2026-07 | hosted |
| mob.layouts | Phone: edit database views, filters, layouts | 2025-07 | local |

## Web clipper and browser

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| clip.extension | Clipper for Chrome and Safari (Firefox†): choose workspace, page or database, title, save text and pictures | pre-2020 | local |
| clip.url-prop | Adds URL property; new links database | pre-2020 | local |
| clip.recipes | Recipe sites: recipe first | 2022-10 | local |
| clip.mobile | Clip through share menu on phone | pre-2020 | local |
| clip.new-tab | Chrome new tab extension | ? | account |

## Integrations and developer tools

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| int.api | Public API: pages, blocks, databases, data sources, views, comments, files, search, users, templates, custom emoji | 2021-05 | hosted |
| int.api-markdown | Read and write pages as Markdown by API | 2026-03 | hosted |
| int.webhooks | Webhooks on page and database changes | 2025-03 | hosted |
| int.tokens | Internal connections, OAuth connections, personal access tokens, page access | 2021-05 | hosted |
| int.mcp-server | MCP server for outside AI tools: search, read, write pages, databases, comments, meeting notes, memories | 2025-08 | hosted |
| int.cli | Command line tool ntn | 2026-05 | hosted |
| int.workers | Workers: own code for sync, agent tools, webhook triggers | 2026-05 | hosted |
| int.synced-db | Synced databases: GitHub, Jira, GitLab, Asana, Salesforce and others, own properties beside | 2022-06 | hosted |
| int.slack | Slack: message to database, /notion create, /notion task, link previews | 2023-04 | account |
| int.github | GitHub: pull requests move tasks by ID, activity in comments | 2023-05 | account |
| int.jira | Jira two-way sync | 2024-07 | account |
| int.zapier | Zapier, Make, n8n, IFTTT and others | 2021-05 | hosted |
| int.gallery | Gallery of integrations; manage connected apps | 2022-03 | hosted |
| int.siri-ifttt | Voice assistants by IFTTT | 2021-06 | hosted |

## Account and security

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| acc.login | Login by email code, password, Google, Apple, Microsoft, passkey, SAML | pre-2020 | account |
| acc.2fa | Two-step verification by app, text message, backup codes | 2023-04 | account |
| acc.logout-all | Log out everywhere | 2020-09 | account |
| acc.emails | Several email addresses in one account | 2025? | account |
| acc.delete | Delete account | pre-2020 | account |
| acc.plans | Plans, payment, invoices, trials, student and startup offers | pre-2020 | hosted |
| acc.support-access | Allow support to see your account | 2021-01 | hosted |

## Company administration

| id | ability | first shipped | kind |
| --- | --- | --- | --- |
| adm.sso | SAML single sign-on, also required | pre-2020 | admin |
| adm.scim | SCIM accounts and groups | 2020-11 | admin |
| adm.audit-log | Audit log, export, stream to SIEM | 2022-08 | admin |
| adm.dlp | Data loss prevention partners | 2023-11 | admin |
| adm.domains | Domain verification, claim workspaces, managed users | 2022-08 | admin |
| adm.security-switches | Turn off export, public pages and forms, guests, moving pages out, webhooks | pre-2020 | admin |
| adm.org-console | Organisation console over many workspaces | 2025-03 | admin |
| adm.content-search | Content search, take over and restore pages | 2022-08 | admin |
| adm.retention | Own times for trash and deleted content | 2023? | admin |
| adm.legal-hold | Legal hold | 2025-07 | admin |
| adm.ip | Allowed IP addresses | 2025? | admin |
| adm.workspace-analytics | Workspace, search and AI statistics | 2023-02 | admin |
| adm.transfer | Hand over content of people who left | 2022-08 | admin |
| adm.ai-controls | AI models, credits, agent makers, consent, MCP limits | 2026-05 | admin |
| adm.connections | Allow or block connections | 2022-03 | admin |
| adm.sidebar-presets | Ready sidebar tabs for members | 2026? | admin |
| adm.residency | Data residency, HIPAA | 2025? | admin |
| adm.deploy | Mass install on Mac/Windows, Intune, VDI plug-in | ? | admin |

## Changelog coverage

156 entries read, 2020-01-09 to 2026-12-16. This is every entry in the site's release sitemap and on its 16 release index pages (page 17 onward is empty).

Not read:

- **Everything before 9 January 2020** (Notion 1.0 in 2016 to 2.6 in 2019). The site no longer serves those entries and no complete copy was found. Abilities from that time are listed from the help centre as "pre-2020", so none has an exact month.
- **Pictures and videos.** Only the picture in the 13 May 2025 entry was opened. Small changes shown only in other pictures or videos can be missing, most likely in 2023 to 2025. The 10 July 2025 entry points to a separate full list that was not opened.
- **Bug fix lines** in the entries were skipped on purpose.
- **2025 has fewer entries** (13) than the work Notion claims for that year ("90+ features"), so some 2025 changes were never written up there.
- **Notion Mail help pages** are gone from the site. Its rows come from the changelog and search results.
- **Notion Calendar shortcuts** are listed only inside that app. Only four keys are known from the help pages.
- **Help guides and Academy lessons** (tutorials) were not read. Billing, tax, partner and most company setup pages were read only as headings or not at all, so the last section is a summary.
- **Filter operator names, number formats, chart and view settings** come from the developer documentation. The app may use slightly different words.

| date | title |
| --- | --- |
| 2020-01-09 | January 9, 2020 |
| 2020-01-14 | Notion 2.7 🎊 |
| 2020-02-13 | February 13, 2020 |
| 2020-02-19 | February 19, 2020 |
| 2020-03-18 | Working from home 🏡 |
| 2020-04-07 | Better iPad app |
| 2020-05-13 | Faster mobile start up time |
| 2020-05-19 | Notion 2.8, now free for personal use 🤘 |
| 2020-05-28 | Database filters & emojis 🤓 |
| 2020-06-04 | June 4, 2020 |
| 2020-06-09 | Inline math 🧮 |
| 2020-06-23 | Underline |
| 2020-07-02 | July 2, 2020 |
| 2020-07-28 | Sign in with Apple 🍎 |
| 2020-08-10 | Notion in Korean 🇰🇷 🎊 |
| 2020-08-18 | Multi-account login 🏠 🏢 |
| 2020-09-02 | Bug bash 🐞 |
| 2020-09-17 | Notion 2.9, now with backlinks to connect your thoughts 💭 |
| 2020-09-29 | September 29, 2020 |
| 2020-10-15 | October 15, 2020 |
| 2020-11-11 | Notion 2.10, now with Timeline 🕗 |
| 2020-11-19 | SCIM + Bug Bash 🐛 |
| 2020-11-24 | iPhone widget 📱 |
| 2020-12-02 | Switch from Confluence 📘 |
| 2020-12-08 | API private beta 🙊 |
| 2021-01-27 | Better dark mode settings 🌘 |
| 2021-03-10 | Organize your shared pages 🧹 |
| 2021-03-23 | Android widget 📱 |
| 2021-04-21 | Notion is faster and more reliable 🐇 |
| 2021-04-29 | Safari web clipper ✂️ |
| 2021-05-13 | Start building with the API 👷🏻‍♀️👷🏾‍♂️ |
| 2021-06-29 | Notion 2.11, now with Synced Blocks 🔄 |
| 2021-07-14 | Better mobile apps & public pages 🌐 |
| 2021-07-27 | Notion for non-profits ❤️ |
| 2021-08-10 | SOC 2 compliance 🔒 |
| 2021-08-24 | Tactiq integration |
| 2021-09-08 | Acquiring Automate.io |
| 2021-09-21 | Notion 2.12, now with better comments 💬 |
| 2021-10-12 | Notion in Japanese 🇯🇵 |
| 2021-10-19 | Notion 2.13, now with database groups & sub-groups 🍱 |
| 2021-11-02 | Link previews 🔗 |
| 2021-11-16 | Notion 2.14, now with simple tables 🏓 |
| 2021-12-23 | Hack week 👩🏼‍💻👨🏿‍💻🧑🏽‍💻 |
| 2022-01-19 | Better text editing & copy/paste ⌨️ |
| 2022-02-08 | New database permissions 🔒 |
| 2022-02-15 | Notion in French 🇫🇷🎊 |
| 2022-03-03 | Connect your tools with the API 🧰 |
| 2022-03-15 | Notion 2.15, now with better databases |
| 2022-04-14 | Notion 2.16, now with faster databases |
| 2022-04-19 | Link previews for Figma, Dropbox & more |
| 2022-05-03 | Easier relation property setup |
| 2022-05-10 | New API, integrations & link previews |
| 2022-06-29 | Notion 2.17, now with Synced Databases, status property & more |
| 2022-07-20 | Faster mobile apps, database side peek & more |
| 2022-08-11 | Comment reactions, progress bars & more |
| 2022-08-25 | Easier database editing & more |
| 2022-08-29 | Notion 2.18, now with teamspaces |
| 2022-09-13 | More improvements to editing |
| 2022-10-12 | Public pages that automatically expire and more |
| 2022-10-27 | New connections to Box, Lucid, and more – bringing additional context and transparency to Notion |
| 2022-11-08 | Recurring tasks, meeting notes, and updates |
| 2022-11-17 | Notion AI + templates to build out your workspace |
| 2022-12-07 | Expanded Free Plan & new Business Plan |
| 2022-12-13 | Notion in German |
| 2022-12-15 | Notion 2.19, now with subtasks & dependencies |
| 2023-02-09 | Notion 2.20, now with page and workspace analytics |
| 2023-02-22 | Notion 2.21: Notion AI, for everyone |
| 2023-03-23 | Notion 2.22: Buttons to automate manual tasks |
| 2023-04-27 | Notion 2.23: Slack integration 2.0 + wiki page verification |
| 2023-04-28 | Notion in Spanish and Portuguese |
| 2023-05-31 | Notion 2.30: Project Management |
| 2023-08-08 | Notion 2.32: new features for project management, AI, and more |
| 2023-09-22 | Notion 2.33: Automate workflows |
| 2023-11-07 | Notion 2.34: new enterprise features and languages |
| 2023-11-14 | Notion 2.35: Introducing Q&A by Notion AI (now in beta) |
| 2023-12-20 | Notion 2.36: speed improvements, better search, and upgrades to web publishing |
| 2024-01-17 | Notion 2.37: Notion Calendar |
| 2024-02-26 | Notion 2.38: Home |
| 2024-04-30 | Notion 2.39: Improving the basics |
| 2024-06-11 | Notion 2.40: Home with calendar, navigate content, and organize your sidebar |
| 2024-06-18 | Notion 2.41: Notion AI now with Slack, GPT-4, and more! |
| 2024-06-25 | Notion 2.42: Introducing Notion Sites |
| 2024-06-26 | Upcoming changes coming to our Plus plan |
| 2024-07-17 | Notion Calendar is now on Android |
| 2024-07-29 | Notion 2.43: Suggested edits + new Notion AI features |
| 2024-08-13 | Notion 2.44: Introducing charts + a sneak peek at forms |
| 2024-09-25 | Notion 2.45: Meet the new Notion AI |
| 2024-10-24 | Notion 2.46: Forms, Mail, layouts, new automations, and more! |
| 2024-12-05 | 2.47: More automations, answers from GitHub, and easy Calendar scheduling |
| 2025-02-18 | Notion 2.48: Set up Notion in one click, Calendar updates, and more |
| 2025-03-26 | Notion 2.49: Page verification, Notion Forms with conditional logic, and more! |
| 2025-04-15 | Notion 2.50: Meet Notion Mail |
| 2025-05-13 | Notion 2.51: AI Meeting Notes, Enterprise Search & more |
| 2025-07-10 | Notion 2.52: Everything is database |
| 2025-07-22 | Notion in Indonesian, Thai, and Vietnamese |
| 2025-08-19 | Notion 2.53: Offline mode |
| 2025-09-18 | Notion 3.0: Agents |
| 2025-11-10 | Agent now reads CSVs |
| 2025-11-14 | Page discussions in one place |
| 2025-11-17 | Notion 3.1 |
| 2025-11-19 | Gemini 3 Pro is live |
| 2025-12-03 | Agent can build forms |
| 2026-01-20 | Notion 3.2: Mobile AI, new models, people directory |
| 2026-02-04 | Search your Asana tasks and projects from Notion |
| 2026-02-09 | Claude Opus 4.6, now in Notion |
| 2026-02-18 | A home for everything in Library |
| 2026-02-24 | Notion 3.3: Custom Agents |
| 2026-03-02 | Present any Notion page |
| 2026-03-03 | Run Custom Agents for less with MiniMax M2.5 |
| 2026-03-05 | New “can create pages” database permission |
| 2026-03-06 | GPT-5.4 is now in Notion |
| 2026-03-09 | Generate images with Notion AI |
| 2026-03-10 | Visualize progress with dashboard views |
| 2026-03-11 | Search Salesforce accounts, leads, opportunities, and contacts in Notion |
| 2026-03-12 | New consent controls for AI Meeting Notes |
| 2026-03-18 | Custom instructions for AI Meeting Notes |
| 2026-03-19 | Notion Academy & certifications, in 6 new languages |
| 2026-03-20 | Custom skills for Notion AI |
| 2026-03-26 | Notion 3.4, part 1 |
| 2026-03-27 | Archive outdated pages to keep your workspace fresh |
| 2026-03-30 | Keep pages tidy with tabs |
| 2026-04-06 | Voice input on desktop |
| 2026-04-07 | Share Notion AI chats as a link |
| 2026-04-08 | Mute discussion replies |
| 2026-04-09 | New page cover art from timeless collections |
| 2026-04-10 | Customize your tabs in databases |
| 2026-04-14 | Notion 3.4, part 2 |
| 2026-04-15 | Schedule meetings with Notion Agent |
| 2026-04-16 | Opus 4.7, now in Notion |
| 2026-04-17 | Mail & Calendar, now in your settings |
| 2026-04-24 | Find pages faster from the breadcrumb |
| 2026-04-27 | Rollups now as currency, percent, and more |
| 2026-05-01 | Add Custom Agents to private Slack channels |
| 2026-05-04 | A new home on mobile |
| 2026-05-05 | New Custom Agent controls for admins |
| 2026-05-06 | New Custom Agent Directory |
| 2026-05-07 | Plan Mode |
| 2026-05-13 | 3.5: Notion Developer Platform |
| 2026-05-26 | Merge cells in simple tables |
| 2026-07-01 | Notion 3.6: External Agents, HTML blocks, and more |
| 2026-07-08 | Meet the Notion Agents iOS app |
| 2026-07-09 | Share Notion Workers across your team |
| 2026-07-16 | New calendar tools for your agent |
| 2026-07-24 | Workers, now in your Notion credits dashboard |
| 2026-07-30 | High contrast mode |
| 2026-07-31 | AI Meeting Notes can now trigger Custom Agents |
| 2026-08-07 | Share context with Custom Agents from the Share menu |
| 2026-08-14 | Model selection, simplified |
| 2026-08-19 | Your Developer Portal, now in the sidebar |
| 2026-08-28 | Ask your agent to suggest edits |
| 2026-09-09 | Control which AI models your agents can use |
| 2026-09-15 | Notion 3.7: Agent skills for your whole team |
| 2026-10-13 | Notion 3.8: Context for your agents |
| 2026-10-19 | Agents, rebuilt to do more for less |
| 2026-12-01 | Introducing: Notion Notetaker |
| 2026-12-16 | Now in beta: Custom Blocks |
