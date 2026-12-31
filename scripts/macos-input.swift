import AppKit
import CoreGraphics

let environment = ProcessInfo.processInfo.environment
let shortcutData = Data((environment["LOCALFLOW_SHORTCUTS_JSON"] ?? "{}").utf8)
// An action that is off has `false` instead of its keys (host/shortcuts.cjs).
let shortcuts = ((try? JSONSerialization.jsonObject(with: shortcutData)) as? [String: Any] ?? [:])
    .compactMap { action, value -> (String, String, [Int])? in
        guard let binding = value as? [String: Any], let label = binding["label"] as? String,
              let keys = binding["keys"] as? [Int], !keys.isEmpty else { return nil }
        return (action, label, keys)
    }.sorted { $0.2.count == $1.2.count ? $0.0 < $1.0 : $0.2.count > $1.2.count }
let output = DispatchQueue(label: "localflow.input.output")
let marker: Int64 = 0x4C464C57
var capture = environment["LOCALFLOW_SHORTCUT_CAPTURE"] == "1"
var down = Set<Int>()
var active: Int?
// A shortcut that begins a longer one waits this long for the rest of it.
let longerShortcutDelay = 0.2
var waiting: (index: Int, timer: DispatchWorkItem)?
var spent = Set<Int>()
var swallowed = Set<Int>()
var tap: CFMachPort?
var releaseCheck: Timer?
var confirmedDown = Set<Int>()
let sideMasks: [Int: UInt64] = [160: 0x02, 161: 0x04, 162: 0x01, 163: 0x2000,
                               164: 0x20, 165: 0x40, 91: 0x08, 92: 0x10]

// Match the persisted shortcut codes used by the renderer on Windows and macOS.
let keyMap: [Int: Int] = [
    0:65, 1:83, 2:68, 3:70, 4:72, 5:71, 6:90, 7:88, 8:67, 9:86, 11:66,
    12:81, 13:87, 14:69, 15:82, 16:89, 17:84, 18:49, 19:50, 20:51, 21:52,
    22:54, 23:53, 24:187, 25:57, 26:55, 27:189, 28:56, 29:48, 30:221,
    31:79, 32:85, 33:219, 34:73, 35:80, 36:13, 37:76, 38:74, 39:222,
    40:75, 41:186, 42:220, 43:188, 44:191, 45:78, 46:77, 47:190, 48:9,
    49:32, 50:192, 51:8, 53:27, 54:92, 55:91, 56:160, 57:20, 58:164,
    59:162, 60:161, 61:165, 62:163, 65:110, 67:106, 69:107, 71:144,
    75:111, 76:13, 78:109, 82:96, 83:97, 84:98, 85:99, 86:100, 87:101,
    88:102, 89:103, 91:104, 92:105, 96:116, 97:117, 98:118, 99:114,
    100:119, 101:120, 103:122, 105:124, 106:127, 107:125, 109:121,
    111:123, 113:126, 115:36, 116:33, 117:46, 118:115, 119:35, 120:113,
    121:34, 122:112, 123:37, 124:39, 125:40, 126:38,
]

func emit(_ message: [String: Any]) {
    output.async {
        guard let data = try? JSONSerialization.data(withJSONObject: message) else { return }
        FileHandle.standardOutput.write(data + Data([10]))
    }
}

// A session tap can miss key-up, for example across a focus or input-source change.
// Only clear keys we saw go down. Never synthesize a press from a state snapshot.
func reconcileKeys(_ held: (CGKeyCode) -> Bool) {
    // Remappers can send flagsChanged without changing Quartz key state. Only
    // infer release after observing the same key held in a previous snapshot.
    let observed = Set(keyMap.compactMap { code, key in
        down.contains(key) && held(CGKeyCode(code)) ? key : nil
    })
    let missing = confirmedDown.subtracting(observed).intersection(down)
    confirmedDown = observed
    if !missing.isEmpty {
        down.subtract(missing)
        updateShortcut()
    }
}

func press(_ index: Int) {
    emitShortcut(index, "pressed")
    active = index
    spent = Set(shortcuts[index].2)
    if !replaying && ["dictation", "voice-prompt", "niwa-agent"].contains(shortcuts[index].0) {
        func checkKeys() {
            let flags = CGEventSource.flagsState(.combinedSessionState).rawValue
            reconcileKeys { code in
                if let key = keyMap[Int(code)], let mask = sideMasks[key], flags & mask != 0 { return true }
                return CGEventSource.keyState(.combinedSessionState, key: code)
            }
        }
        checkKeys()
        releaseCheck = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { _ in checkKeys() }
    }
}

func release() {
    releaseCheck?.invalidate()
    releaseCheck = nil
    confirmedDown.removeAll()
    if let previous = active { emitShortcut(previous, "released") }
    active = nil
}

func emitShortcut(_ index: Int, _ event: String) {
    let (action, label, _) = shortcuts[index]
    emit(["type": "hotkey", "event": event, "action": action, "hotkey": label])
}

func updateShortcut() {
    var effective = down
    for (generic, sides) in [(16, [160, 161]), (17, [162, 163]), (18, [164, 165])] {
        if sides.contains(where: down.contains) { effective.insert(generic) }
    }
    if capture {
        waiting?.timer.cancel()
        waiting = nil
        spent.removeAll()
        release()
        return
    }
    var next = shortcuts.firstIndex { effective.isSuperset(of: $0.2) }
    if let found = next {
        // Letting go of a longer shortcut does not press the shorter one inside it.
        if spent.isStrictSuperset(of: shortcuts[found].2) { next = nil }
    } else { spent.removeAll() }
    if let (index, timer) = waiting {
        if next == index { return }
        timer.cancel()
        waiting = nil
        if next == nil {
            press(index)
            release()
            spent.removeAll()
            return
        }
    }
    if next == active { return }
    release()
    guard let next = next else { return }
    if shortcuts.contains(where: { Set($0.2).isStrictSuperset(of: shortcuts[next].2) }) {
        let timer = DispatchWorkItem { waiting = nil; press(next) }
        waiting = (next, timer)
        DispatchQueue.main.asyncAfter(deadline: .now() + longerShortcutDelay, execute: timer)
    } else { press(next) }
}

let events: [CGEventType] = [.keyDown, .keyUp, .flagsChanged, .otherMouseDown, .otherMouseUp]
let mask = events.reduce(CGEventMask(0)) { $0 | (1 << $1.rawValue) }
let callback: CGEventTapCallBack = { _, type, event, _ in
    if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
        down.removeAll()
        updateShortcut()
        if let tap = tap { CGEvent.tapEnable(tap: tap, enable: true) }
        return Unmanaged.passUnretained(event)
    }
    if event.getIntegerValueField(.eventSourceUserData) == marker { return Unmanaged.passUnretained(event) }
    if type == .otherMouseDown || type == .otherMouseUp {
        let button = event.getIntegerValueField(.mouseEventButtonNumber)
        guard button == 3 || button == 4 else { return Unmanaged.passUnretained(event) }
        let key = Int(button) + 2
        if capture {
            if type == .otherMouseDown {
                emit(["type": "shortcut-captured", "binding": ["keys": [key], "label": key == 5 ? "Mouse Back" : "Mouse Forward"]])
            }
            return nil
        }
        let consumed = active.map { shortcuts[$0].2.contains(key) } ?? false
        if type == .otherMouseDown { down.insert(key) } else { down.remove(key) }
        updateShortcut()
        if consumed || (active.map { shortcuts[$0].2.contains(key) } ?? false) { return nil }
        return Unmanaged.passUnretained(event)
    }
    guard let key = keyMap[Int(event.getIntegerValueField(.keyboardEventKeycode))] else {
        return Unmanaged.passUnretained(event)
    }
    if type == .flagsChanged {
        if key == 20 {
            down.insert(key)
            updateShortcut()
            let consumed = active.map { shortcuts[$0].2.contains(key) } ?? false
            down.remove(key)
            updateShortcut()
            return consumed ? nil : Unmanaged.passUnretained(event)
        }
        // The device-specific bits identify each physical modifier even when both sides are held.
        if let sideMask = sideMasks[key], event.flags.rawValue & sideMask != 0 { down.insert(key) }
        else { down.remove(key) }
    } else if type == .keyDown { down.insert(key) }
    else { down.remove(key) }
    updateShortcut()
    // The note must not receive the letter that opened it, and neither must the app below.
    if type == .keyDown, let index = active, ["quick-note", "command-search", "join-call", "voice-prompt", "paste-audio"].contains(shortcuts[index].0), shortcuts[index].2.contains(key) { swallowed.insert(key) }
    if type != .flagsChanged && swallowed.contains(key) {
        if type == .keyUp { swallowed.remove(key) }
        return nil
    }
    return Unmanaged.passUnretained(event)
}

let replaying = CommandLine.arguments.contains("--replay")
var passive = false
var lastAccess: [String: String] = [:]

// An active tap can suppress shortcut keys, but needs more access than observation.
func installTap(listen: Bool, post: Bool) -> Bool {
    if let current = tap {
        if listen && passive == !post && CGEvent.tapIsEnabled(tap: current) { return true }
        CFMachPortInvalidate(current)
        tap = nil
        waiting?.timer.cancel()
        waiting = nil
        down.removeAll()
        swallowed.removeAll()
        spent.removeAll()
        release()
    }
    guard listen else { return false }
    for option in post ? [CGEventTapOptions.defaultTap, .listenOnly] : [.listenOnly] {
        guard let current = CGEvent.tapCreate(tap: .cgSessionEventTap, place: .headInsertEventTap,
            options: option, eventsOfInterest: mask, callback: callback, userInfo: nil) else { continue }
        let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, current, 0)
        CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
        CGEvent.tapEnable(tap: current, enable: true)
        if CGEvent.tapIsEnabled(tap: current) {
            tap = current
            passive = option == .listenOnly
            return true
        }
        CFMachPortInvalidate(current)
    }
    return false
}

func reportAccess(listen: Bool, post: Bool, tapped: Bool, trusted: Bool) {
    // A checked box can refer to an earlier signature. Prefer effective access.
    let access = ["listen": tapped ? "ready" : listen ? "refused" : "blocked",
                  "post": post ? "ready" : trusted ? "refused" : "blocked"]
    if access != lastAccess {
        lastAccess = access
        emit(["type": "input-access", "access": access])
    }
}

func refresh() {
    let listen = CGPreflightListenEventAccess()
    let post = CGPreflightPostEventAccess()
    reportAccess(listen: listen, post: post, tapped: installTap(listen: listen, post: post), trusted: AXIsProcessTrusted())
}

func paste(_ id: String, change: Int?) {
    var reply: [String: Any] = ["type": "paste-result", "id": id, "ok": false]
    defer { emit(reply) }
    guard lastAccess["post"] == "ready" else {
        reply["error"] = "Accessibility access is required."
        return
    }
    if !replaying, let change = change, NSPasteboard.general.changeCount != change {
        reply["clipboardChanged"] = true
        reply["error"] = "Clipboard changed before paste. Your new copy was kept."
        return
    }
    guard let press = CGEvent(keyboardEventSource: nil, virtualKey: 9, keyDown: true),
          let release = CGEvent(keyboardEventSource: nil, virtualKey: 9, keyDown: false) else {
        reply["error"] = "Could not create paste events."
        return
    }
    for event in [press, release] {
        event.flags = .maskCommand
        event.setIntegerValueField(.eventSourceUserData, value: marker)
        if !replaying { event.post(tap: .cgSessionEventTap) }
    }
    reply["ok"] = true
}

// Runs lines of key and mouse events ("down 45", "up 45", "flags 59 <flags>", "mouse down 3", "wait 0.3") through the callback without
// posting them, for tests/macos-input.test.cjs. Needs no privacy permission.
if replaying {
    func replay() {
        guard let line = readLine() else { output.sync {}; exit(0) }
        let words = line.split(separator: " ").map(String.init)
        if words[0] == "held" {
            let keys = Set(words.dropFirst().compactMap { CGKeyCode($0) })
            reconcileKeys { keys.contains($0) }
            DispatchQueue.main.async(execute: replay)
            return
        }
        if words[0] == "access" {
            reportAccess(listen: words[1] == "1", post: words[2] == "1", tapped: words[3] == "1", trusted: words[4] == "1")
            DispatchQueue.main.async(execute: replay)
            return
        }
        if words[0] == "paste" {
            paste(words[1], change: nil)
            DispatchQueue.main.async(execute: replay)
            return
        }
        if words[0] == "wait" {
            DispatchQueue.main.asyncAfter(deadline: .now() + Double(words[1])!, execute: replay)
            return
        }
        // "mouse down 3" / "mouse up 3": a side button (3 back, 4 forward, 2 middle).
        if words[0] == "mouse" {
            let type: CGEventType = words[1] == "down" ? .otherMouseDown : .otherMouseUp
            let event = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: .zero, mouseButton: .center)!
            event.setIntegerValueField(.mouseEventButtonNumber, value: Int64(words[2])!)
            emit(["type": "replayed", "line": line, "passed": callback(CGEventTapProxy(bitPattern: 1)!, type, event, nil) != nil])
            DispatchQueue.main.async(execute: replay)
            return
        }
        let event = CGEvent(keyboardEventSource: nil, virtualKey: CGKeyCode(words[1])!, keyDown: words[0] != "up")!
        if words[0] == "flags" { event.flags = CGEventFlags(rawValue: UInt64(words[2])!) }
        let proxy = CGEventTapProxy(bitPattern: 1)!
        let passed = callback(proxy, words[0] == "flags" ? .flagsChanged : event.type, event, nil) != nil
        emit(["type": "replayed", "line": line, "passed": passed])
        DispatchQueue.main.async(execute: replay)
    }
    DispatchQueue.main.async(execute: replay)
    CFRunLoopRun()
}

// Keep the command channel alive even when no tap could be installed.
refresh()
DispatchQueue.global().async {
    while let line = readLine() {
        guard let command = (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? [String: Any] else { continue }
        DispatchQueue.main.async {
            if let value = command["capture"] as? Bool {
                capture = value
                down.removeAll()
                updateShortcut()
                emit(["type": "capture-state", "active": capture])
            }
            if command["type"] as? String == "refresh" { refresh() }
            if command["type"] as? String == "paste", let id = command["id"] as? String {
                refresh()
                paste(id, change: command["change"] as? Int)
            }
        }
    }
    DispatchQueue.main.async { output.sync {}; exit(0) }
}
emit(["type": "ready"])
RunLoop.main.add(NSMachPort(), forMode: .common)
CFRunLoopRun()
