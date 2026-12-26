// Where the voice models live and when they count as installed, for the system the test runs on. Windows checks the
// development runtime as before; macOS checks it when it is installed (scripts/install-tts-macos.sh) and says so when not.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  resolveTtsRoot,
  ttsRuntimeReady,
} = require("../host/tts-runtime.cjs");

const appRoot = path.resolve(__dirname, "..");
const previousRoot = process.env.LOCALFLOW_VOICE_ROOT;
const windows = process.platform === "win32";

try {
  process.env.LOCALFLOW_VOICE_ROOT = windows ? "runtime\\tts" : "runtime/tts";
  assert.strictEqual(resolveTtsRoot(appRoot, false, "ignored"), path.join(appRoot, "runtime", "tts"));
  delete process.env.LOCALFLOW_VOICE_ROOT;
  if (windows) {
    assert.strictEqual(
      resolveTtsRoot("C:\\Program Files\\LocalFlow\\runtime", true, "C:\\Users\\Test\\AppData\\Local"),
      "C:\\Users\\Test\\AppData\\Local\\LocalFlow\\tts",
    );
  } else {
    // On macOS the shell passes the app's own data folder, so the models go straight into it.
    assert.strictEqual(
      resolveTtsRoot("/Applications/LocalFlow.app/Contents/Resources", true, "/Users/test/Library/Application Support/LocalFlow"),
      "/Users/test/Library/Application Support/LocalFlow/tts",
    );
  }
  assert.strictEqual(resolveTtsRoot(appRoot, false, "ignored"), path.join(appRoot, "runtime", "tts"));
  // An empty folder is never ready, for each engine.
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "localflow-tts-"));
  try { for (const engine of [undefined, "piper", "xtts", "omnivoice"]) assert.strictEqual(ttsRuntimeReady(empty, engine), false); } finally { fs.rmSync(empty, { recursive: true, force: true }); }
  const root = path.join(appRoot, "runtime", "tts");
  if (windows) assert.strictEqual(ttsRuntimeReady(root), true);
  else { const ready = ["piper", "xtts", "omnivoice"].filter(engine => ttsRuntimeReady(root, engine)); console.log(ready.length ? `Installed voice engines on this Mac: ${ready.join(", ")}.` : `No voice engine is installed at ${root} on this Mac (scripts/install-tts-macos.sh installs them).`); }
  console.log("TTS runtime path and readiness checks passed.");
} finally {
  if (previousRoot === undefined) delete process.env.LOCALFLOW_VOICE_ROOT;
  else process.env.LOCALFLOW_VOICE_ROOT = previousRoot;
}
