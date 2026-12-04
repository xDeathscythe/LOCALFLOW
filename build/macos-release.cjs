const base = require('../package.json').build;

module.exports = {
  appId: base.appId,
  productName: base.productName,
  directories: { output: 'release/macos' },
  files: [{ from: 'runtime/release-ui', to: 'dist', filter: ['**/*'] }, 'electron/**/*', 'package.json', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'licenses/**/*'],
  extraResources: [
    ...base.extraResources
      .filter(({ from }) => !from.startsWith('runtime/') && from !== 'models/whisper')
      .map(resource => {
        if (resource.from === 'scripts') return { ...resource, filter: ['install-tts-macos.sh', 'prepare-tts-models.py'] };
        if (resource.from === 'assets/tts') return { ...resource, filter: ['README.md'] };
        return resource;
      }),
    { from: 'runtime/tools/localflow-input', to: 'runtime/tools/localflow-input' },
    { from: 'runtime/tools/uv', to: 'runtime/tools/uv' },
    { from: 'runtime/browsers', to: 'runtime/browsers' },
  ],
  asarUnpack: [
    ...base.asarUnpack.filter(pattern => !pattern.includes('win32')),
    'node_modules/@openai/codex-darwin-*/**/*',
  ],
  mac: {
    target: 'dir',
    icon: 'assets/localflow-logo-512.png',
    identity: '-',
    hardenedRuntime: false,
    extendInfo: { NSMicrophoneUsageDescription: 'LocalFlow uses the microphone for dictation and voice conversations.' },
  },
};
