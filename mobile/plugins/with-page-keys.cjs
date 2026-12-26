// Expo regenerates both entry points. Forward only fixed, local destinations through the
// normal linking event so a shortcut also works when a native text field has focus.
const { withAppDelegate, withMainActivity } = require('expo/config-plugins');
function insert(file, anchor, commands) {
  // Prebuild can reuse a generated project. Replace our methods as a unit on reruns.
  const previous = /\n  \/\/ LocalFlow page shortcuts\n[\s\S]*?(?:@objc private func openLocalFlowPage|override fun dispatchKeyEvent)[\s\S]*?\n  }\n/;
  file.contents = file.contents.replace(previous, '');
  if (!anchor.test(file.contents)) throw Error('Cannot install LocalFlow page shortcuts in ' + file.path);
  file.contents = file.contents.replace(anchor, match => match + '\n  // LocalFlow page shortcuts\n' + commands);
}
module.exports = config => withMainActivity(withAppDelegate(config, mod => {
  insert(mod.modResults, /class AppDelegate:[^{]+\{/, `
  override var keyCommands: [UIKeyCommand]? {
    let pages = [("k", "Search pages"), (",", "Settings"), ("1", "All pages")]
    return (super.keyCommands ?? []) + pages.map { key, title in
      let command = UIKeyCommand(input: key, modifierFlags: .command, action: #selector(openLocalFlowPage(_:)))
      command.discoverabilityTitle = title
      return command
    }
  }

  @objc private func openLocalFlowPage(_ command: UIKeyCommand) {
    let path = command.input == "k" ? "search" : command.input == "," ? "computer" : ""
    if let url = URL(string: "localflow:///" + path) {
      // Route through the active scene. React Native ignores the AppDelegate URL
      // callback in an app that uses UIScene.
      UIApplication.shared.open(url, options: [:], completionHandler: nil)
    }
  }
`);
  return mod;
}), mod => {
  insert(mod.modResults, /class MainActivity\s*:\s*ReactActivity\(\)\s*\{/, `
  override fun dispatchKeyEvent(event: android.view.KeyEvent): Boolean {
    if (event.isCtrlPressed && !event.isAltPressed && !event.isShiftPressed) {
      val path = when (event.keyCode) {
        android.view.KeyEvent.KEYCODE_K -> "search"
        android.view.KeyEvent.KEYCODE_COMMA -> "computer"
        android.view.KeyEvent.KEYCODE_1 -> ""
        else -> return super.dispatchKeyEvent(event)
      }
      if (event.action == android.view.KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
        onNewIntent(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse("localflow:///" + path)))
      }
      return true
    }
    return super.dispatchKeyEvent(event)
  }
`);
  return mod;
});
