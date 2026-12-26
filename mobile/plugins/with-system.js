// SDK 58's scene delegate already forwards quick actions and user activities to subscribers.
// App Intents must compile in the application target for Xcode to extract their metadata.
const { withXcodeProject, withInfoPlist, withAndroidManifest, AndroidConfig } = require('expo/config-plugins');
const plist = require('@expo/plist').default;
const fs = require('node:fs');
const path = require('node:path');

const target = 'FlowWidgets';
const group = 'group.app.localflow.mobile';
const sources = path.join(__dirname, '../modules/localflow-system/apple');
const actions = [
  ['new', 'New note', 'Compose'], ['dictate', 'Dictate', 'Audio'],
  ['meeting', 'Record a meeting', 'Time'], ['search', 'Search', 'Search'],
];

module.exports = function withSystem(config) {
  const bundleIdentifier = config.ios.bundleIdentifier + '.' + target;
  const entitlements = { 'com.apple.security.application-groups': [group] };
  const extra = config.extra ??= {};
  const build = (extra.eas ??= {}).build ??= {};
  const extensions = ((build.experimental ??= {}).ios ??= {}).appExtensions ??= [];
  if (!extensions.some(ext => ext.targetName === target)) extensions.push({ targetName: target, bundleIdentifier, entitlements });
  withInfoPlist(config, mod => {
    mod.modResults.UIApplicationShortcutItems = actions.map(([type, title, icon]) => ({
      UIApplicationShortcutItemType: type, UIApplicationShortcutItemTitle: title,
      UIApplicationShortcutItemIconType: 'UIApplicationShortcutIconType' + icon,
    }));
    return mod;
  });
  withAndroidManifest(config, mod => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(mod.modResults);
    const meta = activity['meta-data'] ??= [];
    if (!meta.some(item => item.$['android:name'] === 'android.app.shortcuts')) {
      meta.push({ $: { 'android:name': 'android.app.shortcuts', 'android:resource': '@xml/flow_shortcuts' } });
    }
    return mod;
  });
  return withXcodeProject(config, mod => {
    const project = mod.modResults, root = mod.modRequest.platformProjectRoot;
    const dir = path.join(root, target);
    fs.mkdirSync(dir, { recursive: true });
    for (const [file, dest] of [['FlowIntents.swift', root], ['Widgets.swift', dir]]) {
      fs.copyFileSync(path.join(sources, file), path.join(dest, file));
    }
    fs.writeFileSync(path.join(dir, 'Widgets.entitlements'), plist.build(entitlements));
    fs.writeFileSync(path.join(dir, target + '-Info.plist'), plist.build({
      CFBundleDisplayName: 'LocalFlow', CFBundleExecutable: '$(EXECUTABLE_NAME)',
      CFBundleIdentifier: '$(PRODUCT_BUNDLE_IDENTIFIER)', CFBundleInfoDictionaryVersion: '6.0',
      CFBundleName: '$(PRODUCT_NAME)', CFBundlePackageType: 'XPC!',
      CFBundleShortVersionString: config.version, CFBundleVersion: config.ios.buildNumber ?? '1',
      NSExtension: { NSExtensionPointIdentifier: 'com.apple.widgetkit-extension' },
    }));
    if (!project.hasFile('FlowIntents.swift')) {
      project.addSourceFile('FlowIntents.swift', { target: project.getFirstTarget().uuid }, project.getFirstProject().firstProject.mainGroup);
    }
    // SDK 58 handles file URLs and PDFs but otherwise drops providers that
    // supply only a typed binary representation (e.g. a ZIP from a document app).
    const shareFile = path.join(root, 'expo-sharing-extension/ShareIntoViewController.swift');
    const share = fs.readFileSync(shareFile, 'utf8');
    const lastCase = '    return nil\n  }\n\n  // MARK: - Handlers';
    const acceptData = '    if provider.hasItemConformingToTypeIdentifier(UTType.data.identifier)';
    if (!share.includes(acceptData)) {
      if (!share.includes(lastCase)) throw new Error('Check the expo-sharing file provider fallback for this SDK.');
      fs.writeFileSync(shareFile, share.replace(lastCase, acceptData + ' {\n      return await handleFile(provider, type: .file, utType: .data)\n    }\n' + lastCase));
    }
    if (!Object.values(project.pbxNativeTargetSection()).some(item => item.name?.replaceAll('"', '') === target)) {
      const { uuid } = project.addTarget(target, 'app_extension', target, bundleIdentifier);
      project.addBuildPhase([target + '/Widgets.swift'], 'PBXSourcesBuildPhase', 'Sources', uuid);
      project.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', uuid);
      for (const { buildSettings: settings } of Object.values(project.pbxXCBuildConfigurationSection())) {
        if (settings?.PRODUCT_NAME !== '"' + target + '"') continue;
        Object.assign(settings, {
          CODE_SIGN_ENTITLEMENTS: target + '/Widgets.entitlements', APPLICATION_EXTENSION_API_ONLY: 'YES',
          IPHONEOS_DEPLOYMENT_TARGET: '16.4', TARGETED_DEVICE_FAMILY: '"1,2"', SWIFT_VERSION: '5.0',
        });
      }
    }
    return mod;
  });
};
