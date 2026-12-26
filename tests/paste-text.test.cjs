const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createPasteHandler } = require("../host/paste-text.cjs");

async function main() {
  const worker = new EventEmitter();
  let command;
  let callback;
  let clipboardText;
  worker.stdin = { writable: true, write(line, done) { command = JSON.parse(line); callback = done; } };
  const paste = createPasteHandler({ getWorker: () => worker, clipboard: {
    writeText(text) { clipboardText = text; },
    async writeAudio(path) { if (path !== "音声.webm") throw new Error("Recording unavailable"); return 45; },
  }, timeoutMs: 30 });
  assert.equal(await paste(" "), false);
  let pending = paste("日本語");
  await assert.rejects(paste("overlap"), /already in progress/);
  await assert.rejects(paste("音声.webm", "audio"), /already in progress/);
  assert.equal(clipboardText, "日本語");
  worker.emit("paste-result", { id: "unrelated", ok: true });
  worker.emit("paste-result", { id: command.id, ok: true });
  assert.equal(await pending, true);
  command = null;
  await assert.rejects(paste("missing", "audio"), /Recording unavailable/);
  assert.equal(command, null, "Never paste stale clipboard contents after a failed file copy");
  pending = paste("音声.webm", "audio");
  await Promise.resolve();
  assert.equal(command.type, "paste");
  assert.equal(command.sequence, 45);
  assert.equal(clipboardText, "日本語");
  worker.emit("paste-result", { id: command.id, ok: true });
  assert.equal(await pending, true);
  pending = assert.rejects(paste("exit"), /helper stopped/);
  worker.emit("exit", 1);
  await pending;
  pending = assert.rejects(paste("write failure"), /broken pipe/);
  callback(new Error("broken pipe"));
  await pending;
  pending = assert.rejects(paste("native failure"), /Windows blocked input/);
  worker.emit("paste-result", { id: command.id, ok: false, error: "Windows blocked input" });
  await pending;
  await assert.rejects(paste("timeout"), /timed out/);
  assert.equal(worker.listenerCount("paste-result"), 0);
  assert.equal(worker.listenerCount("exit"), 0);
  assert.equal(worker.listenerCount("error"), 0);
  worker.stdin.writable = false;
  await assert.rejects(paste("unavailable"), /unavailable/);
  assert.equal(clipboardText, "unavailable");
  worker.stdin.writable = true;
  let revision = 0, previous;
  const guarded = createPasteHandler({
    getWorker: () => worker, restoreMs: 10,
    clipboard: {
      writeText(text) { previous = clipboardText; clipboardText = text; return ++revision; },
      finish(change, restore) { if (restore && change === revision) clipboardText = previous; },
    },
  });
  clipboardText = "before";
  pending = guarded("transcript");
  assert.equal(command.change, revision);
  assert.equal(clipboardText, "transcript");
  worker.emit("paste-result", { id: command.id, ok: true });
  await pending;
  assert.equal(clipboardText, "before");
  pending = guarded("again");
  worker.emit("paste-result", { id: command.id, ok: true });
  revision++; clipboardText = "new copy";
  await pending;
  assert.equal(clipboardText, "new copy");
  pending = assert.rejects(guarded("keep me"), /transcript is on the clipboard/);
  worker.emit("paste-result", { id: command.id, ok: false });
  await pending;
  assert.equal(clipboardText, "keep me");
  pending = assert.rejects(guarded("older"), /^Error: Clipboard changed before paste\.$/);
  worker.emit("paste-result", { id: command.id, ok: false, clipboardChanged: true, error: "Clipboard changed before paste." });
  await pending;
  console.log("Paste acknowledgements, Unicode, overlap, timeout, exit and write failures passed");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
