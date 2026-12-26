const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

function postPaste(worker, changes, timeoutMs) {
  if (!worker?.stdin?.writable) throw new Error('Keyboard helper is unavailable');
  return new Promise((resolve, reject) => {
    const id = randomUUID();
    const finish = error => {
      clearTimeout(timer);
      worker.off('paste-result', onResult);
      worker.off('exit', onExit);
      worker.off('error', finish);
      if (error) reject(error);
      else resolve();
    };
    const onResult = result => {
      if (result.id !== id) return;
      if (result.ok) return finish();
      const error = new Error(result.error || 'Paste failed');
      error.clipboardChanged = result.clipboardChanged === true;
      finish(error);
    };
    const onExit = () => finish(new Error('Keyboard helper stopped before paste completed'));
    const timer = setTimeout(() => finish(new Error('Paste timed out')), timeoutMs);
    worker.on('paste-result', onResult);
    worker.once('exit', onExit);
    worker.once('error', finish);
    try {
      worker.stdin.write(JSON.stringify({ type: 'paste', id, ...changes }) + '\n', error => { if (error) finish(error); });
    } catch (error) { finish(error); }
  });
}

function createPasteHandler({ clipboard, getWorker, timeoutMs = 3000, restoreMs = 350 }) {
  let busy = false;
  return async function pasteText(text, format = 'text') {
    if (typeof text !== 'string' || !text.trim()) return false;
    if (busy) throw new Error('A paste is already in progress');
    busy = true;
    try {
      if (format === 'audio') {
        const worker = getWorker();
        if (!worker?.stdin?.writable) throw new Error('Keyboard helper is unavailable');
        const sequence = await clipboard.writeAudio(text);
        await postPaste(worker, { sequence }, timeoutMs);
        return true;
      }
      // Copy first, even when the helper is missing or fails to start.
      const prepared = clipboard.writeText(text);
      const change = prepared?.then ? await prepared : prepared;
      try {
        await postPaste(getWorker(), { change }, timeoutMs);
      } catch (error) {
        await clipboard.finish?.(change, false);
        if (error.clipboardChanged) throw error;
        throw new Error(`Automatic paste failed. Your transcript is on the clipboard. ${error.message}`);
      }
      // The helper acknowledges posting the keys. Give the target time to read the clipboard.
      if (clipboard.finish) {
        await delay(restoreMs);
        await clipboard.finish(change, true);
      }
      return true;
    } finally {
      busy = false;
    }
  };
}

module.exports = { createPasteHandler };
