const base = require('../package.json').build;
const python = process.env.LOCALFLOW_BUILD_PYTHON;
if (!python) throw new Error('Use npm run dist:mac or scripts/install-macos.sh to stage the speech runtime.');
const identity = process.env.LOCALFLOW_MAC_SIGN_IDENTITY;
// Full builds ship Whisper large-v3; update builds leave it out and reuse the copy kept in the user's folder.
const bundleModel = process.env.LOCALFLOW_MAC_BUNDLE_MODEL !== '0';
if (bundleModel && !require('fs').existsSync(`${__dirname}/../models/whisper/large-v3/model.bin`)) {
  throw new Error('Use npm run dist:mac or scripts/build-macos.sh to stage Whisper large-v3.');
}

module.exports = {
  appId: base.appId,
  productName: base.productName,
  forceCodeSigning: Boolean(identity),
  directories: { output: bundleModel ? 'release/macos' : 'release/macos-update' },
  files: [{ from: 'runtime/release-ui', to: 'dist', filter: ['**/*'] }, 'electron/**/*', 'package.json', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'licenses/**/*'],
  extraResources: [
    ...base.extraResources
      .filter(({ from }) => !from.startsWith('runtime/') && (bundleModel || from !== 'models/whisper'))
      .map(resource => {
        if (resource.from === 'scripts') return { ...resource, filter: ['install-tts-macos.sh', 'prepare-tts-models.py'] };
        if (resource.from === 'assets/tts') return { ...resource, filter: ['README.md'] };
        return resource;
      }),
    { from: 'runtime/tools/localflow-input', to: 'runtime/tools/localflow-input' },
    { from: 'runtime/tools/uv', to: 'runtime/tools/uv' },
    { from: 'runtime/tools/cloudflared', to: 'runtime/tools/cloudflared', filter: ['cloudflared'] },
    { from: 'runtime/browsers', to: 'runtime/browsers' },
    { from: python, to: 'runtime/python', filter: ['**/*', '!**/__pycache__/**', '!**/*.pyc'] },
  ],
  asarUnpack: [
    ...base.asarUnpack.filter(pattern => !pattern.includes('win32')),
    'node_modules/@openai/codex-darwin-*/**/*',
  ],
  dmg: { artifactName: `LocalFlow-\${version}-macOS-\${arch}${bundleModel ? '' : '-update'}.\${ext}` },
  mac: {
    target: 'dir',
    icon: 'assets/localflow-logo-512.png',
    identity: identity || '-',
    hardenedRuntime: Boolean(identity),
    ...(identity ? { entitlements: 'build/entitlements.mac.plist', entitlementsInherit: 'build/entitlements.mac.plist' } : {}),
    extendInfo: {
      NSMicrophoneUsageDescription: 'LocalFlow uses the microphone for dictation and voice conversations.',
      NSAppleEventsUsageDescription: 'LocalFlow uses Apple Events for desktop actions you request.',
    },
  },
};
