# Parity: AI, agents and integrations

Statuses: done, partial, missing, needs (a server, paid service, foreign sign-in, store or other people), not applicable, other area. Ids from `docs/notion-features-raw.md`. Proof: A = `npm run test:ai` (`tests/ai-notes`, `ai-databases`, `ai-team`), L = `npm run test:local-api`, U = `npm run test:ui-ai` (interface with the real host and a stand-in for Codex). No test used a real account, so the quality of real answers is not judged here. Everything was run on macOS only; on Windows it is **not verified** until the workflow has run (the tests are part of it now).

W and UIW refer to `npm run test:ai-workers` and `npm run test:ui-ai-workers`. They use stand-in CLIs and a stand-in for Niwa’s model. They verify the integration, without using live accounts.

## AI writing and chat

| id | status | where and proof, or what it would take |
| --- | --- | --- |
| ai.space | other area | `aiRun` supplies it (A); the menu on an empty line is in the page editor |
| ai.selection | done | actions in `host/notes/ai/tasks.mjs` (A); "Selected text" in the chat (U); the menu over a selection belongs to the editor area |
| ai.page-actions | done | Ask AI suggestions (U); tasks summarise, action items, brainstorm, outline, draft, table, diagram, flowchart (A) |
| ai.result-actions | done | under an answer: copy, add to page, new page, download, try again (U); replace and insert at a selection belong to the editor area |
| ai.saved-prompts | done | Ask AI → Skills with favorites (A, U) |
| ai.style | done | Settings → Notes: own text or pages as samples (A for the instructions, U for the page) |
| ai.chat | done | side panel, floating window, full page (U) |
| ai.chat-context | done | open page, selection, @ pages, databases with their first rows, people (their rows, comments, mentions), days (dated rows, reminders, connected calendar, changed pages), files, web and connectors on or off (A, U) |
| ai.chat-files | done | PDF, pictures, CSV, XLSX, DOCX, PPTX, ODS, ZIP and text (A); scanned PDF pages have to be attached as pictures |
| ai.chat-files-out | done | DOCX, XLSX, CSV, PDF, Markdown (A); PowerPoint by the own slide writer `host/notes/export/pptx.mjs` (`npm run test:pptx`, read back with python-pptx and Quick Look on macOS) |
| ai.chat-history | done | search, rename, icon, pin, delete, unread dot, save as a page (A, U) |
| ai.chat-share | needs | a link for others needs a server; the chat can be saved as a page and exported |
| ai.citations | done | links in the text and a source list that opens the page; block links when the search gives the block (A, U) |
| ai.model-picker | done | Model or Auto, effort and pins. Compare models shows account capabilities and local speed for completed Notes chat and writing answers. It shows the sample count, mean seconds to the first words of the final answer and total words per second including waits. Only per-model totals stay on this computer. Speed without a sample, intelligence and cost remain unknown. The account supplies no ratings or prices. (W, UIW) |
| ai.own-subscription | done | the user's own ChatGPT plan or OpenAI key |
| ai.voice-input | done | the dictation shortcut types into the chat as into every field; not run here |
| ai.research | done | mode "Research" with notes and, if on, the web (A for the mode, web not run) |
| ai.plan-mode | done | mode "Plan first" gets no writing tools (A) |
| ai.edit-pages | done | create, append, replace, rewrite, move, trash (A, U) |
| ai.edit-databases | done | every setting by name: properties (also type change, rollup, button, AI fill), all view kinds with filters, sorts, groups, colours, charts, forms, dashboards, page layout, templates (also repeating), automations, sub-items, dependencies, sprints, two-way relations; preview in words and undo (A `ai-databases`, U). Automations that send data out stay off until the user turns them on |
| ai.edit-inline | done | `notes_replace` keeps marks and other blocks (A) |
| ai.query-db | done | filters, sorts, groups and sums through the view preview, tables and charts in answers, a chart can be kept as a view (A, U) |
| ai.comments-history | done | reads threads and versions, answers and resolves threads, restores a version (A) |
| ai.undo | done | per answer, per agent run, per build and autofill (A, U) |
| ai.instructions | done | text and several pages in Settings → Notes (A, U) |
| ai.memory | done | uses Niwa's memories, with an off switch (A); list and delete are in Niwa's chat settings |
| ai.personalize | partial | a name; no face |
| ai.skills | done | "/" in the chat, own page as instruction, download as SKILL file (A, U) |
| ai.routines | done | agents with a schedule (A) |
| ai.browser | done | Notes and agents have a separate browser without sign-ins, with approval for sites and actions (A, U). For files, code or computer use, type in Notes chat → Tools outside the notes → Send draft to Niwa. Review the exact text, current Niwa chat, folder and access before confirming. No Notes attachments or history are forwarded. Follow or stop the task in the Niwa chat that opens. (UIW, including decline) |
| ai.image | done | offered only when the connected account reports that it makes pictures (`modelProvider/capabilities/read`); saved as a file of the notes (A with a stand-in). Not tried with a real account |
| ai.connectors | needs | each service needs its own sign-in and a registered app; a service with an MCP server works through the connectors |
| ai.mcp-client | done | connectors from Settings → Connections, switched on per chat or agent, every tool asks first and can be allowed for good (A with a real MCP program over stdio, U) |
| ai.inbox-agent | done | list, mark, archive, bring back and snooze with approval and undo, in the chat and for agents with all pages (A) |
| ai.mail-calendar | needs | mail and calendar write access at Google or Microsoft; events of the connected calendar can be read (A) |
| ai.help | done | the chat reads `host/notes/ai/help.md` (A) |
| ai.feedback | done | kept with the chat on this computer only (U for the control) |
| ai.off | done | Settings → Notes; the host refuses every request (A, U) |

## Agents

| id | status | where and proof, or what it would take |
| --- | --- | --- |
| agent.custom | done | Ask AI → Agents (A, U) |
| agent.trigger-schedule | done | day, week, month, year, also across clock changes (A) |
| agent.trigger-app | done | page or row added, removed, page changed, property changed or set to a value, comment added, meeting summary written, agent mentioned with @ in a page or comment (A) |
| agent.trigger-slack, agent.trigger-mail-calendar | needs | accounts at those services and a server that receives their messages |
| agent.approval | done | ask, by itself, or a check by AI that asks about doubtful changes (A) |
| agent.log | done | last 50 runs with steps, sources, changes, undo (A, U) |
| agent.duplicate | done | duplicate (A), ideas to start from (U), fill in from a description (not run) |
| agent.subagents | done | an agent hands work to chosen agents, the chat to all of them; at most two times on, eight starts, no circle (A) |
| agent.share | needs | other people |
| agent.external | done | Ask AI → Agents → When a row becomes its task → choose a board → Check installed agents. Worker defaults to Off. Choose a signed-in Claude Code, Codex CLI or Cursor Agent, project folder, optional reference pages and status transitions. The trigger or an enabled @mention in a row comment starts the worker. The run log shows progress and Stop. Answers, failures and stops return as comments. (W, UIW) |
| agent.sdk, agent.credits | not applicable | hosted service; the account's own limits apply |

Agents run while LocalFlow is open. Rows about files out (PPTX), the local API, the command line program and connection texts are finished by another agent; their lines here are from the first round.

## AI rows of other sections

| id | status | where and proof, or what it would take |
| --- | --- | --- |
| prop.ai-agent-autofill | partial | an agent with web, connectors and a schedule or "row added" fills properties with its tools (A for the parts); it is not a setting inside the property |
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
| int.synced-db, int.slack, int.github, int.jira | other area | Settings → Connections with the own key, no registered app: see docs/parity/connect.md (new Jira issues from rows are opt-in, Slack pages from /commands still need a public callback) |
| int.zapier, int.siri-ifttt | missing | these services cannot reach a computer; needs a public server. Webhooks can call their addresses |
| int.gallery | not applicable | connections are listed under Settings → Connections |

## Board workers on Windows and macOS

Install and sign in to the desired program on this computer. LocalFlow looks in the usual install directories and PATH, including Homebrew and Node version folders on macOS, and WinGet and npm on Windows. It can also use the bundled Codex CLI with the CLI’s own sign-in. For a custom installation set `LOCALFLOW_CLAUDE_BIN`, `LOCALFLOW_CODEX_BIN` or `LOCALFLOW_CURSOR_BIN` to the executable. The separate Claude background task add-on is unnecessary for board workers.

The iPhone and Android clients can already add a row or change a property on the linked computer. Those edits can trigger a configured worker. The desktop host handles the run and status updates (W covers the phone link). Worker setup, Compare models and the handoff from Notes chat are desktop controls. The phone app has no Notes AI chat or agent editor.

Use a trusted board and project. Anyone who can set the matching value or post a matching mention can start work. LocalFlow checks sign-in again for each task and passes instructions, row title and body, the triggering comment and explicitly selected pages on standard input. Linked pages, other rows and other comments are excluded. The folder choice stays on this computer. Each CLI runs with its own file and tool permissions. Stop ends the process. Undo in Notes affects the board and comments only. Changes to project files remain in the project.
