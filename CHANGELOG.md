# Changelog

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
