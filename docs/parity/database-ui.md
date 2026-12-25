# Databases: what the interface can do

Files are under `src/components/notes/database/` unless a path is given. The store side and its tests are in `engine.md`. "Looked at" means checked by eye in screenshots of the built interface, not by a test. Everything was run on macOS in the test browser; the table test also runs with Windows keys and window buttons there. Nothing was run on Windows itself.

## Databases: structure

| id | status | where, and proof or reason |
| --- | --- | --- |
| db.create | done | Start.tsx, setups.ts: empty, eight ready setups, CSV, view of another database. A proposal by AI is made in the AI area; `tests/ui-database-setup.test.mjs` |
| db.inline-full | done | Embedded and full page are the same component; "Open as page"; turning blocks into pages and back is a block action of the editor area; `tests/ui-database-setup.test.mjs` |
| db.title-desc-icon | done | DatabasePage.tsx, host/notes/database-look.mjs (icon, cover), hide title per view; `tests/ui-database-details.test.mjs` |
| db.row-page | done | RowPeek.tsx, RowPage.tsx; side, centre, full page, new tab; next and previous; `tests/ui-database-setup.test.mjs` |
| db.new-row | done | New button, + in table, group, column, day, timeline; values from saved and unsaved filters; `tests/ui-database-table.test.mjs` `tests/ui-database-views.test.mjs` |
| db.new-row-esc | done | TableView.tsx, ListViews.tsx; `tests/ui-database-table.test.mjs` |
| db.row-menu | done | menus.tsx RowMenu; `tests/ui-database-table.test.mjs` |
| db.bulk-edit | done | Surface.tsx BulkBar; `tests/ui-database-table.test.mjs` |
| db.lock | done | settings.tsx, lock mark in the header; `tests/ui-database-setup.test.mjs` |
| db.duplicate | done | settings.tsx: with or without rows; screenshot only for the menu; store test of the engine; `tests/ui-database-details.test.mjs` |
| db.data-sources | done | settings.tsx SourcePane, ViewTabs.tsx OtherSource; `tests/ui-database-setup.test.mjs` |
| db.linked | done | Start.tsx, ViewTabs.tsx; views copied from the source; `tests/ui-database-setup.test.mjs` |
| db.convert-from-table | not applicable | Action of the simple table in the editor area |
| db.convert-to-tasks | done | settings.tsx "Turn into task database", with undo; store test of the engine |
| db.search | done | Surface.tsx Tools; `tests/ui-database-views.test.mjs` |
| db.load-limit | done | settings.tsx LayoutPane; "Load more" doubles up to 1 000 at a time; `tests/ui-database-performance.test.mjs` |
| db.drop-files | partial | DatabasePage.tsx drop: one row per file, in the first files property. The main and page windows are built with `disable_drag_drop_handler()`, so drops reach the page on Windows too; dropping text blocks is not built |
| db.paste-rows | done | TableView.tsx: ranges, copy, cut, paste with new options and new rows, one value into many cells, corner, Cmd/Ctrl+D and R; `tests/ui-database-table.test.mjs` |
| db.csv-merge | done | CsvImport.tsx: mapping, new properties, update by key; `tests/ui-database-setup.test.mjs` |
| db.archived-view | partial | settings.tsx "Deleted rows" with restore; there is no archive apart from the trash; `tests/ui-database-details.test.mjs` |
| db.deleted-props | done | settings.tsx DeletedPane; `tests/ui-database-details.test.mjs` |
| db.settings-menu | done | settings.tsx SettingsPanel; `tests/ui-database-setup.test.mjs` |
| db.suggested-props | done | menus.tsx AddProperty |
| db.page-history | done | settings.tsx HistoryPane with preview and restore; `tests/ui-database-setup.test.mjs` |
| db.limits | done | 500 properties, checked by the store |
| db.build-with-ai | not applicable | AI area (BuildDialog) |
| db.gallery-templates | done | setups.ts: tasks, projects, meeting notes, documents, brainstorm, reading, contacts, expenses; `tests/ui-database-setup.test.mjs` |
| db.wiki-views | not applicable | Owner and Verification exist as properties; the wiki page with its three views belongs to the page areas |

## Row pages and layouts

| id | status | where, and proof or reason |
| --- | --- | --- |
| row.peek | done | RowPeek.tsx, RowPage.tsx; side, centre, full page, new tab; next and previous; `tests/ui-database-setup.test.mjs` |
| row.peek-nav | done | RowPeek.tsx, RowPage.tsx; side, centre, full page, new tab; next and previous; `tests/ui-database-setup.test.mjs`; `tests/ui-database-details.test.mjs` |
| row.props-visibility | done | RowPage.tsx: property menu, drag or Alt+arrows, copy button; `tests/ui-database-setup.test.mjs` |
| row.props-reorder | done | RowPage.tsx: property menu, drag or Alt+arrows, copy button; `tests/ui-database-setup.test.mjs` |
| row.layout-builder | done | LayoutBuilder.tsx, RowPage.tsx arrange(); `tests/ui-database-setup.test.mjs` (pinned, group, preview, apply) |
| row.layout-pinned | done | LayoutBuilder.tsx, RowPage.tsx arrange(); `tests/ui-database-setup.test.mjs` (pinned, group, preview, apply) |
| row.layout-group | done | LayoutBuilder.tsx, RowPage.tsx arrange(); `tests/ui-database-setup.test.mjs` (pinned, group, preview, apply) |
| row.layout-panel | done | LayoutBuilder.tsx, RowPage.tsx arrange(); `tests/ui-database-setup.test.mjs` (pinned, group, preview, apply); `tests/ui-database-details.test.mjs` |
| row.layout-modules | done | LayoutBuilder.tsx, RowPage.tsx arrange(); `tests/ui-database-setup.test.mjs` (pinned, group, preview, apply); `tests/ui-database-details.test.mjs` |
| row.layout-tabs | done | LayoutBuilder.tsx, RowPage.tsx arrange(); `tests/ui-database-setup.test.mjs` (pinned, group, preview, apply); `tests/ui-database-details.test.mjs` |
| row.layout-options | done | LayoutBuilder.tsx, RowPage.tsx arrange(); `tests/ui-database-setup.test.mjs` (pinned, group, preview, apply) |
| row.relation-section | done | LayoutBuilder.tsx, RowPage.tsx arrange(); `tests/ui-database-setup.test.mjs` (pinned, group, preview, apply); `tests/ui-database-details.test.mjs` |
| row.copy-value | done | RowPage.tsx: property menu, drag or Alt+arrows, copy button; `tests/ui-database-setup.test.mjs` |

## Properties

| id | status | where, and proof or reason |
| --- | --- | --- |
| prop.title | done | editors.tsx, values.tsx; `tests/ui-database-table.test.mjs` |
| prop.text | partial | RichInput.tsx: bold, italic, underline, strike, code, colours, links. Mentions inside a cell are not built; `tests/ui-database-table.test.mjs` |
| prop.number | done | editors.tsx, values.tsx; `tests/ui-database-table.test.mjs` |
| prop.number-format | done | PropertyPane.tsx NumberFormatFields; `tests/ui-database-setup.test.mjs` |
| prop.number-decimals | done | PropertyPane.tsx NumberFormatFields; `tests/ui-database-setup.test.mjs` |
| prop.number-visual | done | PropertyPane.tsx NumberFormatFields; `tests/ui-database-setup.test.mjs` |
| prop.select | done | editors.tsx, values.tsx; `tests/ui-database-table.test.mjs` |
| prop.multi-select | done | editors.tsx, values.tsx; `tests/ui-database-table.test.mjs` |
| prop.options-edit | done | editors.tsx OptionsEditor, OptionMenu, OptionsList; `tests/ui-database-table.test.mjs` `tests/ui-database-setup.test.mjs` |
| prop.status | done | editors.tsx, values.tsx; `tests/ui-database-table.test.mjs` |
| prop.date | done | Date picker of the editor area in every cell; formats in PropertyPane.tsx; `tests/ui-database-views.test.mjs` |
| prop.date-format | done | Date picker of the editor area in every cell; formats in PropertyPane.tsx; `tests/ui-database-views.test.mjs` |
| prop.date-reminder | done | Date picker of the editor area in every cell; formats in PropertyPane.tsx; `tests/ui-database-views.test.mjs` |
| prop.date-natural | done | Date picker of the editor area in every cell; formats in PropertyPane.tsx; `tests/ui-database-views.test.mjs`; `tests/ui-database-details.test.mjs` |
| prop.date-shift-click | done | Date picker of the editor area in every cell; formats in PropertyPane.tsx; `tests/ui-database-views.test.mjs` |
| prop.checkbox | done | editors.tsx, values.tsx; `tests/ui-database-table.test.mjs` |
| prop.url | done | editors.tsx, values.tsx; `tests/ui-database-table.test.mjs` |
| prop.email | done | editors.tsx, values.tsx; `tests/ui-database-table.test.mjs` |
| prop.phone | done | editors.tsx, values.tsx; `tests/ui-database-table.test.mjs` |
| prop.files | done | editors.tsx FilesEditor: upload, paste, link, order, rename, full size, save a copy; `tests/ui-database-details.test.mjs` |
| prop.person | done | editors.tsx PersonEditor: local names, limit, default. Groups and notifications to others need other users; `tests/ui-database-table.test.mjs` |
| prop.relation | done | editors.tsx RelationEditor, PropertyPane.tsx; `tests/ui-database-table.test.mjs` |
| prop.relation-twoway | done | PropertyPane.tsx "Show in both databases"; `tests/ui-database-setup.test.mjs` |
| prop.relation-self | done | editors.tsx RelationEditor, PropertyPane.tsx; `tests/ui-database-table.test.mjs` |
| prop.relation-limit | done | editors.tsx RelationEditor, PropertyPane.tsx; `tests/ui-database-table.test.mjs` |
| prop.relation-shown-props | done | PropertyPane.tsx, values.tsx RelationView; `tests/ui-database-details.test.mjs` |
| prop.relation-picker | done | editors.tsx RelationEditor, PropertyPane.tsx; `tests/ui-database-table.test.mjs` |
| prop.rollup | done | PropertyPane.tsx RollupFields; `tests/ui-database-table.test.mjs` shows one; every function is tested by the engine |
| prop.rollup-fns | done | PropertyPane.tsx RollupFields; `tests/ui-database-table.test.mjs` shows one; every function is tested by the engine |
| prop.rollup-format | done | PropertyPane.tsx RollupFields; `tests/ui-database-table.test.mjs` shows one; every function is tested by the engine |
| prop.formula | done | FormulaEditor.tsx, formula-help.ts; `tests/ui-database-setup.test.mjs` |
| prop.created-time | done | values.tsx, editors.tsx; screenshots |
| prop.created-by | done | values.tsx, editors.tsx; screenshots |
| prop.edited-time | done | values.tsx, editors.tsx; screenshots |
| prop.edited-by | done | values.tsx, editors.tsx; screenshots |
| prop.unique-id | done | values.tsx, editors.tsx; screenshots |
| prop.button | done | EditableValue.tsx, PropertyPane.tsx; `tests/ui-database-table.test.mjs` |
| prop.place | partial | editors.tsx PlaceEditor: name, address, coordinates, open in maps. Address search and current location need a service and a location permission; `tests/ui-database-details.test.mjs` |
| prop.verification | done | values.tsx, editors.tsx; screenshots; `tests/ui-database-details.test.mjs` |
| prop.connected | not applicable | Needs accounts at the other services |
| prop.ai-autofill | partial | PropertyPane.tsx AutofillFields, column menu "Fill with AI now"; the filling is done by the AI area (autofillRun); not run here |
| prop.ai-agent-autofill | not applicable | AI area / other people |
| prop.add | done | menus.tsx, properties.ts, PropertyPane.tsx; `tests/ui-database-table.test.mjs` `tests/ui-database-setup.test.mjs` |
| prop.rename | done | menus.tsx, properties.ts, PropertyPane.tsx; `tests/ui-database-table.test.mjs` `tests/ui-database-setup.test.mjs` |
| prop.icon | done | menus.tsx, properties.ts, PropertyPane.tsx; `tests/ui-database-table.test.mjs` `tests/ui-database-setup.test.mjs` |
| prop.description | done | menus.tsx, properties.ts, PropertyPane.tsx; `tests/ui-database-table.test.mjs` `tests/ui-database-setup.test.mjs` |
| prop.change-type | done | menus.tsx, properties.ts, PropertyPane.tsx; `tests/ui-database-table.test.mjs` `tests/ui-database-setup.test.mjs` |
| prop.duplicate | done | menus.tsx, properties.ts, PropertyPane.tsx; `tests/ui-database-table.test.mjs` `tests/ui-database-setup.test.mjs`; `tests/ui-database-details.test.mjs` |
| prop.delete | done | menus.tsx, properties.ts, PropertyPane.tsx; `tests/ui-database-table.test.mjs` `tests/ui-database-setup.test.mjs` |
| prop.access | not applicable | AI area / other people |

## Views: general

| id | status | where, and proof or reason |
| --- | --- | --- |
| view.multiple | done | ViewTabs.tsx, settings.tsx ViewPane; `tests/ui-database-views.test.mjs` |
| view.icon | done | ViewTabs.tsx, settings.tsx ViewPane; `tests/ui-database-views.test.mjs` |
| view.description | done | ViewTabs.tsx, settings.tsx ViewPane; `tests/ui-database-views.test.mjs`; `tests/ui-database-details.test.mjs` |
| view.tab-display | done | ViewTabs.tsx, settings.tsx ViewPane; `tests/ui-database-views.test.mjs` |
| view.copy-link | done | ViewTabs.tsx, settings.tsx ViewPane; `tests/ui-database-views.test.mjs` |
| view.switch-layout | done | ViewTabs.tsx, settings.tsx ViewPane; `tests/ui-database-views.test.mjs` |
| view.copy-existing | done | ViewTabs.tsx, settings.tsx ViewPane; `tests/ui-database-views.test.mjs` |
| view.prop-visibility | done | settings.tsx VisibilityPane, LayoutPane; screenshots; `tests/ui-database-details.test.mjs` |
| view.wrap | done | settings.tsx VisibilityPane, LayoutPane; screenshots; `tests/ui-database-details.test.mjs` |
| view.page-icon | done | settings.tsx VisibilityPane, LayoutPane; screenshots |
| view.open-pages-in | done | settings.tsx VisibilityPane, LayoutPane; screenshots |
| view.load-limit | done | settings.tsx LayoutPane; "Load more" doubles up to 1 000 at a time; `tests/ui-database-performance.test.mjs` |
| view.conditional-color | done | settings.tsx ColorsPane; row or one property; `tests/ui-database-setup.test.mjs` |
| view.personal-changes | done | Filters.tsx FilterBar: Reset, Save for this view; kept on this computer until then; `tests/ui-database-views.test.mjs` |
| view.show-title | done | settings.tsx VisibilityPane, LayoutPane; screenshots |
| view.drag-rows | done | TableView.tsx, ListViews.tsx, BoardView.tsx; `tests/ui-database-table.test.mjs` `tests/ui-database-views.test.mjs` |

## Views: layouts

| id | status | where, and proof or reason |
| --- | --- | --- |
| view.table | done | TableView.tsx; `tests/ui-database-table.test.mjs` |
| view.table-columns | done | TableView.tsx; `tests/ui-database-table.test.mjs` |
| view.table-freeze | done | TableView.tsx; `tests/ui-database-table.test.mjs` |
| view.table-vertical-lines | done | TableView.tsx; `tests/ui-database-table.test.mjs` |
| view.table-row-lines | done | TableView.tsx; `tests/ui-database-table.test.mjs`; `tests/ui-database-details.test.mjs` |
| view.table-calc | done | TableView.tsx; `tests/ui-database-table.test.mjs` |
| view.table-fill | done | TableView.tsx: ranges, copy, cut, paste with new options and new rows, one value into many cells, corner, Cmd/Ctrl+D and R; `tests/ui-database-table.test.mjs` |
| view.table-cells | done | TableView.tsx: ranges, copy, cut, paste with new options and new rows, one value into many cells, corner, Cmd/Ctrl+D and R; `tests/ui-database-table.test.mjs` |
| view.board | done | BoardView.tsx, Card.tsx; `tests/ui-database-views.test.mjs` |
| view.board-drag | done | BoardView.tsx, Card.tsx; `tests/ui-database-views.test.mjs` |
| view.board-subgroup | done | BoardView.tsx, Card.tsx; `tests/ui-database-views.test.mjs` |
| view.board-color | done | BoardView.tsx, Card.tsx; `tests/ui-database-views.test.mjs` |
| view.board-column-menu | done | BoardView.tsx, Card.tsx; `tests/ui-database-views.test.mjs` |
| view.board-calc | done | BoardView.tsx, Card.tsx; `tests/ui-database-views.test.mjs` |
| view.board-edit-props | done | BoardView.tsx, Card.tsx; `tests/ui-database-views.test.mjs` |
| view.card-preview | done | Card.tsx, ListViews.tsx; `tests/ui-database-views.test.mjs` |
| view.card-size | done | Card.tsx, ListViews.tsx; `tests/ui-database-views.test.mjs` |
| view.card-fit | done | Card.tsx, ListViews.tsx; `tests/ui-database-views.test.mjs` |
| view.card-layout | done | Card.tsx, ListViews.tsx; `tests/ui-database-views.test.mjs` |
| view.gallery | done | Card.tsx, ListViews.tsx; `tests/ui-database-views.test.mjs` |
| view.list | done | ListViews.tsx; `tests/ui-database-views.test.mjs` |
| view.calendar | done | CalendarView.tsx; `tests/ui-database-views.test.mjs` |
| view.calendar-range | done | CalendarView.tsx; `tests/ui-database-views.test.mjs` |
| view.calendar-weekends | done | CalendarView.tsx; `tests/ui-database-views.test.mjs` |
| view.calendar-drag | done | CalendarView.tsx; `tests/ui-database-views.test.mjs` |
| view.calendar-nodate | done | CalendarView.tsx; `tests/ui-database-views.test.mjs` |
| view.calendar-nav | done | CalendarView.tsx; `tests/ui-database-views.test.mjs` |
| view.timeline | done | TimelineView.tsx; `tests/ui-database-views.test.mjs` |
| view.timeline-zoom | done | TimelineView.tsx; `tests/ui-database-views.test.mjs` |
| view.timeline-table | done | TimelineView.tsx; `tests/ui-database-views.test.mjs` |
| view.timeline-drag | done | TimelineView.tsx; `tests/ui-database-views.test.mjs` |
| view.timeline-deps | done | TimelineView.tsx; `tests/ui-database-views.test.mjs` |
| view.feed | partial | ListViews.tsx FeedView with comments of every post; reactions exist on comments, not on the post itself; `tests/ui-database-views.test.mjs` |
| view.map | partial | MapView.tsx: list of places with "Open in maps". Pins on a map need picture tiles from a server |
| view.custom | not applicable | Needs hosted code |
| view.form | done | FormView.tsx, FormSettings.tsx; `tests/ui-database-views.test.mjs` |
| view.dashboard | done | DashboardView.tsx; `tests/ui-database-views.test.mjs` |
| view.dashboard-edit | done | DashboardView.tsx; `tests/ui-database-views.test.mjs` |
| view.dashboard-filter | done | DashboardView.tsx; `tests/ui-database-views.test.mjs` |

## Filters

| id | status | where, and proof or reason |
| --- | --- | --- |
| filter.quick | done | Filters.tsx; `tests/ui-database-views.test.mjs` |
| filter.advanced | done | Filters.tsx; `tests/ui-database-views.test.mjs` |
| filter.text | done | Filters.tsx, model.ts operatorsOf; every operator is tested by the engine; here in `tests/ui-database-details.test.mjs` |
| filter.number | done | Filters.tsx, model.ts operatorsOf; every operator is tested by the engine; here in `tests/ui-database-details.test.mjs` |
| filter.select | done | Filters.tsx; `tests/ui-database-views.test.mjs` |
| filter.multi-select | done | Filters.tsx, model.ts operatorsOf; every operator is tested by the engine; here only looked at |
| filter.status | done | Filters.tsx; `tests/ui-database-views.test.mjs` |
| filter.date | done | Filters.tsx, model.ts operatorsOf; every operator is tested by the engine; here only looked at |
| filter.date-start-end | done | Filters.tsx, model.ts operatorsOf; every operator is tested by the engine; here only looked at |
| filter.date-values | done | Filters.tsx, model.ts operatorsOf; every operator is tested by the engine; here only looked at |
| filter.date-within | done | Filters.tsx, model.ts operatorsOf; every operator is tested by the engine; here in `tests/ui-database-details.test.mjs` |
| filter.checkbox | done | Filters.tsx, model.ts operatorsOf; every operator is tested by the engine; here only looked at |
| filter.person | done | Filters.tsx, model.ts operatorsOf; every operator is tested by the engine; here only looked at |
| filter.relation | done | Filters.tsx, model.ts operatorsOf; every operator is tested by the engine; here only looked at |
| filter.relation-self | done | Filters.tsx "This page"; an embedded database passes its page; `tests/ui-database-details.test.mjs` |
| filter.files | done | Filters.tsx, model.ts operatorsOf; every operator is tested by the engine; here only looked at |
| filter.formula | done | Filters.tsx, model.ts operatorsOf; every operator is tested by the engine; here only looked at |
| filter.rollup | done | Filters.tsx, model.ts operatorsOf; every operator is tested by the engine; here only looked at |
| filter.verification | done | Filters.tsx, model.ts operatorsOf; every operator is tested by the engine; here only looked at |
| filter.place | done | Filters.tsx, model.ts operatorsOf; every operator is tested by the engine; here only looked at |
| filter.subitems | done | settings.tsx FilterPane |

## Sorts and groups

| id | status | where, and proof or reason |
| --- | --- | --- |
| sort.property | done | Filters.tsx SortList; `tests/ui-database-details.test.mjs` |
| sort.logic | done | Filters.tsx SortList; `tests/ui-database-details.test.mjs` |
| sort.manual | done | TableView.tsx, ListViews.tsx, BoardView.tsx; `tests/ui-database-table.test.mjs` `tests/ui-database-views.test.mjs` |
| sort.save | done | Filters.tsx FilterBar: Reset, Save for this view; kept on this computer until then; `tests/ui-database-views.test.mjs` |
| group.any-view | done | settings.tsx GroupPane, TableView.tsx, ListViews.tsx; `tests/ui-database-views.test.mjs` |
| group.by-type | done | settings.tsx GroupPane, TableView.tsx, ListViews.tsx; `tests/ui-database-views.test.mjs` |
| group.by-date | done | settings.tsx GroupPane, TableView.tsx, ListViews.tsx; `tests/ui-database-views.test.mjs` |
| group.by-text | done | settings.tsx GroupPane, TableView.tsx, ListViews.tsx; `tests/ui-database-views.test.mjs`; `tests/ui-database-details.test.mjs` |
| group.by-number | done | settings.tsx GroupPane, TableView.tsx, ListViews.tsx; `tests/ui-database-views.test.mjs`; `tests/ui-database-details.test.mjs` |
| group.sort | done | settings.tsx GroupPane, TableView.tsx, ListViews.tsx; `tests/ui-database-views.test.mjs` |
| group.hide | done | settings.tsx GroupPane, TableView.tsx, ListViews.tsx; `tests/ui-database-views.test.mjs` |
| group.new | done | settings.tsx GroupPane, TableView.tsx, ListViews.tsx; `tests/ui-database-views.test.mjs` |
| group.toggle-all | done | settings.tsx GroupPane, TableView.tsx, ListViews.tsx; `tests/ui-database-views.test.mjs` |

## Sub-items, dependencies, sprints

| id | status | where, and proof or reason |
| --- | --- | --- |
| sub.enable | done | settings.tsx SubitemsPane, TableView.tsx; `tests/ui-database-setup.test.mjs` |
| sub.display | done | settings.tsx SubitemsPane, TableView.tsx; `tests/ui-database-setup.test.mjs` |
| sub.add | done | settings.tsx SubitemsPane, TableView.tsx; `tests/ui-database-setup.test.mjs` |
| sub.toggle-column | done | settings.tsx SubitemsPane, TableView.tsx; `tests/ui-database-setup.test.mjs` |
| sub.duplicate-delete | done | settings.tsx SubitemsPane, TableView.tsx; `tests/ui-database-setup.test.mjs` |
| dep.enable | done | settings.tsx SubitemsPane, TimelineView.tsx; `tests/ui-database-views.test.mjs` |
| dep.shift | done | settings.tsx SubitemsPane, TimelineView.tsx; `tests/ui-database-views.test.mjs` |
| dep.weekends | done | settings.tsx SubitemsPane, TimelineView.tsx; `tests/ui-database-views.test.mjs` |
| sprint.enable | done | settings.tsx SprintsPane, button in the header; store test of the engine; `tests/ui-database-details.test.mjs` |
| sprint.settings | done | settings.tsx SprintsPane, button in the header; store test of the engine; `tests/ui-database-details.test.mjs` |
| sprint.complete | done | settings.tsx SprintsPane, button in the header; store test of the engine; `tests/ui-database-details.test.mjs` |

## Database templates

| id | status | where, and proof or reason |
| --- | --- | --- |
| tmpl.create | done | templates.tsx, automations.tsx RepeatEditor; `tests/ui-database-setup.test.mjs` |
| tmpl.default | done | templates.tsx, automations.tsx RepeatEditor; `tests/ui-database-setup.test.mjs` |
| tmpl.repeat | done | templates.tsx, automations.tsx RepeatEditor; `tests/ui-database-setup.test.mjs` |
| tmpl.manage | done | templates.tsx, automations.tsx RepeatEditor; `tests/ui-database-setup.test.mjs` |
| tmpl.dynamic | done | templates.tsx, automations.tsx RepeatEditor; `tests/ui-database-setup.test.mjs` |
| tmpl.nested | done | templates.tsx, automations.tsx RepeatEditor; `tests/ui-database-setup.test.mjs` |
| tmpl.linked-filter | done | Filters.tsx "This page"; an embedded database passes its page; `tests/ui-database-details.test.mjs` |

## Formulas: editor and language

| id | status | where, and proof or reason |
| --- | --- | --- |
| formula.editor | done | FormulaEditor.tsx, formula-help.ts; `tests/ui-database-setup.test.mjs` |
| formula.multiline | done | FormulaEditor.tsx, formula-help.ts; `tests/ui-database-setup.test.mjs` |
| formula.preview | done | FormulaEditor.tsx, formula-help.ts; `tests/ui-database-setup.test.mjs` |
| formula.dot | done | FormulaEditor.tsx, formula-help.ts; `tests/ui-database-setup.test.mjs` |
| formula.rich-output | done | values.tsx ComputedView |
| formula.relation-access | done | Language of the engine; listed with examples in the editor; `tests/ui-database-setup.test.mjs` |
| formula.current-index | done | Language of the engine; listed with examples in the editor; `tests/ui-database-setup.test.mjs` |
| formula.prop | done | Language of the engine; listed with examples in the editor; `tests/ui-database-setup.test.mjs` |
| formula.op-math | done | Language of the engine; listed with examples in the editor; `tests/ui-database-setup.test.mjs` |
| formula.op-compare | done | Language of the engine; listed with examples in the editor; `tests/ui-database-setup.test.mjs` |
| formula.op-logic | done | Language of the engine; listed with examples in the editor; `tests/ui-database-setup.test.mjs` |
| formula.op-ternary | done | Language of the engine; listed with examples in the editor; `tests/ui-database-setup.test.mjs` |
| formula.const-bool | done | Language of the engine; listed with examples in the editor; `tests/ui-database-setup.test.mjs` |
| formula.lists | done | Language of the engine; listed with examples in the editor; `tests/ui-database-setup.test.mjs` |
| formula.in-actions | done | ActionsEditor.tsx |
| formula.format-result | done | FormulaEditor.tsx, formula-help.ts; `tests/ui-database-setup.test.mjs` |
| formula.ai | partial | FormulaEditor.tsx asks aiBuild of the AI area; hidden when that is missing or off; not run here |
| formula.type-error | done | FormulaEditor.tsx, formula-help.ts; `tests/ui-database-setup.test.mjs` |

## Automations

| id | status | where, and proof or reason |
| --- | --- | --- |
| auto.create | done | automations.tsx, ActionsEditor.tsx; `tests/ui-database-setup.test.mjs` runs one from trigger to action |
| auto.any-all | done | automations.tsx, ActionsEditor.tsx; `tests/ui-database-setup.test.mjs` runs one from trigger to action |
| auto.trigger.page-added | done | automations.tsx, ActionsEditor.tsx; `tests/ui-database-setup.test.mjs` runs one from trigger to action |
| auto.trigger.property-edited | done | automations.tsx, ActionsEditor.tsx; `tests/ui-database-setup.test.mjs` runs one from trigger to action |
| auto.trigger.property-value | done | automations.tsx, ActionsEditor.tsx; `tests/ui-database-setup.test.mjs` runs one from trigger to action |
| auto.trigger.schedule | done | automations.tsx, ActionsEditor.tsx; `tests/ui-database-setup.test.mjs` runs one from trigger to action |
| auto.action.edit-property | done | automations.tsx, ActionsEditor.tsx; `tests/ui-database-setup.test.mjs` runs one from trigger to action |
| auto.action.add-page | done | automations.tsx, ActionsEditor.tsx; `tests/ui-database-setup.test.mjs` runs one from trigger to action |
| auto.action.edit-pages | done | automations.tsx, ActionsEditor.tsx; `tests/ui-database-setup.test.mjs` runs one from trigger to action |
| auto.action.archive-pages | done | automations.tsx, ActionsEditor.tsx; `tests/ui-database-setup.test.mjs` runs one from trigger to action |
| auto.action.notify | partial | A message on this computer; sending it to other people needs other users |
| auto.action.mail | partial | Opens the written mail in the mail program; sending by itself needs a mail account |
| auto.action.webhook | done | automations.tsx, ActionsEditor.tsx; `tests/ui-database-setup.test.mjs` runs one from trigger to action |
| auto.action.slack | not applicable | Needs a Slack account; a webhook action can post to a Slack address |
| auto.action.variables | done | automations.tsx, ActionsEditor.tsx; `tests/ui-database-setup.test.mjs` runs one from trigger to action |
| auto.action.confetti | done | automations.tsx, ActionsEditor.tsx; `tests/ui-database-setup.test.mjs` runs one from trigger to action |
| auto.mentions | done | automations.tsx, ActionsEditor.tsx; `tests/ui-database-setup.test.mjs` runs one from trigger to action |
| auto.manage | done | automations.tsx, ActionsEditor.tsx; `tests/ui-database-setup.test.mjs` runs one from trigger to action |
| auto.errors | done | automations.tsx, ActionsEditor.tsx; `tests/ui-database-setup.test.mjs` runs one from trigger to action |

## Buttons

| id | status | where, and proof or reason |
| --- | --- | --- |
| btn.page | done | Button block of the editor area with this ActionsEditor |
| btn.db | done | EditableValue.tsx, PropertyPane.tsx; `tests/ui-database-table.test.mjs` |
| btn.action.insert | done | Button block of the editor area with this ActionsEditor |
| btn.action.add-page | done | ActionsEditor.tsx; `tests/ui-database-table.test.mjs` runs confirm, edit and notify |
| btn.action.edit-pages | done | ActionsEditor.tsx; `tests/ui-database-table.test.mjs` runs confirm, edit and notify |
| btn.action.edit-this | done | ActionsEditor.tsx; `tests/ui-database-table.test.mjs` runs confirm, edit and notify |
| btn.action.confirm | done | ActionsEditor.tsx; `tests/ui-database-table.test.mjs` runs confirm, edit and notify |
| btn.action.open | done | ActionsEditor.tsx; `tests/ui-database-table.test.mjs` runs confirm, edit and notify |
| btn.action.notify | partial | A message on this computer; sending it to other people needs other users |
| btn.action.mail | partial | Opens the written mail in the mail program; sending by itself needs a mail account |
| btn.action.webhook | done | ActionsEditor.tsx; `tests/ui-database-table.test.mjs` runs confirm, edit and notify |
| btn.action.slack | not applicable | Needs a Slack account; a webhook action can post to a Slack address |
| btn.action.variables | done | ActionsEditor.tsx; `tests/ui-database-table.test.mjs` runs confirm, edit and notify |
| btn.multi-step | done | ActionsEditor.tsx; `tests/ui-database-table.test.mjs` runs confirm, edit and notify |
| btn.trigger-automation | done | ActionsEditor.tsx; `tests/ui-database-table.test.mjs` runs confirm, edit and notify |

## Forms

| id | status | where, and proof or reason |
| --- | --- | --- |
| form.create | done | FormView.tsx, FormSettings.tsx; `tests/ui-database-views.test.mjs` |
| form.header | done | FormView.tsx, FormSettings.tsx; `tests/ui-database-views.test.mjs` |
| form.questions | done | FormView.tsx, FormSettings.tsx; `tests/ui-database-views.test.mjs` |
| form.question-options | done | FormView.tsx, FormSettings.tsx; `tests/ui-database-views.test.mjs` |
| form.conditional | done | FormView.tsx, FormSettings.tsx; `tests/ui-database-views.test.mjs` |
| form.submit-screen | done | FormView.tsx, FormSettings.tsx; `tests/ui-database-views.test.mjs` |
| form.preview | done | FormView.tsx, FormSettings.tsx; `tests/ui-database-views.test.mjs` |
| form.share-web | not applicable | Needs a public server, other people, or the AI area |
| form.share-workspace | not applicable | Needs a public server, other people, or the AI area |
| form.close | done | FormView.tsx, FormSettings.tsx; `tests/ui-database-views.test.mjs` |
| form.anonymous | not applicable | Needs a public server, other people, or the AI area |
| form.branding | not applicable | Needs a public server, other people, or the AI area |
| form.email-copy | not applicable | Needs a public server, other people, or the AI area |
| form.responses | done | FormView.tsx, FormSettings.tsx; `tests/ui-database-views.test.mjs` |
| form.automations | done | FormView.tsx, FormSettings.tsx; `tests/ui-database-views.test.mjs` |
| form.embed | not applicable | Needs a public server, other people, or the AI area |
| form.ai | not applicable | Needs a public server, other people, or the AI area |

## Charts

| id | status | where, and proof or reason |
| --- | --- | --- |
| chart.vbar | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.hbar | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.line | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.donut | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.number | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.x | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.y | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.group-by | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.cumulative | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.color | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.height | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.grid | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.axis-names | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.labels | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.line-style | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.legend | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.reference-line | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.caption | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.drilldown | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.export | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |
| chart.limits | done | Chart.tsx, ChartSettings.tsx; `tests/ui-database-views.test.mjs` (bars, donut, number, legend, drill-down, PNG and SVG) |

## What is still needed for the partial ones

- `db.drop-files`: Tauri takes file drops from the page unless the main window is built with `.disable_drag_drop_handler()` (`src-tauri/src/main.rs`). All other dragging uses pointer events and does not depend on it.
- `prop.text`: mentions in a cell need an inline mention in the `RichText` type.
- `view.map`: a tile server or an offline map.
- `view.feed`: reactions on a page need a place in the comment store.
- `db.archived-view`: a store that keeps an archive apart from the trash.
