import assert from 'node:assert/strict';
import withPageKeys from '../plugins/with-page-keys.cjs';

// Prebuild can run repeatedly in an existing checkout and alongside other config plugins.
const { mods } = withPageKeys({ name: 'LocalFlow', slug: 'localflow' });
for (const [platform, mod, declaration, handler] of [
  ['ios', 'appDelegate', 'class AppDelegate: ExpoAppDelegate {', 'override var keyCommands'],
  ['android', 'mainActivity', 'class MainActivity : ReactActivity() {', 'override fun dispatchKeyEvent'],
]) {
  const apply = async contents => (await mods[platform][mod]({
    modResults: { contents, path: declaration }, modRequest: { nextMod: async config => config },
  })).modResults.contents;
  const rest = '\n  // Another plugin\n}\n';
  const result = await apply(declaration + rest);
  assert.ok(result.endsWith(rest));
  assert.equal(result.split(handler).length, 2);
  assert.equal(await apply(result), result);
  assert.match(result, /localflow:\/\/\//);
  assert.match(result, /"search"/);
  assert.match(result, /"computer"/);
  if (platform === 'ios') {
    // In scene-based apps RN ignores URLs sent to its legacy application delegate.
    assert.match(result, /UIApplication\.shared\.open\(url/);
    assert.match(result, /modifierFlags: \.command/);
  } else {
    assert.match(result, /event\.isCtrlPressed/);
    assert.match(result, /super\.dispatchKeyEvent\(event\)/);
  }
}
