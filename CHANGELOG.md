# Changelog

## 0.3.19 (2026-12-07)

- macOS: the Tauri shell compiles and runs (`npm run desktop:dev`). Windows-only native code
  (WebView2, DWM, UI Automation, WASAPI meeting capture, Windows OCR, PDF printing) is now
  behind `cfg(windows)`; macOS builds use their own paths or report the feature as unavailable.
- macOS window: system traffic lights over the page, under-window vibrancy that stays active,
  the window appearance pinned to LocalFlow's theme, no Windows caption buttons. The first
  sidebar row holds the sidebar toggle and back/forward history, as in the macOS app 0.1.118.
- macOS profile is `~/Library/Application Support/LocalFlow`, the folder the earlier macOS
  app used, so notes and settings carry over. The Node host runs in its own process group and
  is stopped with it.
- macOS global shortcuts and paste use the Swift helper `runtime/tools/localflow-input`
  (same JSON-lines protocol as `backend/hotkey_watcher.py`).
- macOS screen capture for Niwa uses `screencapture` (Screen Recording permission).
- Meetings on macOS say that meeting audio recording is Windows-only for now, instead of
  failing; startup no longer reports a meeting recovery error there.
- Shared files changed (retest on Windows): `desktop/service.cjs`, `host/runtime-config.cjs`,
  `src/main.tsx`, `src/App.tsx`, `src/styles/layout.css`. Windows code paths are unchanged;
  `cargo check --target x86_64-pc-windows-msvc` passes without warnings.

## 0.3.18 (2026-12-07)

- Merged the macOS dictation work from `main` (35c6086) into the Tauri line. Shared code now
  carries the macOS paths: playback through `afplay`, CPU voice cloning for XTTS and OmniVoice,
  per-platform lookup of the Codex binary, Python and voice environments, and Ctrl + Option as
  the Niwa shortcut on macOS.
- The desktop service keeps the worker's last transcription config and answers
  `get-transcription-config` with it.
- Settings show the active model cache and data folder instead of fixed Windows paths.
- The voice runtime check asks each engine only for its own reference audio and accepts the
  paths set in `LOCALFLOW_XTTS_REFERENCE_AUDIO` and `LOCALFLOW_OMNIVOICE_REFERENCE_AUDIO`.
- The Electron shell files from the macOS commit are not part of this line. The last macOS
  Electron build is tagged `mac-electron-0.1.118`. The Tauri shell does not run on macOS yet.
