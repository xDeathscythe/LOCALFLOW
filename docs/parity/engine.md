# Engine: what the store can do

Data side of the database sections of `docs/notion-features-raw.md`. "done" means that the store side is complete and tested; what the user sees is the work of the database interface. "interface only" rows need nothing from the store.

Speed with 49 990 rows that each have a page (`npm run test:databases:performance`, Apple silicon under load): first page 3 ms, filter 85 ms, search 540 ms, group with sums 154 ms, chart 195 ms, sort by a rollup 157 ms, cell write 2 ms, 1 000 rows edited 34 ms, add a row 126 ms, open the store 124 ms.

## Databases: structure

| id | status | where and proof |
| --- | --- | --- |
| db.create | done | `databaseLinked`, `databaseImportCsv`, `databaseTemplateCreate`, create; `tests/database-views.test.mjs` `tests/database-transfer.test.mjs` |
| db.inline-full | interface only | interface, no store work |
| db.title-desc-icon | done | metadata.description; title and icon belong to the page |
| db.row-page | done | children pages of the database; `tests/database-features.test.mjs` |
| db.new-row | done | `databasePageAction add` with viewId, group, subgroup, view, parentRow; `tests/database-views.test.mjs` |
| db.new-row-esc | done | `databaseRowsRemove`; `tests/database-features.test.mjs` |
| db.row-menu | done | `databasePageAction`, `databaseRowsMove/Duplicate/Remove`; `tests/database-features.test.mjs` `tests/database-transfer.test.mjs` |
| db.bulk-edit | done | `databaseRowsEdit/Move/Duplicate/Remove`; `tests/database-transfer.test.mjs` |
| db.lock | done | metadata.locked, checked on every write; `tests/database-transfer.test.mjs` |
| db.duplicate | done | `databaseDuplicate({content})`; `tests/database-transfer.test.mjs` |
| db.data-sources | done | `databaseAddSource`, `databaseRemoveSource`, `sources`; `tests/database-views.test.mjs` |
| db.linked | done | `databaseLinked`, views with sourceId; `tests/database-views.test.mjs` |
| db.convert-from-table | done | `databaseFromTable`; `tests/database-transfer.test.mjs` |
| db.convert-to-tasks | done | `databaseTasks`; `tests/database-automations.test.mjs` |
| db.search | done | titles, values, linked titles, formatted dates and results; `tests/database-views.test.mjs` |
| db.load-limit | done | view.limit, offset, group paging; `tests/database-views.test.mjs` |
| db.drop-files | done | rows through `databasePageAction add` / `databasePasteRows`; dropping itself is interface work |
| db.paste-rows | done | `databasePasteRows`, `databaseFill`; `tests/database-transfer.test.mjs` |
| db.csv-merge | done | `databaseImportCsv` with preview, mapping, key; `tests/database-transfer.test.mjs` |
| db.archived-view | done | `databaseArchive`, `databaseArchiveList` (database-archive.mjs): archived rows keep their pages (presentation.archived, the archive of the workspace) and leave every view; `databasePage` with `archived: true` shows only them; deleted rows stay in the trash (`databaseArchived`); `tests/database-parity.test.mjs` |
| db.deleted-props | done | DatabasePatch.restoreProperty / purgeProperty, `databaseSource().deletedProperties`; `tests/database-views.test.mjs` |
| db.settings-menu | interface only | interface, no store work |
| db.suggested-props | interface only | interface, no store work |
| db.page-history | done | `databaseHistory`, `databaseVersion`, `databaseRestoreVersion` (2 000 steps or 30 MB per database); `tests/database-transfer.test.mjs` |
| db.limits | done | 500 properties, 50 000 rows, 100 views, 50 MB (`database-schema.mjs`) |
| db.build-with-ai | missing | belongs to the AI area (`aiRun`); the store takes the result as a normal patch |
| db.gallery-templates | interface only | interface, no store work |
| db.wiki-views | done | the views are normal views; "Pages I own" is a person filter on {me:true}; `tests/database-parity.test.mjs` |

## Row pages and layouts

| id | status | where and proof |
| --- | --- | --- |
| row.peek | interface only | interface, no store work |
| row.peek-nav | done | `neighbors`; `tests/database-pagination.test.mjs` |
| row.props-visibility | done | metadata.layout, cleaned when a property is deleted; drawing is interface work |
| row.props-reorder | interface only | interface, no store work |
| row.layout-builder | done | metadata.layout, cleaned when a property is deleted; drawing is interface work |
| row.layout-pinned | done | metadata.layout, cleaned when a property is deleted; drawing is interface work |
| row.layout-group | done | metadata.layout, cleaned when a property is deleted; drawing is interface work |
| row.layout-panel | done | metadata.layout, cleaned when a property is deleted; drawing is interface work |
| row.layout-modules | done | metadata.layout, cleaned when a property is deleted; drawing is interface work |
| row.layout-tabs | done | metadata.layout, cleaned when a property is deleted; drawing is interface work |
| row.layout-options | done | metadata.layout, cleaned when a property is deleted; drawing is interface work |
| row.relation-section | done | metadata.layout, cleaned when a property is deleted; drawing is interface work |
| row.copy-value | interface only | interface, no store work |

## Properties

| id | status | where and proof |
| --- | --- | --- |
| prop.title | done | page title and row value stay equal; `tests/database-transfer.test.mjs` |
| prop.text | done | `coerceValue`, `formatValue`, stored as text or RichText; `tests/database-formulas.test.mjs` |
| prop.number | done | `formatNumber`: every ISO 4217 code plus plain, comma, percent, bitcoin; `tests/database-formulas.test.mjs` |
| prop.number-format | done | `formatNumber`: every ISO 4217 code plus plain, comma, percent, bitcoin; `tests/database-formulas.test.mjs` |
| prop.number-decimals | done | `formatNumber`: every ISO 4217 code plus plain, comma, percent, bitcoin; `tests/database-formulas.test.mjs` |
| prop.number-visual | done | property.display, `numberShare`; drawing is interface work |
| prop.select | done | `tests/database-views.test.mjs` |
| prop.multi-select | done | `tests/database-views.test.mjs` |
| prop.options-edit | done | properties patch, DatabasePatch.renameOption (rows, filters, groups, templates, automations, formulas, linked views); `tests/database-views.test.mjs` |
| prop.status | done | `tests/database-views.test.mjs` |
| prop.date | done | DateValue, local time, zones, ranges; `tests/database-formulas.test.mjs` |
| prop.date-format | done | DateValue, local time, zones, ranges; `tests/database-formulas.test.mjs` |
| prop.date-reminder | done | stored in DateValue.reminder; sending belongs to the workspace area |
| prop.date-natural | partial | `readDateText` reads written dates (December 25, 2026 10:30 AM, 25.12.2026, a → b); words such as "tomorrow 5pm" are read by the date picker |
| prop.date-shift-click | interface only | interface, no store work |
| prop.checkbox | done | `tests/database-views.test.mjs` |
| prop.url | done | `coerceValue`, `formatValue`, stored as text or RichText; `tests/database-formulas.test.mjs` |
| prop.email | done | `coerceValue`, `formatValue`, stored as text or RichText; `tests/database-formulas.test.mjs` |
| prop.phone | done | `coerceValue`, `formatValue`, stored as text or RichText; `tests/database-formulas.test.mjs` |
| prop.files | done | `coerceValue`, `formatValue`, stored as text or RichText; `tests/database-formulas.test.mjs` |
| prop.person | partial | people are local names, {me:true}, limit one, default; groups and notices to others need accounts of other people |
| prop.relation | done | `databaseTwoWay`, both sides in one transaction, also on delete, copy and restore; `tests/database-features.test.mjs` |
| prop.relation-twoway | done | `databaseTwoWay`, both sides in one transaction, also on delete, copy and restore; `tests/database-features.test.mjs` |
| prop.relation-self | done | `databaseTwoWay`, both sides in one transaction, also on delete, copy and restore; `tests/database-features.test.mjs` |
| prop.relation-limit | done | `databaseTwoWay`, both sides in one transaction, also on delete, copy and restore; `tests/database-features.test.mjs` |
| prop.relation-shown-props | done | shownProperties come with `related` |
| prop.relation-picker | done | `databaseOptions`, `databasePageAction add`; the picker is interface work |
| prop.rollup | done | all aggregations; `tests/database-views.test.mjs` |
| prop.rollup-fns | done | all aggregations; `tests/database-views.test.mjs` |
| prop.rollup-format | done | `formatValue` for rollups; `tests/database-formulas.test.mjs` |
| prop.formula | done | `tests/database-formulas.test.mjs` `tests/database-views.test.mjs` |
| prop.created-time | done | stamped on every write path, older rows use the time of their page; `tests/database-upgrade.test.mjs` `tests/database-views.test.mjs` |
| prop.created-by | done | stamped on every write path, older rows use the time of their page; `tests/database-upgrade.test.mjs` `tests/database-views.test.mjs` |
| prop.edited-time | done | stamped on every write path, older rows use the time of their page; `tests/database-upgrade.test.mjs` `tests/database-views.test.mjs` |
| prop.edited-by | done | stamped on every write path, older rows use the time of their page; `tests/database-upgrade.test.mjs` `tests/database-views.test.mjs` |
| prop.unique-id | done | numbers are never used twice; `tests/database-features.test.mjs` |
| prop.button | done | `tests/database-features.test.mjs` |
| prop.place | done | stored, shown, filtered, grouped; address search (Nominatim, after opt-in) and current location in the place editor, see docs/parity/database-ui.md |
| prop.verification | done | expiry works by the clock; `tests/database-views.test.mjs` `tests/database-formulas.test.mjs` |
| prop.connected | partial | Settings → Connections with the own key, see docs/parity/connect.md: A web address in a database cell shows the live state of what it names: pull request, Figma file, Zendesk ticket, and every other link of block.link-preview, one answer per address shared for three minutes, at most three asked at a time; a switch on the URL property turns it off (`LiveState`, `liveState: false`; ui-connect "live-cells", connect-services). A GitHub pull request that names a task ID writes its address into a chosen URL property of the task (`connectSyncRule`). Google Drive files are not built: LocalFlow reads Drive only through a Google sign-in it does not have for files. |
| prop.ai-autofill | missing | settings are stored (property.autofill); running belongs to the AI area (`autofillRun`) |
| prop.ai-agent-autofill | missing | settings are stored (property.autofill); running belongs to the AI area (`autofillRun`) |
| prop.add | interface only | interface, no store work |
| prop.rename | done | formulas follow the new name; `tests/database-views.test.mjs` |
| prop.icon | done | stored with the property |
| prop.description | done | stored with the property |
| prop.change-type | done | `databaseConvertProperty` with a preview of what is lost; `tests/database-features.test.mjs` |
| prop.duplicate | done | DatabasePatch.copyProperty; `tests/database-pagination.test.mjs` |
| prop.delete | done | values stay for restoring; `tests/database-views.test.mjs` |
| prop.access | not applicable | needs other people |

## Views: general

| id | status | where and proof |
| --- | --- | --- |
| view.multiple | done | views in the patch; `tests/database-views.test.mjs` |
| view.icon | done | stored with the view, checked and cleaned; drawing is interface work |
| view.description | done | stored with the view, checked and cleaned; drawing is interface work |
| view.tab-display | interface only | interface, no store work |
| view.copy-link | interface only | interface, no store work |
| view.switch-layout | done | views in the patch; `tests/database-views.test.mjs` |
| view.copy-existing | done | views in the patch; `tests/database-views.test.mjs` |
| view.prop-visibility | done | views in the patch; `tests/database-views.test.mjs` |
| view.wrap | done | stored with the view, checked and cleaned; drawing is interface work |
| view.page-icon | done | stored with the view, checked and cleaned; drawing is interface work |
| view.open-pages-in | done | stored with the view, checked and cleaned; drawing is interface work |
| view.load-limit | done | view.limit; `tests/database-views.test.mjs` |
| view.conditional-color | done | colour rules use every filter operator, over computed values; `tests/database-views.test.mjs` |
| view.personal-changes | done | request.view previews unsaved changes; `tests/database-views.test.mjs` |
| view.show-title | done | stored with the view, checked and cleaned; drawing is interface work |
| view.drag-rows | done | DatabasePatch.reorder with beforeId or afterId; `tests/database-transfer.test.mjs` |

## Views: layouts

| id | status | where and proof |
| --- | --- | --- |
| view.table | done | `tests/database-views.test.mjs` |
| view.table-columns | done | stored with the view, checked and cleaned; drawing is interface work |
| view.table-freeze | done | stored with the view, checked and cleaned; drawing is interface work |
| view.table-vertical-lines | done | stored with the view, checked and cleaned; drawing is interface work |
| view.table-row-lines | done | stored with the view, checked and cleaned; drawing is interface work |
| view.table-calc | done | over all rows of the view and per group; `tests/database-views.test.mjs` |
| view.table-fill | done | `databasePasteRows`, `databaseFill`; `tests/database-transfer.test.mjs` |
| view.table-cells | done | `databasePasteRows`, `databaseFill`; `tests/database-transfer.test.mjs` |
| view.board | done | `tests/database-views.test.mjs` |
| view.board-drag | done | `groupValue`, group.order; `tests/database-views.test.mjs` |
| view.board-subgroup | done | `tests/database-views.test.mjs` |
| view.board-color | done | stored with the view, checked and cleaned; drawing is interface work |
| view.board-column-menu | done | `groupValue`, group.order; `tests/database-views.test.mjs` |
| view.board-calc | done | `tests/database-views.test.mjs` |
| view.board-edit-props | interface only | interface, no store work |
| view.card-preview | done | rows[].page with cover, icon and text preview |
| view.card-size | done | stored with the view, checked and cleaned; drawing is interface work |
| view.card-fit | done | stored with the view, checked and cleaned; drawing is interface work |
| view.card-layout | done | stored with the view, checked and cleaned; drawing is interface work |
| view.gallery | interface only | interface, no store work |
| view.list | interface only | interface, no store work |
| view.calendar | done | `tests/database-views.test.mjs` |
| view.calendar-range | done | `tests/database-views.test.mjs` |
| view.calendar-weekends | done | stored with the view, checked and cleaned; drawing is interface work |
| view.calendar-drag | interface only | interface, no store work |
| view.calendar-nodate | done | `tests/database-views.test.mjs` |
| view.calendar-nav | done | `tests/database-views.test.mjs` |
| view.timeline | done | `tests/database-views.test.mjs` |
| view.timeline-zoom | done | stored with the view, checked and cleaned; drawing is interface work |
| view.timeline-table | done | stored with the view, checked and cleaned; drawing is interface work |
| view.timeline-drag | interface only | interface, no store work |
| view.timeline-deps | done | dependencies: `tests/database-features.test.mjs` |
| view.feed | done | rows[].page with cover, icon and text preview |
| view.map | done | rows and places are delivered, map views get sub-items too; the picture is drawn by the interface from a built-in outline; `tests/database-parity.test.mjs` |
| view.custom | done | view type `custom` with `custom.code` (at most 200 000 characters), `height`, `edits`, checked by the store; `tests/database-parity.test.mjs` |
| view.form | done | `databaseFormSubmit`; `tests/database-features.test.mjs` |
| view.dashboard | done | widgets are views of the database, up to 12, also of other sources; filters over several widgets through request.view; `tests/database-views.test.mjs` |
| view.dashboard-edit | interface only | interface, no store work |
| view.dashboard-filter | done | widgets are views of the database, up to 12, also of other sources; filters over several widgets through request.view; `tests/database-views.test.mjs` |

## Filters

| id | status | where and proof |
| --- | --- | --- |
| filter.quick | interface only | interface, no store work |
| filter.advanced | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.text | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.number | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.select | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.multi-select | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.status | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.date | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.date-start-end | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.date-values | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.date-within | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.checkbox | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.person | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.relation | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.relation-self | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.files | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.formula | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.rollup | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.verification | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.place | done | `compileFilter`; `tests/database-views.test.mjs` |
| filter.subitems | done | `compileFilter`; `tests/database-views.test.mjs` |

## Sorts and groups

| id | status | where and proof |
| --- | --- | --- |
| sort.property | done | `sortRows` / `groupRows`; `tests/database-views.test.mjs` |
| sort.logic | done | `sortRows` / `groupRows`; `tests/database-views.test.mjs` |
| sort.manual | done | `sortRows` / `groupRows`; `tests/database-views.test.mjs` |
| sort.save | done | stored views and request.view; `tests/database-views.test.mjs` |
| group.any-view | done | `sortRows` / `groupRows`; `tests/database-views.test.mjs` |
| group.by-type | done | `sortRows` / `groupRows`; `tests/database-views.test.mjs` |
| group.by-date | done | `sortRows` / `groupRows`; `tests/database-views.test.mjs` |
| group.by-text | done | `sortRows` / `groupRows`; `tests/database-views.test.mjs` |
| group.by-number | done | `sortRows` / `groupRows`; `tests/database-views.test.mjs` |
| group.sort | done | `sortRows` / `groupRows`; `tests/database-views.test.mjs` |
| group.hide | done | `sortRows` / `groupRows`; `tests/database-views.test.mjs` |
| group.new | done | new option in the properties patch |
| group.toggle-all | done | group.collapsed; `tests/database-views.test.mjs` |

## Sub-items, dependencies, sprints

| id | status | where and proof |
| --- | --- | --- |
| sub.enable | done | `databaseSubitems` / `databaseDependencies`; `tests/database-features.test.mjs` |
| sub.display | done | `databaseSubitems` / `databaseDependencies`; `tests/database-features.test.mjs` |
| sub.add | done | `databaseSubitems` / `databaseDependencies`; `tests/database-features.test.mjs` |
| sub.toggle-column | done | `databaseSubitems` / `databaseDependencies`; `tests/database-features.test.mjs` |
| sub.duplicate-delete | done | `databaseSubitems` / `databaseDependencies`; `tests/database-features.test.mjs` |
| dep.enable | done | `databaseSubitems` / `databaseDependencies`; `tests/database-features.test.mjs` |
| dep.shift | done | `databaseSubitems` / `databaseDependencies`; `tests/database-features.test.mjs` |
| dep.weekends | done | `databaseSubitems` / `databaseDependencies`; `tests/database-features.test.mjs` |
| sprint.enable | done | `databaseSprints`, `databaseSprintComplete`; `tests/database-automations.test.mjs` |
| sprint.settings | done | `databaseSprints`, `databaseSprintComplete`; `tests/database-automations.test.mjs` |
| sprint.complete | done | `databaseSprints`, `databaseSprintComplete`; `tests/database-automations.test.mjs` |

## Database templates

| id | status | where and proof |
| --- | --- | --- |
| tmpl.create | done | `databaseTemplate*`, `databaseTick`; `tests/database-features.test.mjs` |
| tmpl.default | done | `databaseTemplate*`, `databaseTick`; `tests/database-features.test.mjs` |
| tmpl.repeat | done | `databaseTemplate*`, `databaseTick`; `tests/database-features.test.mjs` |
| tmpl.manage | done | `databaseTemplate*`, `databaseTick`; `tests/database-features.test.mjs` |
| tmpl.dynamic | done | `databaseTemplate*`, `databaseTick`; `tests/database-features.test.mjs` |
| tmpl.nested | done | `databaseTemplate*`, `databaseTick`; `tests/database-features.test.mjs` |
| tmpl.linked-filter | done | `databaseTemplate*`, `databaseTick`; `tests/database-features.test.mjs` |

## Formulas: editor and language

| id | status | where and proof |
| --- | --- | --- |
| formula.editor | partial | data side: `formulaCheck` (type, value, error with position), `formulaFunctions`; the editor itself is interface work |
| formula.multiline | done | `formulaCheck`, `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.preview | done | `formulaCheck`, `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.dot | done | `formulaCheck`, `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.rich-output | done | `formulaCheck`, `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.relation-access | done | `formulaCheck`, `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.current-index | done | `formulaCheck`, `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.prop | done | `formulaCheck`, `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.op-math | done | `formulaCheck`, `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.op-compare | done | `formulaCheck`, `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.op-logic | done | `formulaCheck`, `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.op-ternary | done | `formulaCheck`, `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.const-bool | done | `formulaCheck`, `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.lists | done | `formulaCheck`, `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.in-actions | done | `formulaCheck`, `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.format-result | done | `formulaCheck`, `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.ai | missing | belongs to the AI area; `formulaCheck` can check what a model writes |
| formula.type-error | done | `formulaCheck`, `formula-language.mjs`; `tests/database-formulas.test.mjs` |

## Formulas: functions

| id | status | where and proof |
| --- | --- | --- |
| formula.fn.if | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.ifs | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.empty | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.length | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.substring | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.contains | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.test | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.match | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.replace | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.replaceAll | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.lower | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.upper | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.trim | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.repeat | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.link | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.style | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.unstyle | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.format | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.formatNumber | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.add | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.subtract | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.multiply | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.divide | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.mod | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.pow | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.min | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.max | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.sum | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.median | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.mean | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.abs | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.round | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.ceil | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.floor | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.sqrt | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.cbrt | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.exp | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.ln | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.log10 | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.log2 | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.sign | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.pi | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.e | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.toNumber | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.now | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.today | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.minute | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.hour | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.day | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.date | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.week | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.month | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.year | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.dateAdd | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.dateSubtract | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.dateBetween | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.dateRange | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.dateStart | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.dateEnd | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.timestamp | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.fromTimestamp | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.formatDate | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.parseDate | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.name | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.email | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.at | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.first | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.last | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.slice | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.concat | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.sort | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.reverse | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.join | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.split | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.unique | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.includes | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.find | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.findIndex | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.filter | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.some | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.every | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.map | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.flat | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.id | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.equal | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.unequal | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.let | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |
| formula.fn.lets | done | `formula-language.mjs`; `tests/database-formulas.test.mjs` |

## Automations

| id | status | where and proof |
| --- | --- | --- |
| auto.create | done | `database-automations.mjs`; `tests/database-automations.test.mjs` |
| auto.any-all | done | `database-automations.mjs`; `tests/database-automations.test.mjs` |
| auto.trigger.page-added | done | `database-automations.mjs`; `tests/database-automations.test.mjs` |
| auto.trigger.property-edited | done | `database-automations.mjs`; `tests/database-automations.test.mjs` |
| auto.trigger.property-value | done | `database-automations.mjs`; `tests/database-automations.test.mjs` |
| auto.trigger.schedule | done | `database-automations.mjs`; `tests/database-automations.test.mjs` |
| auto.action.edit-property | done | `database-automations.mjs`; `tests/database-automations.test.mjs` |
| auto.action.add-page | done | `database-automations.mjs`; `tests/database-automations.test.mjs` |
| auto.action.edit-pages | done | `database-automations.mjs`; `tests/database-automations.test.mjs` |
| auto.action.archive-pages | done | `database-automations.mjs`; `tests/database-automations.test.mjs` |
| auto.action.notify | partial | shown on this computer (`notes-effects`); notices to other people need accounts |
| auto.action.mail | done | Settings → Connections with the own key, see docs/parity/connect.md: "Send by itself" sends through the own mail server (SMTP over TLS or STARTTLS, app password): to, cc, bcc, subject, message, sender name, reply-to; without a mail server, or when sending fails, the draft opens as before (`database-actions.mjs`, `database-host.cjs`, `smtp.cjs`; test:connect "mail", "Slack: … automations and buttons"). |
| auto.action.webhook | done | `database-host.cjs`: checked addresses, headers, five per list, pauses on failure; `tests/database-automations.test.mjs` |
| auto.action.slack | done | Settings → Connections with the own key, see docs/parity/connect.md: Action "Send a Slack message" with message and channel; sent by the host through the Slack connection, failures as a notice and an automation error (test:connect). |
| auto.action.variables | done | `database-automations.mjs`; `tests/database-automations.test.mjs` |
| auto.action.confetti | done | `database-automations.mjs`; `tests/database-automations.test.mjs` |
| auto.mentions | done | `database-automations.mjs`; `tests/database-automations.test.mjs` |
| auto.manage | done | `database-automations.mjs`; `tests/database-automations.test.mjs` |
| auto.errors | done | `database-automations.mjs`; `tests/database-automations.test.mjs` |

## Buttons

| id | status | where and proof |
| --- | --- | --- |
| btn.page | done | `database-actions.mjs`, `runActions`; `tests/database-features.test.mjs` |
| btn.db | done | `database-actions.mjs`, `runActions`; `tests/database-features.test.mjs` |
| btn.action.insert | done | `database-actions.mjs`, `runActions`; `tests/database-features.test.mjs` |
| btn.action.add-page | done | `database-actions.mjs`, `runActions`; `tests/database-features.test.mjs` |
| btn.action.edit-pages | done | `database-actions.mjs`, `runActions`; `tests/database-features.test.mjs` |
| btn.action.edit-this | done | `database-actions.mjs`, `runActions`; `tests/database-features.test.mjs` |
| btn.action.confirm | done | `database-actions.mjs`, `runActions`; `tests/database-features.test.mjs` |
| btn.action.open | done | `database-actions.mjs`, `runActions`; `tests/database-features.test.mjs` |
| btn.action.notify | partial | shown on this computer (`notes-effects`); notices to other people need accounts |
| btn.action.mail | done | Settings → Connections with the own key, see docs/parity/connect.md: As auto.action.mail, for database buttons and buttons on a page; the host sends at once after the press. |
| btn.action.webhook | done | `database-host.cjs`: checked addresses, headers, five per list, pauses on failure; `tests/database-automations.test.mjs` |
| btn.action.slack | done | Settings → Connections with the own key, see docs/parity/connect.md: As auto.action.slack, for database buttons and buttons on a page. |
| btn.action.variables | done | `database-actions.mjs`, `runActions`; `tests/database-features.test.mjs` |
| btn.multi-step | done | actions run in order; `tests/database-features.test.mjs` |
| btn.trigger-automation | done | `database-actions.mjs`, `runActions`; `tests/database-features.test.mjs` |

## Forms

| id | status | where and proof |
| --- | --- | --- |
| form.create | done | stored in view.form; `databaseFormSubmit`; `tests/database-features.test.mjs` |
| form.header | done | stored in view.form; `databaseFormSubmit`; `tests/database-features.test.mjs` |
| form.questions | done | stored in view.form; `databaseFormSubmit`; `tests/database-features.test.mjs` |
| form.question-options | done | stored in view.form; `databaseFormSubmit`; `tests/database-features.test.mjs` |
| form.conditional | done | stored in view.form; `databaseFormSubmit`; `tests/database-features.test.mjs` |
| form.submit-screen | done | stored in view.form; `databaseFormSubmit`; `tests/database-features.test.mjs` |
| form.preview | interface only | interface, no store work |
| form.share-web | not applicable | needs a public server |
| form.share-workspace | not applicable | needs other people |
| form.close | done | view.form.closed; `tests/database-features.test.mjs` |
| form.anonymous | not applicable | needs other people |
| form.branding | not applicable | LocalFlow shows no other brand |
| form.email-copy | not applicable | needs a public server |
| form.responses | done | answers are rows, they start automations like any new row; `tests/database-features.test.mjs` `tests/database-automations.test.mjs` |
| form.automations | done | answers are rows, they start automations like any new row; `tests/database-features.test.mjs` `tests/database-automations.test.mjs` |
| form.embed | not applicable | needs a public server |
| form.ai | missing | belongs to the AI area |

## Charts

| id | status | where and proof |
| --- | --- | --- |
| chart.vbar | done | `chartData`; `tests/database-views.test.mjs` |
| chart.hbar | done | `chartData`; `tests/database-views.test.mjs` |
| chart.line | done | `chartData`; `tests/database-views.test.mjs` |
| chart.donut | done | `chartData`; `tests/database-views.test.mjs` |
| chart.number | done | `chartData`; `tests/database-views.test.mjs` |
| chart.x | done | `chartData`; `tests/database-views.test.mjs` |
| chart.y | done | `chartData`; `tests/database-views.test.mjs` |
| chart.group-by | done | `chartData`; `tests/database-views.test.mjs` |
| chart.cumulative | done | `chartData`; `tests/database-views.test.mjs` |
| chart.color | done | stored in view.chart; drawing is interface work |
| chart.height | done | stored in view.chart; drawing is interface work |
| chart.grid | done | stored in view.chart; drawing is interface work |
| chart.axis-names | done | stored in view.chart; drawing is interface work |
| chart.labels | done | stored in view.chart; drawing is interface work |
| chart.line-style | done | stored in view.chart; drawing is interface work |
| chart.legend | done | stored in view.chart; drawing is interface work |
| chart.reference-line | done | stored in view.chart; drawing is interface work |
| chart.caption | done | stored in view.chart; drawing is interface work |
| chart.drilldown | done | `chartData`; `tests/database-views.test.mjs` |
| chart.export | interface only | interface, no store work |
| chart.limits | done | `chartData`; `tests/database-views.test.mjs` |
