# Parity: AI, agents and integrations

Ids from `docs/notion-features-raw.md`. Proof: A = `npm run test:ai`, L = `npm run test:local-api`, U = `npm run test:ui-ai` (interface with the real host and a stand-in for Codex). No test used a real account, so the quality of real answers is not judged here. Everything was run on macOS only; on Windows it is **not verified** until the workflow has run (the tests are part of it now).

## AI writing and chat

| id | status | where and proof, or what it would take |
| --- | --- | --- |
| ai.space | partial | `aiRun` supplies it (A); the empty-line menu belongs to the editor area |
| ai.selection | done | actions in `host/notes/ai/tasks.mjs` (A); "Selected text" in the chat (U); the menu over a selection belongs to the editor area |
| ai.page-actions | done | Ask AI suggestions (U); tasks summarise, action items, brainstorm, outline, draft, table, diagram, flowchart (A) |
| ai.result-actions | done | under an answer: copy, add to page, new page, download, try again (U); replace and insert at a selection belong to the editor area |
| ai.saved-prompts | done | Ask AI → Skills with favorites (A, U) |
| ai.style | done | Settings → Notes: own text or pages as samples (A for the instructions, U for the page) |
| ai.chat | done | side panel, floating window, full page (U) |
| ai.chat-context | partial | open page, selection, @ pages and databases, files, web on/off (A, U). People and dates as context are missing: the words in the question do the same |
| ai.chat-files | done | PDF, pictures, CSV, XLSX, DOCX, PPTX, ODS, ZIP and text (A); scanned PDF pages have to be attached as pictures |
| ai.chat-files-out | done | DOCX, XLSX, CSV, PDF, Markdown (A); PowerPoint by the own slide writer `host/notes/export/pptx.mjs` (`npm run test:pptx`, read back with python-pptx and Quick Look on macOS) |
| ai.chat-history | done | search, rename, pin, delete, unread dot (A, U); an icon can be stored, there is no picker for it |
| ai.chat-share | not applicable | a link for others needs a server |
| ai.citations | done | links in the text and a source list that opens the page; block links when the search gives the block (A, U) |
| ai.model-picker | partial | model or Auto and effort from the account's own list (U); no comparison of speed and cost: Codex does not report them |
| ai.own-subscription | done | the user's own ChatGPT plan or OpenAI key |
| ai.voice-input | done | the dictation shortcut types into the chat as into every field; not run here |
| ai.research | done | mode "Research" with notes and, if on, the web (A for the mode, web not run) |
| ai.plan-mode | done | mode "Plan first" gets no writing tools (A) |
| ai.edit-pages | done | create, append, replace, rewrite, move, trash (A, U) |
| ai.edit-databases | partial | databases, properties, views, rows, forms (A, U); charts and templates through words are missing: they need the database area's settings in `notes_change_database` |
| ai.edit-inline | done | `notes_replace` keeps marks and other blocks (A) |
| ai.query-db | partial | rows with filter, sort and search, answers as tables (A); charts in answers are missing |
| ai.comments-history | done | reads threads and versions, restores a version (host only; comments need the editor area's module) |
| ai.undo | done | per answer, per agent run, per build and autofill (A, U) |
| ai.instructions | done | text and several pages in Settings → Notes (A, U) |
| ai.memory | done | uses Niwa's memories, with an off switch (A); list and delete are in Niwa's chat settings |
| ai.personalize | partial | a name; no face |
| ai.skills | done | "/" in the chat, own page as instruction, download as SKILL file (A, U) |
| ai.routines | done | agents with a schedule (A) |
| ai.browser | partial | Niwa in Brainstorm → Chat uses the browser and the computer; the notes chat does not |
| ai.image | missing | needs an image model; the connected Codex account offers none through this program |
| ai.connectors | missing | each service needs its own sign-in and a registered app |
| ai.mcp-client | partial | Niwa's chat, now with a form, a switch and remove (`npm run test:ui-audit`); not in the notes chat |
| ai.inbox-agent | missing | the inbox belongs to the workspace area; it needs a tool for it |
| ai.mail-calendar | missing | needs mail and calendar write access at Google or Microsoft |
| ai.help | done | the chat reads `host/notes/ai/help.md` (A) |
| ai.feedback | done | kept with the chat on this computer only (U for the control) |
| ai.off | done | Settings → Notes; the host refuses every request (A, U) |

## Agents

| id | status | where and proof, or what it would take |
| --- | --- | --- |
| agent.custom | done | Ask AI → Agents (A, U) |
| agent.trigger-schedule | done | day, week, month, year, also across clock changes (A) |
| agent.trigger-app | partial | page or row added, removed, page changed, property changed or set to a value, comment added (A; comment trigger not run). Finished meeting notes: watch the Meetings folder. Mentioning an agent is missing |
| agent.trigger-slack, agent.trigger-mail-calendar | missing | need accounts at those services and a server that receives their messages |
| agent.approval | done | ask or by itself (A). "Review for me" is missing |
| agent.log | done | last 50 runs with steps, sources, changes, undo (A, U) |
| agent.duplicate | done | duplicate (A), ideas to start from (U), fill in from a description (not run) |
| agent.subagents | missing | an agent cannot start another; it needs a limit for chains |
| agent.share | not applicable | other people |
| agent.external | partial | "Claude (background task)" in the chat hands over pages when the add-on is set up (not run); no tasks from a board |
| agent.sdk, agent.credits | not applicable | hosted service; the account's own limits apply |

## AI rows of other sections

| id | status | where and proof, or what it would take |
| --- | --- | --- |
| prop.ai-autofill | done | `autofillRun`, on create, on update, now, undo (A); the setting in the property belongs to the database area |
| page.translate | done | Ask AI → Translate (U for the control) |
| page.set-as-instructions | done | Settings → Notes and Skills, chosen there and not from the page menu (A) |
| key.ai | done | ⌘J / Ctrl+J in Notes, with Shift from every page of LocalFlow (U on macOS keys) |
| db.create (AI), formula and form by description | done | Build dialogs with a proposal first (A, U) |

## Integrations and developer tools

| id | status | where and proof, or what it would take |
| --- | --- | --- |
| int.api | done | `127.0.0.1`: pages, search with filters, databases, rows, views, page templates, files (read and add), local people, comments, history (L, `tests/local-api-tools.test.mjs`); pictures used as own emoji are files of their pages; the list of uploaded icon pictures is kept by the interface, not in the notes |
| int.api-markdown | done | (L) |
| int.webhooks | done | signed, retried twice, names the page and never its text (L) |
| int.tokens | partial | tokens with read or write and a page list (L); OAuth needs a server |
| int.mcp-server | done | HTTP and stdio, tested with the official client (L); meeting notes are pages; memories are not offered |
| int.cli | done | `bin/localflow-notes` (macOS) and `bin/localflow-notes.cmd` (Windows) with the bundled Node, packaged by both package scripts; search, find, read, create, append, files, people, rows, views, templates, any tool, MCP over stdio (L; the Windows wrapper not run) |
| int.workers | not applicable | hosted code; webhooks and the API do it on this computer |
| int.synced-db, int.slack, int.github, int.jira | missing | sign-in at each service and a registered app |
| int.zapier, int.siri-ifttt | missing | these services cannot reach a computer; needs a public server. Webhooks can call their addresses |
| int.gallery | not applicable | connections are listed under Settings → Connections |
