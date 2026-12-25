// An ordinary app with one text view, for checking which app receives the keyboard.
// Writes its text to the given file; "full-screen" as the second argument starts it in full screen.
import AppKit

final class Target: NSObject, NSApplicationDelegate, NSTextViewDelegate, NSWindowDelegate {
    let window = NSWindow(contentRect: CGRect(x: 200, y: 200, width: 500, height: 300), styleMask: [.titled, .resizable, .closable], backing: .buffered, defer: false)
    let text = NSTextView(frame: CGRect(x: 0, y: 0, width: 500, height: 300))
    func write(_ state: String) { try? "\(state)\n\(text.string)".write(toFile: CommandLine.arguments[1], atomically: true, encoding: .utf8) }
    func applicationDidFinishLaunching(_ notification: Notification) {
        window.title = "Keyboard target"; text.autoresizingMask = [.width, .height]; text.delegate = self
        window.contentView = text; window.delegate = self; window.collectionBehavior = .fullScreenPrimary
        window.makeKeyAndOrderFront(nil); window.makeFirstResponder(text)
        NSApp.activate(ignoringOtherApps: true)
        if CommandLine.arguments.last == "full-screen" { window.toggleFullScreen(nil) } else { write("ready") }
        DispatchQueue.main.asyncAfter(deadline: .now() + 40) { exit(1) }
    }
    func windowDidEnterFullScreen(_ notification: Notification) { write("ready") }
    func textDidChange(_ notification: Notification) { write("ready") }
}
let target = Target()
NSApplication.shared.setActivationPolicy(.regular)
NSApp.delegate = target
NSApp.run()
