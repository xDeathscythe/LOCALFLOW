// Observes and drives one test process on macOS: its windows, the active app, and keys sent to that process, or to
// the system while the given process is the active app.
import AppKit

let arguments = CommandLine.arguments, pid = pid_t(arguments[2])!
func windows() -> [[String: Any]] {
    (CGWindowListCopyWindowInfo(.optionAll, kCGNullWindowID) as? [[String: Any]] ?? [])
        .filter { $0[kCGWindowOwnerPID as String] as? pid_t == pid && !($0[kCGWindowName as String] as? String ?? "").isEmpty }
}
func focused() -> String {
    var value: CFTypeRef?
    let app = AXUIElementCreateApplication(pid)
    guard AXUIElementCopyAttributeValue(app, kAXFocusedWindowAttribute as CFString, &value) == .success else { return "" }
    var title: CFTypeRef?
    AXUIElementCopyAttributeValue(value as! AXUIElement, kAXTitleAttribute as CFString, &title)
    return title as? String ?? ""
}
func report() -> [String: Any] {
    ["frontmost": Int(NSWorkspace.shared.frontmostApplication?.processIdentifier ?? 0), "focused": focused(),
     "idle": CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: CGEventType(rawValue: ~0)!),
     "windows": windows().map { ["name": $0[kCGWindowName as String]!, "id": $0[kCGWindowNumber as String]!, "layer": $0[kCGWindowLayer as String]!, "onscreen": $0[kCGWindowIsOnscreen as String] ?? false, "bounds": $0[kCGWindowBounds as String]!] }]
}
func post(_ event: CGEvent, _ global: Bool) {
    guard global else { event.postToPid(pid); return }
    // Never type into an app that does not belong to the test.
    guard NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else { exit(3) }
    event.post(tap: .cghidEventTap)
}
func press(_ code: CGKeyCode, _ text: String?, _ flags: CGEventFlags = [], global: Bool = false) {
    for down in [true, false] {
        let event = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: down)!
        event.flags = flags
        if let text = text { var units = Array(text.utf16); event.keyboardSetUnicodeString(stringLength: units.count, unicodeString: &units) }
        post(event, global)
        usleep(6000)
    }
}
switch arguments[1] {
case "report":
    print(String(data: try! JSONSerialization.data(withJSONObject: report()), encoding: .utf8)!)
case "type":
    for character in arguments[3] { press(character == "\n" ? 36 : 49, character == "\n" ? "\r" : String(character)) }
case "type-global":
    for character in arguments[3] { press(49, String(character), global: true) }
case "key-global":
    press(CGKeyCode(arguments[3])!, nil, global: true)
case "shortcut-global":
    // Left Control, left Option and N, as a keyboard sends them.
    func modifier(_ code: CGKeyCode, _ flags: UInt64) { let event = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: flags != 0)!; event.type = .flagsChanged; event.flags = CGEventFlags(rawValue: flags); post(event, true); usleep(30_000) }
    let control = CGEventFlags.maskControl.rawValue | 0x01, both = control | CGEventFlags.maskAlternate.rawValue | 0x20
    modifier(59, control); modifier(58, both); press(45, nil, CGEventFlags(rawValue: both), global: true); modifier(58, control); modifier(59, 0)
case "key":
    press(CGKeyCode(arguments[3])!, nil, arguments.count > 4 ? CGEventFlags(rawValue: UInt64(arguments[4])!) : [])
default: exit(1)
}
