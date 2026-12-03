from __future__ import annotations

import ctypes
import json
import sys
import time


VK_SHIFT = 0x10
VK_CONTROL = 0x11
VK_MENU = 0x12  # Alt
VK_CAPITAL = 0x14  # CapsLock physical key / toggle key


def emit(event: str, action: str, hotkey: str) -> None:
    sys.stdout.write(json.dumps({"type": "hotkey", "event": event, "action": action, "hotkey": hotkey}) + "\n")
    sys.stdout.flush()


def is_down(key: int) -> bool:
    return bool(ctypes.windll.user32.GetAsyncKeyState(key) & 0x8000)


def tap_key(key: int) -> None:
    ctypes.windll.user32.keybd_event(key, 0, 0, 0)
    ctypes.windll.user32.keybd_event(key, 0, 0x0002, 0)


def restore_caps_after_companion_hotkey(action: str) -> None:
    if action not in {"hermes-devona", "hermes-eclips"}:
        return
    # CapsLock normally toggles when used as a hold-to-talk key. Tap it once
    # after release so Ctrl+Caps/Alt+Caps behaves like a momentary hotkey.
    time.sleep(0.04)
    tap_key(VK_CAPITAL)


def current_action() -> tuple[str, str] | None:
    ctrl = is_down(VK_CONTROL)
    shift = is_down(VK_SHIFT)
    alt = is_down(VK_MENU)
    caps = is_down(VK_CAPITAL)

    # Hermes companion channels. Keep these distinct from normal Ctrl+Shift dictation.
    if alt and caps:
        return ("hermes-eclips", "Alt+CapsLock")
    if ctrl and caps and not alt:
        return ("hermes-devona", "Ctrl+CapsLock")

    # Normal LocalFlow quick dictation/paste. Do not change this behavior.
    if ctrl and shift and not alt and not caps:
        return ("dictation", "Ctrl+Shift")

    return None


def main() -> None:
    active: tuple[str, str] | None = None
    while True:
        now = current_action()
        if now != active:
            if active is not None:
                emit("released", active[0], active[1])
                restore_caps_after_companion_hotkey(active[0])
            if now is not None:
                emit("pressed", now[0], now[1])
            active = now
        time.sleep(0.025)


if __name__ == "__main__":
    main()
