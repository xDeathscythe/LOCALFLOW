# Note anywhere and the notch springs

**Control + Option + N** on macOS and **Ctrl + Alt + N** on Windows open a small note above the app in use, including full-screen apps. It has the keyboard at once. The shortcut or **Esc** closes it and the keyboard returns to the previous app. When the note is open but another window has the keyboard, the shortcut goes to the note first. Change the shortcut under **Shortcuts → Note anywhere**.

The note is a page of the normal Notes store, created with the first character and named after its first line; rename it in Notes and it keeps that name. It saves while you type and when it closes. If saving fails, the note stays open with the error. If the same page was changed in Notes meanwhile, both versions are kept as separate pages. Opening again within five minutes continues the same note, later a new one starts; **Cmd/Ctrl + N** starts one at once. The editor is the one from Notes: paste images, or type `/` for blocks.

In the dark and light themes the note has the same glass as the sidebar, clipped to its rounded shape; the static themes are solid. Windows blurs without tinting, so its glass note has a stronger tint than the sidebar to keep text readable.

## Shortcuts that share keys

Ctrl + Option is also the Niwa shortcut on macOS. A shortcut that is the beginning of a longer one now waits 0.2 seconds for the rest, so Ctrl + Option + N never starts Niwa. Shortcuts without a longer variant start at once, as before. The letter of the note shortcut reaches neither the app below nor the note.

Windows reports AltGr as Ctrl + Alt. The keyboard helper recognises AltGr by its scan code and no longer counts it as Ctrl, so AltGr + N still types `}` or `ń`. A shortcut recorded with AltGr is stored as `AltGr + key`; one recorded in an earlier version needs a real Ctrl + Alt, or recording again.

## Springs

`public/spring.js` holds the four springs (response in seconds / damping): grow .36/.8, shrink .3/.94, select .22/.86, reveal .28/.92. Leaving content fades in 90 ms. It uses the closed-form solution, so an interrupted movement keeps its position and speed, and asks for frames only while something moves. `public/edge-shape.js` draws the notch as one outline: a small pill, the rail with three buttons, or a nearly square card beside that rail. It meets the screen edge with the round curve of the original notch above and below (18.5 px high, 15.5 px wide on every open shape), and the selected button is marked by a pill. The native window is slightly larger than the shape for the overshoot and keeps its size until the shape has folded (`src-tauri/src/edge.rs`). On Windows the window region follows the shape about 50 ms ahead, so a growing notch is not cut. With reduced motion everything changes at once.

## Checks

- `npm run test:edge`, `npm run test:hotkeys`, `npm run test:shortcuts`
- `npm run build:release && npm run test:quick-note`
- macOS: `npm run test:native:quick-note:mac -- [shell] [--full-screen] [--keyboard]` drives a built shell with its own profile and waits until nobody is using the computer.
- Windows: `npm run test:native:quick-note`, `npm run test:native:edge`, `npm run test:native:meetings` and `npm run test:native:glass`.
