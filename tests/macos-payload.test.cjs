// Checks a built macOS app: node tests/macos-payload.test.cjs [path/to/LocalFlow.app] [--update]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { WHISPER_MODEL_FILES } = require('../electron/bundled-whisper.cjs');

const args = process.argv.slice(2);
const update = args.includes('--update');
const defaultApp = path.join(update ? 'release/macos-update' : 'release/macos', process.arch === 'arm64' ? 'mac-arm64' : 'mac', 'LocalFlow.app');
const app = path.resolve(args.find((arg) => !arg.startsWith('--')) || defaultApp);
const resources = path.join(app, 'Contents', 'Resources');
const signature = spawnSync('codesign', ['--verify', '--deep', '--strict', app], { encoding: 'utf8' });
assert.equal(signature.status, 0, signature.stderr);

// Account sync opens its tunnel with the bundled cloudflared; it must be signed with the app and runnable.
const cloudflared = path.join(resources, 'runtime', 'tools', 'cloudflared', 'cloudflared');
const tunnelVersion = spawnSync(cloudflared, ['--version'], { encoding: 'utf8' });
assert.equal(tunnelVersion.status, 0, tunnelVersion.stderr || tunnelVersion.error?.message);
assert.match(tunnelVersion.stdout, /cloudflared version \d{4}\.\d+\.\d+/);

const models = path.join(resources, 'models', 'whisper');
if (update) {
  assert(!fs.existsSync(models), 'update builds must not ship the Whisper model');
  console.log('MAC_UPDATE_PAYLOAD_WITHOUT_MODEL_OK');
  process.exit(0);
}
assert.deepEqual(fs.readdirSync(models), ['large-v3']);
assert.deepEqual(fs.readdirSync(path.join(models, 'large-v3')).sort(), [...WHISPER_MODEL_FILES].sort());
assert(fs.statSync(path.join(models, 'large-v3', 'model.bin')).size > 3_000_000_000);

// A fresh account has an empty model folder and no network: dictation must still load the bundled model.
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'localflow-mac-payload-'));
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(LOCALFLOW_|PYTHON|HF_|HUGGINGFACE_|TRANSFORMERS_)/i.test(key)));
Object.assign(env, { TMPDIR: temp, HF_HOME: path.join(temp, 'hf'), HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1',
  HTTP_PROXY: 'http://127.0.0.1:9', HTTPS_PROXY: 'http://127.0.0.1:9', LOCALFLOW_WHISPER_DEVICE: 'cpu',
  LOCALFLOW_WHISPER_MODEL: 'large-v3', LOCALFLOW_WHISPER_DOWNLOAD_ROOT: path.join(temp, 'user-models') });
const code = `
import os, sys
from pathlib import Path
root = Path(sys.argv[1])
sys.path.insert(0, str(root/'backend'))
import worker
from model_downloads import model_available, whisper_path
roots = (os.environ['LOCALFLOW_WHISPER_DOWNLOAD_ROOT'], worker.DEFAULT_WHISPER_DOWNLOAD_ROOT)
assert Path(whisper_path('large-v3', *roots)).is_relative_to(root)
assert model_available('large-v3', *roots)
model = worker.load_whisper_model('payload-check')
segments, _ = model.transcribe(sys.argv[2], beam_size=1, vad_filter=True)
text = ' '.join(segment.text for segment in segments).lower()
assert 'orange bicycle' in text and 'library' in text, text
print('PACKAGED_OFFLINE_MODEL_OK', text, flush=True)
`;
try {
  const result = spawnSync(path.join(resources, 'runtime/python/bin/python3.11'), ['-I', '-B', '-c', code, resources, path.resolve('tests/fixtures/dictation.wav')],
    { cwd: temp, env, encoding: 'utf8', stdio: ['ignore', 'inherit', 'pipe'], timeout: 600000 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
console.log('MAC_PAYLOAD_SIGNED_WITH_OFFLINE_LARGE_V3_OK');
