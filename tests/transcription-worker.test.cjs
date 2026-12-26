const assert = require("assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { mock } = require("node:test");
const { createTranscriptionWorker, exitReason } = require("../host/transcription-worker.cjs");

async function main() {
  // A failure reaches the person as a sentence, not as a Python trace.
  assert.equal(exitReason(1, "Traceback (most recent call last):\n  File x\nModuleNotFoundError: No module named 'numpy'"), "The speech engine is incomplete: its part “numpy” is missing. Install LocalFlow again to repair it.");
  assert.match(exitReason(1, 'MemoryError'), /not enough memory/);
  assert.equal(exitReason(3, 'RuntimeError: CUDA failed'), 'The speech engine stopped unexpectedly (code 3): CUDA failed');
  assert.equal(exitReason(9, ''), 'The speech engine stopped unexpectedly (code 9).');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "localflow-worker-"));
  const script = path.join(dir, "worker.cjs");
  fs.writeFileSync(script, `
    require('readline').createInterface({input: process.stdin}).on('line', line => {
      const {id, action, params} = JSON.parse(line);
      if(action === 'exit') process.exit(7);
      if(action === 'cancel') return;
      console.log(JSON.stringify({id, type:'progress', stage:'started'}));
      setTimeout(() => console.log(JSON.stringify({id, type:'result', ok:true, data:{pid:process.pid, ...params}})), params.delay || 0);
    });
  `);
  const events = [];
  const options = { python: { command: process.execPath, args: [] }, script, cwd: dir, notify: (event) => events.push(event) };
  const worker = createTranscriptionWorker(options);
  const timed = createTranscriptionWorker({ ...options, timeoutMs: 300 });
  try {
    const first = await worker.send("warmup");
    assert.equal((await worker.send("configure", { language: "en" })).pid, first.pid);
    const cancelled = assert.rejects(worker.send("transcribe", { delay: 1000 }, "cancelled"), /cancelled/);
    worker.cancel();
    await cancelled;
    const recovered = await worker.send("transcribe", {}, "current");
    assert.equal(recovered.pid, first.pid, 'Cancellation keeps the model process alive');
    assert(events.some((event) => event.id === "current" && event.action === "transcribe"));
    const meeting = worker.send('transcribe', { delay: 30 }, 'meeting-job', { owner: 'meeting' });
    const dictation = assert.rejects(worker.send('transcribe', { delay: 30 }, 'dictation-job'), /cancelled/);
    worker.cancel(); await dictation;
    assert.equal((await meeting).pid, first.pid, 'Cancelling dictation preserves a concurrent meeting job');
    const scoped = assert.rejects(worker.send('transcribe', { delay: 1000 }, 'meeting-cancel', { owner: 'meeting' }), /cancelled/);
    worker.cancel('meeting-cancel'); await scoped;
    await assert.rejects(worker.send("exit"), /The speech engine stopped unexpectedly \(code 7\)/);
    await worker.send("warmup");
    await assert.rejects(timed.send("transcribe", { delay: 2000 }), /timed out/);
    await timed.send("warmup");
    const missing = createTranscriptionWorker({ ...options, python: { command: path.join(dir, "missing.exe"), args: [] } });
    await assert.rejects(missing.send("warmup"), /could not start because its program is missing/);
    missing.stop();
    worker.stop();
    mock.timers.enable({ apis: ["setTimeout"] });
    const idleFirst = await worker.send("warmup");
    mock.timers.tick(9 * 60 * 1000);
    assert.equal((await worker.send("transcribe")).pid, idleFirst.pid, "A short pause keeps the loaded model");
    mock.timers.tick(9 * 60 * 1000);
    const busy = worker.send("transcribe", {}, "busy");
    mock.timers.tick(9 * 60 * 1000);
    assert.equal((await busy).pid, idleFirst.pid, "A running request is never idle");
    mock.timers.tick(10 * 60 * 1000);
    assert.notEqual((await worker.send("transcribe")).pid, idleFirst.pid, "Ten idle minutes release the model and the next request starts it again");
    mock.timers.reset();
    console.log("Worker reuse, cancellation, timeout, crash and spawn recovery passed");
  } finally {
    mock.timers.reset();
    worker.stop();
    timed.stop();
    // Keep the tiny temporary script until asynchronous Windows process termination finishes.
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
