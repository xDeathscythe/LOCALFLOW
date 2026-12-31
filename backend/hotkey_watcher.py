from __future__ import annotations

import ctypes
from ctypes import wintypes
import json
import os
import queue
import sys
import threading
from paste_input import paste_clipboard


WH_KEYBOARD_LL = 13
WH_MOUSE_LL = 14
WM_KEYDOWN = 0x0100
WM_KEYUP = 0x0101
WM_SYSKEYDOWN = 0x0104
WM_SYSKEYUP = 0x0105
WM_XBUTTONDOWN = 0x020B
WM_XBUTTONUP = 0x020C
WM_TIMER = 0x0113
VK_SHIFT = 0x10
VK_CONTROL = 0x11
VK_MENU = 0x12
VK_CAPITAL = 0x14
VK_XBUTTON1 = 0x05
VK_XBUTTON2 = 0x06
KEYEVENTF_KEYUP = 0x0002
LOCALFLOW_INJECTED_MARKER = 0x4C464C57
# These windows must not receive the letter that opened them, and neither must the app below.
SWALLOWING_ACTIONS = {"quick-note", "command-search", "join-call", "voice-prompt", "paste-audio"}
# Windows sends a left Ctrl with this scan code before every AltGr.
ALTGR_CONTROL_SCAN = 0x21D
# A shortcut that begins a longer one waits this long for the rest of it.
LONGER_SHORTCUT_SECONDS = 0.2
MODIFIER_SIDES = {
    VK_SHIFT: {0xA0, 0xA1},
    VK_CONTROL: {0xA2, 0xA3},
    VK_MENU: {0xA4, 0xA5},
}
DEFAULT_SHORTCUTS = {
    "select-copy": {"keys": [0x71, 0x72], "label": "F2 + F3"},
    "dictation": {"keys": [0x11, 0x10], "label": "Ctrl + Shift"},
    "voice-prompt": {"keys": [0x11, 0x77], "label": "Ctrl + F8"},
    "paste-audio": {"keys": [0x11, 0x78], "label": "Ctrl + F9"},
    "import-audio": {"keys": [0x11, 0x4F], "label": "Ctrl + O"},
    "reset-session": {"keys": [0x11, 0x52], "label": "Ctrl + R"},
    "quick-note": {"keys": [0x11, 0x12, 0x4E], "label": "Ctrl + Alt + N"},
    "command-search": {"keys": [0x11, 0x10, 0x4B], "label": "Ctrl + Shift + K"},
    "join-call": {"keys": [0x11, 0x12, 0x4A], "label": "Ctrl + Alt + J"},
    "niwa-agent": {"keys": [0x11, 0x14], "label": "Ctrl + Caps Lock"},
}
output = queue.SimpleQueue()


def emit(event: str, action: str, label: str) -> None:
    output.put({"type": "hotkey", "event": event, "action": action, "hotkey": label})


class KeyboardHookData(ctypes.Structure):
    _fields_ = [
        ("vk_code", wintypes.DWORD),
        ("scan_code", wintypes.DWORD),
        ("flags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("extra_info", ctypes.c_size_t),
    ]


class MouseHookData(ctypes.Structure):
    _fields_ = [
        ("point", wintypes.POINT),
        ("mouse_data", wintypes.DWORD),
        ("flags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("extra_info", ctypes.c_size_t),
    ]


HOOK_CALLBACK = ctypes.WINFUNCTYPE(ctypes.c_ssize_t, ctypes.c_int, wintypes.WPARAM, wintypes.LPARAM)
user32 = ctypes.WinDLL("user32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
user32.SetWindowsHookExW.argtypes = [ctypes.c_int, HOOK_CALLBACK, wintypes.HINSTANCE, wintypes.DWORD]
user32.SetWindowsHookExW.restype = wintypes.HANDLE
user32.CallNextHookEx.argtypes = [wintypes.HANDLE, ctypes.c_int, wintypes.WPARAM, wintypes.LPARAM]
user32.CallNextHookEx.restype = ctypes.c_ssize_t
user32.UnhookWindowsHookEx.argtypes = [wintypes.HANDLE]
user32.UnhookWindowsHookEx.restype = wintypes.BOOL
user32.GetMessageW.argtypes = [ctypes.POINTER(wintypes.MSG), wintypes.HWND, wintypes.UINT, wintypes.UINT]
user32.GetMessageW.restype = ctypes.c_int
user32.SetTimer.argtypes = [wintypes.HWND, ctypes.c_size_t, wintypes.UINT, ctypes.c_void_p]
user32.SetTimer.restype = ctypes.c_size_t
user32.KillTimer.argtypes = [wintypes.HWND, ctypes.c_size_t]
user32.GetAsyncKeyState.argtypes = [ctypes.c_int]
user32.GetAsyncKeyState.restype = ctypes.c_short
user32.TranslateMessage.argtypes = [ctypes.POINTER(wintypes.MSG)]
user32.DispatchMessageW.argtypes = [ctypes.POINTER(wintypes.MSG)]
kernel32.GetModuleHandleW.argtypes = [wintypes.LPCWSTR]
kernel32.GetModuleHandleW.restype = wintypes.HMODULE


def tap_key(key: int) -> None:
    user32.keybd_event(key, 0, 0, LOCALFLOW_INJECTED_MARKER)
    user32.keybd_event(key, 0, KEYEVENTF_KEYUP, LOCALFLOW_INJECTED_MARKER)


def normalize_shortcuts(value: object) -> list[tuple[str, str, tuple[int, ...]]]:
    source = value if isinstance(value, dict) else DEFAULT_SHORTCUTS
    shortcuts: list[tuple[str, str, tuple[int, ...]]] = []
    assigned = [set(binding["keys"]) for binding in source.values() if isinstance(binding, dict) and isinstance(binding.get("keys"), list)]
    for action, default in DEFAULT_SHORTCUTS.items():
        binding = source.get(action, default) if isinstance(source, dict) else default
        # The user turned this shortcut off (host/shortcuts.cjs writes false).
        if binding is False:
            continue
        if binding is None:
            continue
        # The default of a new action never takes a shortcut the user already assigned.
        if action not in source and set(default["keys"]) in assigned:
            continue
        keys = binding.get("keys") if isinstance(binding, dict) else None
        label = binding.get("label") if isinstance(binding, dict) else None
        if not isinstance(keys, list) or not keys or not all(isinstance(key, int) and 0 < key <= 0xFF for key in keys):
            keys = default["keys"]
            label = default["label"]
        shortcuts.append((action, str(label or action), tuple(dict.fromkeys(keys))))
    return shortcuts


def load_shortcuts() -> list[tuple[str, str, tuple[int, ...]]]:
    try:
        return normalize_shortcuts(json.loads(os.environ.get("LOCALFLOW_SHORTCUTS_JSON", "")))
    except (TypeError, ValueError):
        return normalize_shortcuts(DEFAULT_SHORTCUTS)


def effective_down_keys(physical_keys: set[int]) -> set[int]:
    keys = set(physical_keys)
    for generic, sides in MODIFIER_SIDES.items():
        if keys.intersection(sides):
            keys.add(generic)
    return keys


def current_action(shortcuts: list[tuple[str, str, tuple[int, ...]]], down_keys: set[int]) -> tuple[str, str, tuple[int, ...]] | None:
    matches = [shortcut for shortcut in shortcuts if all(key in down_keys for key in shortcut[2])]
    return max(matches, key=lambda shortcut: len(shortcut[2]), default=None)


def restore_caps_after_shortcut(keys: tuple[int, ...]) -> None:
    if VK_CAPITAL not in keys:
        return
    threading.Timer(0.04, tap_key, args=(VK_CAPITAL,)).start()


def main() -> None:
    shortcuts = load_shortcuts()
    physical_keys: set[int] = set()
    active: tuple[str, str, tuple[int, ...]] | None = None
    waiting: tuple[tuple[str, str, tuple[int, ...]], threading.Timer] | None = None
    spent: set[int] = set()
    swallowed_keys: set[int] = set()
    state_lock = threading.RLock()
    release_timer = 0
    deferred_copy_keys: set[int] = set()
    audio_keys: set[int] = set()
    copy_chord_used = False
    text_menu_pressed = False
    capture_mode = threading.Event()
    if os.environ.get("LOCALFLOW_SHORTCUT_CAPTURE") == "1":
        capture_mode.set()

    # Never wait on the host's stdout pipe inside a Windows input hook.
    def write_events() -> None:
        while True:
            print(json.dumps(output.get()), flush=True)

    def read_commands() -> None:
        nonlocal shortcuts
        for line in sys.stdin:
            try:
                command = json.loads(line)
            except (TypeError, ValueError):
                continue
            if not isinstance(command, dict):
                continue
            if command.get("type") == "paste":
                change = command.get("change")
                if change is not None and user32.GetClipboardSequenceNumber() & 0xFFFFFFFF != change:
                    output.put({"type": "paste-result", "id": command.get("id"), "ok": False, "clipboardChanged": True, "error": "Clipboard changed before paste. Your new copy was kept."})
                    continue
                try:
                    paste_clipboard(LOCALFLOW_INJECTED_MARKER, command.get("sequence"))
                    output.put({"type": "paste-result", "id": command.get("id"), "ok": True})
                except Exception as error:
                    output.put({"type": "paste-result", "id": command.get("id"), "ok": False, "blocked": isinstance(error, PermissionError), "error": str(error)})
            if isinstance(command.get("shortcuts"), dict):
                shortcuts = normalize_shortcuts(command["shortcuts"])
            if isinstance(command.get("capture"), bool):
                if command["capture"]:
                    capture_mode.set()
                else:
                    capture_mode.clear()
                output.put({"type": "capture-state", "active": capture_mode.is_set()})

    def press(now: tuple[str, str, tuple[int, ...]]) -> None:
        nonlocal active, spent
        emit("pressed", now[0], now[1])
        active = now
        spent = set(now[2])

    def release() -> None:
        nonlocal active
        if active is not None:
            emit("released", active[0], active[1])
            restore_caps_after_shortcut(active[2])
        active = None

    def finish_waiting(timer: threading.Timer) -> None:
        nonlocal waiting
        with state_lock:
            if waiting is not None and waiting[1] is timer:
                now, waiting = waiting[0], None
                press(now)

    def update_active() -> None:
        nonlocal active, waiting, spent
        with state_lock:
            if capture_mode.is_set():
                if waiting is not None:
                    waiting[1].cancel()
                active, waiting, spent = None, None, set()
                return
            now = current_action(shortcuts, effective_down_keys(physical_keys))
            if now is None:
                spent = set()
            elif set(now[2]) < spent:
                # Letting go of a longer shortcut does not press the shorter one inside it.
                now = None
            if waiting is not None:
                if now == waiting[0]:
                    return
                waiting[1].cancel()
                tapped, waiting = waiting[0], None
                if now is None:
                    press(tapped)
                    release()
                    spent = set()
                    return
            if now == active:
                return
            release()
            if now is None:
                return
            if any(set(now[2]) < set(other[2]) for other in shortcuts):
                timer = threading.Timer(LONGER_SHORTCUT_SECONDS, lambda: finish_waiting(timer))
                timer.daemon = True
                waiting = (now, timer)
                timer.start()
            else:
                press(now)

    @HOOK_CALLBACK
    def keyboard_hook(code: int, message: int, data_pointer: int) -> int:
        nonlocal copy_chord_used, release_timer
        if code >= 0:
            data = ctypes.cast(data_pointer, ctypes.POINTER(KeyboardHookData)).contents
            altgr_control = data.vk_code == 0xA2 and data.scan_code == ALTGR_CONTROL_SCAN
            if data.extra_info != LOCALFLOW_INJECTED_MARKER and not altgr_control:
                # Defer bare F2/F3 until release so the chord never renames/searches in the source app.
                copy_key = not capture_mode.is_set() and data.vk_code in (0x71, 0x72) and any(action == "select-copy" and set(keys) == {0x71, 0x72} for action, _, keys in shortcuts)
                if message in (WM_KEYDOWN, WM_SYSKEYDOWN):
                    if copy_key:
                        deferred_copy_keys.add(data.vk_code)
                    physical_keys.add(data.vk_code)
                    update_active()
                    if not release_timer and (waiting or active):
                        release_timer = user32.SetTimer(None, 0, 100, None)
                    # The note must not receive the letter that opened it, and neither must the app below.
                    if active is not None and active[0] in SWALLOWING_ACTIONS and data.vk_code in active[2]:
                        swallowed_keys.add(data.vk_code)
                    if data.vk_code in swallowed_keys:
                        return 1
                    if copy_key and {0x71, 0x72}.issubset(physical_keys):
                        copy_chord_used = True
                elif message in (WM_KEYUP, WM_SYSKEYUP):
                    physical_keys.discard(data.vk_code)
                    update_active()
                    if data.vk_code in swallowed_keys:
                        swallowed_keys.discard(data.vk_code)
                        return 1
                    if data.vk_code in deferred_copy_keys:
                        deferred_copy_keys.discard(data.vk_code)
                        if not copy_chord_used:
                            tap_key(data.vk_code)
                        if not deferred_copy_keys:
                            copy_chord_used = False
                        return 1
                if copy_key:
                    return 1
        return user32.CallNextHookEx(None, code, message, data_pointer)

    @HOOK_CALLBACK
    def mouse_hook(code: int, message: int, data_pointer: int) -> int:
        nonlocal text_menu_pressed
        if code >= 0 and message in (0x0204, 0x0205):
            if message == 0x0204 and not capture_mode.is_set() and 0x11 in effective_down_keys(physical_keys):
                text_menu_pressed = True
                data = ctypes.cast(data_pointer, ctypes.POINTER(MouseHookData)).contents
                output.put({"type": "text-selection", "x": data.point.x, "y": data.point.y})
                return 1
            if message == 0x0205 and text_menu_pressed:
                text_menu_pressed = False
                return 1
        if code >= 0 and message in (WM_XBUTTONDOWN, WM_XBUTTONUP):
            data = ctypes.cast(data_pointer, ctypes.POINTER(MouseHookData)).contents
            key = VK_XBUTTON1 if (data.mouse_data >> 16) & 0xFFFF == 1 else VK_XBUTTON2
            if capture_mode.is_set():
                if message == WM_XBUTTONDOWN:
                    binding = {"keys": [key], "label": "Mouse Back" if key == VK_XBUTTON1 else "Mouse Forward"}
                    output.put({"type": "shortcut-captured", "binding": binding})
                return 1
            was_assigned = active is not None and key in active[2]
            if message == WM_XBUTTONDOWN:
                physical_keys.add(key)
            else:
                physical_keys.discard(key)
            update_active()
            if was_assigned or (active is not None and key in active[2]):
                return 1
        return user32.CallNextHookEx(None, code, message, data_pointer)

    module = kernel32.GetModuleHandleW(None)
    keyboard_handle = user32.SetWindowsHookExW(WH_KEYBOARD_LL, keyboard_hook, module, 0)
    # The editor must receive side buttons before any mouse shortcut is assigned.
    mouse_handle = user32.SetWindowsHookExW(WH_MOUSE_LL, mouse_hook, module, 0)

    try:
        threading.Thread(target=write_events, daemon=True).start()
        # SendInput is independent of either hook. Its result depends on the active window.
        output.put({"type": "ready", "access": {
            "listen": "ready" if keyboard_handle else "blocked",
            "mouse": "ready" if mouse_handle else "blocked",
            "post": "unknown",
        }})
        threading.Thread(target=read_commands, daemon=True).start()
        message = wintypes.MSG()
        while user32.GetMessageW(ctypes.byref(message), None, 0, 0) > 0:
            # Check on the hook thread, after Windows updates its async key state.
            # Suppressed keys and mouse buttons do not reach that state.
            if message.message == WM_TIMER and release_timer and message.wParam == release_timer:
                with state_lock:
                    if active and active[0] in ("dictation", "voice-prompt", "niwa-agent"):
                        observed = physical_keys - swallowed_keys - deferred_copy_keys - {VK_XBUTTON1, VK_XBUTTON2}
                        missing = {key for key in observed if not user32.GetAsyncKeyState(key) & 0x8000}
                        if missing:
                            physical_keys.difference_update(missing)
                            update_active()
                    if not waiting and not active:
                        user32.KillTimer(None, release_timer)
                        release_timer = 0
                continue
            user32.TranslateMessage(ctypes.byref(message))
            user32.DispatchMessageW(ctypes.byref(message))
    finally:
        if release_timer:
            user32.KillTimer(None, release_timer)
        if mouse_handle:
            user32.UnhookWindowsHookEx(mouse_handle)
        if keyboard_handle:
            user32.UnhookWindowsHookEx(keyboard_handle)


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--self-check":
        configured = normalize_shortcuts({
            "dictation": {"keys": [5], "label": "Mouse Back"},
            "niwa-agent": {"keys": [0x11, VK_CAPITAL], "label": "Ctrl + Caps Lock"},
        })
        assert configured[1] == ("dictation", "Mouse Back", (5,))
        assert "quick-note" not in [action for action, _, _ in normalize_shortcuts({"dictation": {"keys": [0x4E, 0x12, 0x11], "label": "Mine"}})]
        assert "command-search" not in [action for action, _, _ in normalize_shortcuts({"command-search": False})]
        assert ("command-search", "Ctrl + Shift + K", (0x11, 0x10, 0x4B)) in normalize_shortcuts({})
        assert ("join-call", "Ctrl + Alt + J", (0x11, 0x12, 0x4A)) in normalize_shortcuts({})
        assert "join-call" not in [action for action, _, _ in normalize_shortcuts({"join-call": False})]
        assert configured[-1] == ("niwa-agent", "Ctrl + Caps Lock", (0x11, VK_CAPITAL))
        assert effective_down_keys({0xA2, 0xA0}) >= {VK_CONTROL, VK_SHIFT}
        assert current_action(configured, {VK_XBUTTON1}) == configured[1]
        assert current_action(normalize_shortcuts({"paste-audio": None}), {VK_CONTROL, 0x78}) is None
        print("hotkey watcher config check passed")
    else:
        main()
