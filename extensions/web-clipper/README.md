# LocalFlow Web Clipper

Saves the page or the selection you are looking at to your notes in LocalFlow. It works with Chrome, Edge and other
Chromium browsers (version 111 or later) and with Firefox (version 121 or later), on Windows and macOS.

Install it from this folder, in the installed app under `extensions/web-clipper`:

- Chrome or Edge: open `chrome://extensions` or `edge://extensions`, turn on Developer mode, choose Load unpacked and
  select this folder.
- Firefox: open `about:debugging#/runtime/this-firefox`, choose Load Temporary Add-on and select `manifest.json`.
  Firefox removes temporary add-ons when it closes; a permanent installation needs a signature from Mozilla.

Connect it once: in LocalFlow open Notes, Settings, Web clipper, and create a code. Paste the code in the extension.
The code is valid for five minutes and for one browser.

The extension reads a page only after you click it, and sends it only to LocalFlow at `127.0.0.1` on this computer.
LocalFlow then fetches the pictures of the article from their website, so that the note works offline.
