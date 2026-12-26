# Working on LocalFlow

LocalFlow is one application on Windows and macOS (Tauri shell in `src-tauri/`, Node feature host in
`desktop/service.cjs` + `host/`, Python workers in `backend/`, React interface in `src/`). Make every change for
both systems in the same task and verify each one; what your computer cannot run is checked by the
"Windows and macOS" workflow. Say "not verified" for anything that was not built or run.

## Tests that open windows

`npm run test:native` and its variants open real LocalFlow windows on the screen. They run **only when a graphical
file changed**; do not run them by hand after every change.

- `scripts/graphical-tests.mjs` decides from the changed files. It holds the one list of graphical files; add a new
  graphical folder there. A version number alone does not count.
- Locally it compares with the last push. In GitHub Actions the job "Graphical changes" compares with the last green
  run of the branch, so a cancelled or failed run is never skipped over.
- By hand: `npm run test:native -- --force`, or start the workflow with "Run workflow" (graphical is on there).
  `node scripts/graphical-tests.mjs --check` only prints the decision.
- Every other test runs on every push as before. `npm run test:native:inference` tests the speech model and is started
  by hand before a release that touches it.
- `tests/native-notes.cjs` runs Notes in the built package on both systems through the shell's test hook
  (`src-tauri/src/test_driver.rs`, only with `LOCALFLOW_TEST_DRIVER=1` and a separate profile); `scripts/check-package.cjs`
  finds files and modules missing in a package. The workflow runs both.
- Use `tests/ui-harness.mjs` to try or test the interface: it runs the built interface with the real host in a hidden
  browser. New interface tests belong there, not in the window tests.
  `LOCALFLOW_TEST_LATE=300` lets the answers of the store come late and `LOCALFLOW_TEST_SLOW=6` slows the interface
  down: try a change that way, it shows what is lost on a busy computer.
- `npm run test:ui-crawl` presses every control of every screen in the Mac and Windows form and checks errors, dead
  controls, covered or cut-off text, names, Escape, keyboard and contrast in all four themes (`--deep` also every menu
  item). `npm run test:ui:notes-day` uses Notes for a long day, up to 2,000 pages. Both are in the workflow.

## Notes

- `src/lib/database.ts` is the database contract between store and interface. New fields are optional; notes and
  databases written by earlier versions must open unchanged. A change of stored data needs a tested migration.
- A notes feature is one module in `host/notes/`, listed in `host/notes/features.mjs` (runs in the notes worker, in a
  transaction) or `host/notes/host-features.cjs` (files, dialogs, network, language model), typed in
  `src/lib/notes-features.ts` and called with `window.localflow.notesCall(method, value)`.
- `docs/notion-features.md` lists every compared ability with its status. Update the row when you change one.

## Rules

- Never use the real profile, notes or settings: set `LOCALFLOW_USER_DATA` to a temporary folder and use made-up data.
  Never commit personal data or keys.
- Interface text is English. Keep the existing look: `src/styles/foundations.css` and `themes.css` hold the colors,
  and all four themes must work.
- Add the change to `CHANGELOG.md` under Unreleased.
