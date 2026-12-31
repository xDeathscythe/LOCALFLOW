"""Drives the Windows keyboard hook on any system, with stand-ins for the Windows libraries."""
import ctypes
import io
import json
import os
from pathlib import Path
import runpy
import sys
import threading
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
hooks, printed, installed, finish = [], [], threading.Event(), threading.Event()


class Library:
    def __getattr__(self, name):
        def call(*_args):
            return 1
        call.argtypes = call.restype = None
        self.__dict__[name] = call
        return call


user32 = Library()
CALLED_NEXT = 77


def set_hook(kind, callback, _module, _thread):
    hooks.append(callback)
    if len(hooks) == 2:
        installed.set()
    return 0 if "--no-hooks" in arguments else kind


user32.SetWindowsHookExW = set_hook
user32.CallNextHookEx = lambda *_args: CALLED_NEXT
tick = threading.Event()
held = set()


def next_message(pointer, *_args):
    while not finish.is_set():
        if tick.wait(0.1):
            tick.clear()
            pointer._obj.message = 0x0113
            pointer._obj.wParam = 1
            return 1
    return 0


user32.GetMessageW = next_message
user32.GetAsyncKeyState = lambda code: 0x8000 if code in held else 0
if sys.platform != "win32":
    ctypes.WINFUNCTYPE = lambda *_types: lambda function: function
    ctypes.get_last_error = lambda: 0
ctypes.WinDLL = lambda name, **_options: user32 if name == "user32" else Library()

CTRL, SHIFT, ALT, ALTGR, CAPS, N, K, F2, F3 = 0xA2, 0xA0, 0xA4, 0xA5, 0x14, 0x4E, 0x4B, 0x71, 0x72
config = {"niwa-agent": {"keys": [0x11, 0x12], "label": "Ctrl + Alt"}} if "--overlap" in sys.argv else {}
os.environ["LOCALFLOW_SHORTCUTS_JSON"] = json.dumps(config)
os.environ["LOCALFLOW_SHORTCUT_CAPTURE"] = "0"
if "--no-hooks" in sys.argv:
    user32.GetClipboardSequenceNumber = lambda: 42
    sys.stdin = io.StringIO(
        '{"type":"paste","id":"a","change":42}\n'
        '{"type":"paste","id":"stale","change":41}\n'
        '{"type":"paste","id":"b","change":42}\n'
    )
    def send_input(count, events, size):
        assert [event.data.keyboard.key for event in events] == [17, 86, 86, 17]
        return next(results)
    results = iter([4, 0])
    user32.SendInput = send_input
else:
    sys.stdin = open(os.devnull)
arguments, sys.argv = sys.argv, ["hotkey_watcher.py"]
script = Path(__file__).resolve().parents[1] / "backend" / "hotkey_watcher.py"
module = {}


def run():
    module.update(runpy.run_path(str(script)))
    module["print"] = None
    main = module["main"]
    main.__globals__["print"] = lambda line, **_options: printed.append(json.loads(line))
    main()


threading.Thread(target=run, daemon=True).start()
assert installed.wait(10)
KeyboardHookData = module["KeyboardHookData"]


def key(code, down, scan=0, system=False):
    data = KeyboardHookData(code, scan, 0, 0, 0)
    message = (0x0104 if system else 0x0100) if down else (0x0105 if system else 0x0101)
    return hooks[0](0, message, ctypes.addressof(data)) == CALLED_NEXT


def events(count=0):
    """What was printed since the last look; waits for `count` events, because the watcher runs in a thread of its own."""
    end = time.monotonic() + 5
    while time.monotonic() < end and sum(value["type"] == "hotkey" for value in printed) < count:
        time.sleep(0.01)
    time.sleep(0.03)
    result = [f'{value["event"]} {value["action"]}' for value in printed if value["type"] == "hotkey"]
    printed.clear()
    return result


if "--no-hooks" in arguments:
    deadline = time.monotonic() + 3
    while len(printed) < 4 and time.monotonic() < deadline:
        time.sleep(0.01)
    assert printed[0]["access"] == {"listen": "blocked", "mouse": "blocked", "post": "unknown"}, printed
    assert printed[1] == {"type": "paste-result", "id": "a", "ok": True}
    assert printed[2]["id"] == "stale" and printed[2]["clipboardChanged"] and not printed[2]["ok"]
    assert printed[3]["blocked"] and not printed[3]["ok"] and "Windows blocked" in printed[3]["error"]
    print("Windows paste works independently of hook installation and reports blocked input")
elif "--overlap" in arguments:
    # Ctrl + Alt is the start of Ctrl + Alt + N: the longer one wins, and the shorter one still works.
    key(CTRL, True); key(ALT, True)
    assert events() == []
    assert not key(N, True) and not key(N, False)
    time.sleep(0.25)
    assert events(2) == ["pressed quick-note", "released quick-note"], "Letting go of N must not start the shorter shortcut."
    key(ALT, False); key(CTRL, False)
    assert events() == []
    key(CTRL, True); key(ALT, True); time.sleep(0.25)
    assert events(1) == ["pressed niwa-agent"]
    key(ALT, False); key(CTRL, False)
    assert events(1) == ["released niwa-agent"]
    key(CTRL, True); key(ALT, True); key(ALT, False); key(CTRL, False)
    assert events(2) == ["pressed niwa-agent", "released niwa-agent"], "A quick tap is not lost."
    print("Overlapping shortcuts passed")
else:
    key(CTRL, True); key(ALT, True)
    assert not key(N, True), "The app below must not receive the letter."
    assert not key(N, True), "Neither must the note while the key repeats."
    assert events(1) == ["pressed quick-note"]
    assert not key(N, False)
    key(ALT, False); key(CTRL, False)
    assert events(1) == ["released quick-note"]
    assert key(N, True) and key(N, False), "Plain N still types."
    # AltGr + N types } or ń on many layouts. Windows sends it as a marked left Ctrl followed by the right Alt.
    assert key(CTRL, True, 0x21D) and key(ALTGR, True, 0x138)
    assert key(N, True) and key(N, False)
    key(CTRL, False, 0x21D); key(ALTGR, False, 0x138)
    assert events() == []
    # The right Alt is an ordinary Alt together with a real Ctrl.
    key(CTRL, True, 0x1D); key(ALTGR, True, 0x138); assert not key(N, True); key(N, False); key(ALTGR, False); key(CTRL, False)
    assert events(2) == ["pressed quick-note", "released quick-note"]
    # The other shortcuts still start without a delay.
    # Ctrl + Shift + K opens the command search; the window and the app below never get the K.
    key(CTRL, True); key(SHIFT, True)
    assert not key(K, True) and not key(K, False)
    key(SHIFT, False); key(CTRL, False)
    assert events(2) == ["pressed command-search", "released command-search"]
    # Ctrl + Shift is the start of it, so dictation starts after the short wait for the K.
    key(CTRL, True); key(SHIFT, True)
    assert events(1) == ["pressed dictation"]
    held.update([CTRL, SHIFT])
    tick.set()
    assert events() == []
    held.remove(SHIFT)  # The key-up did not reach the hook.
    tick.set()
    assert events(1) == ["released dictation"]
    key(SHIFT, False); key(CTRL, False)
    assert events() == [], "Late key-up must not release twice."
    key(CTRL, True); key(SHIFT, True); time.sleep(0.25)
    assert events(1) == ["pressed dictation"]
    key(SHIFT, False); key(CTRL, False)
    assert events(1) == ["released dictation"]
    for action, first, second in (("niwa-agent", CTRL, CAPS), ("select-copy", F2, F3)):
        key(first, True); key(second, True)
        assert events(1) == [f"pressed {action}"], action
        key(second, False); key(first, False)
        assert events(1) == [f"released {action}"], action
    print("Quick note and command search chords, AltGr, letter swallowing and existing shortcuts passed")
finish.set()
