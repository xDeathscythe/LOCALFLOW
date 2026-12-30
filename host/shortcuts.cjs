const fs = require("fs");
const path = require("path");

const SHORTCUT_ACTIONS = new Set(["dictation", "voice-prompt", "paste-audio", "import-audio", "reset-session", "niwa-agent", "select-copy", "quick-note", "command-search", "join-call"]);
// Actions that can be turned off; the file keeps `false` for them, so their default does not come back.
const OPTIONAL_ACTIONS = new Set(["quick-note", "command-search", "join-call"]);
const FORBIDDEN_SHORTCUT_KEYS = new Set([0x01, 0x02, 0x04]);
const DEFAULT_SHORTCUTS = Object.freeze({
  "select-copy": { keys: [0x71, 0x72], label: "F2 + F3" },
  "niwa-agent": process.platform === "darwin"
    ? { keys: [0x11, 0x12], label: "Ctrl + Option" }
    : { keys: [0x11, 0x14], label: "Ctrl + Caps Lock" },
  "quick-note": { keys: [0x11, 0x12, 0x4e], label: process.platform === "darwin" ? "Ctrl + Option + N" : "Ctrl + Alt + N" },
  // Cmd is the key code 0x5B on macOS (scripts/macos-input.swift), as the Windows key is on Windows.
  "command-search": process.platform === "darwin" ? { keys: [0x5b, 0x10, 0x4b], label: "Cmd + Shift + K" } : { keys: [0x11, 0x10, 0x4b], label: "Ctrl + Shift + K" },
  // Opens the video link of the running call, or of the next one today (host/tray-events.cjs).
  "join-call": { keys: [0x11, 0x12, 0x4a], label: process.platform === "darwin" ? "Ctrl + Option + J" : "Ctrl + Alt + J" },
  dictation: { keys: [0x11, 0x10], label: "Ctrl + Shift" },
  "voice-prompt": { keys: [0x11, 0x77], label: "Ctrl + F8" },
  "paste-audio": { keys: [0x11, 0x78], label: "Ctrl + F9" },
  "import-audio": { keys: [0x11, 0x4f], label: "Ctrl + O" },
  "reset-session": { keys: [0x11, 0x52], label: "Ctrl + R" },
});
const ACTION_NAMES = { dictation: "Quick dictation", "voice-prompt": "Voice prompt", "paste-audio": "Paste audio", "import-audio": "Import audio", "reset-session": "Reset session", "niwa-agent": "Talk to Stormy", "select-copy": "Select Copy", "quick-note": "Note anywhere", "command-search": "Command search", "join-call": "Join call" };
function normalizeShortcutBinding(binding) {
  const keys = Array.isArray(binding?.keys)
    ? [...new Set(binding.keys.filter((key) => Number.isInteger(key) && key > 0 && key <= 0xff))]
    : [];
  const label = typeof binding?.label === "string" ? binding.label.trim().slice(0, 80) : "";
  if (keys.length === 0 || keys.length > 4 || keys.some((key) => FORBIDDEN_SHORTCUT_KEYS.has(key)) || !label) {
    throw new Error("Invalid shortcut. Left, right, middle mouse buttons and wheel input are not supported.");
  }
  return { keys, label };
}

function defaultShortcuts() {
  return Object.fromEntries(Object.entries(DEFAULT_SHORTCUTS).map(([action, binding]) => [
    action,
    { keys: [...binding.keys], label: binding.label },
  ]));
}

const signature = (binding) => [...binding.keys].sort((left, right) => left - right).join("+");

function configPath(userDataPath) {
  return path.join(userDataPath, "shortcuts.json");
}

function conflict(config, action, { keys }) {
  return Object.entries(config).find(([other, binding]) =>
    other !== action && binding?.keys.length === keys.length && keys.every(key => binding.keys.includes(key))
  )?.[1];
}

function readSaved(userDataPath) {
  try { return JSON.parse(fs.readFileSync(configPath(userDataPath), "utf8")); } catch { return null; }
}
/** Actions the user turned off. */
function offActions(parsed) { return [...OPTIONAL_ACTIONS].filter(action => parsed?.[action] === false); }

function readShortcuts(userDataPath) {
  const defaults = defaultShortcuts();
  try {
    const parsed = readSaved(userDataPath);
    if (!parsed) throw new Error("No saved shortcuts.");
    for (const action of offActions(parsed)) delete defaults[action];
    for (const action of SHORTCUT_ACTIONS) {
      if (!parsed?.[action]) continue;
      defaults[action] = normalizeShortcutBinding(parsed[action]);
    }
    // The default of a new action never takes a shortcut the user already assigned; it stays unassigned.
    for (const action of SHORTCUT_ACTIONS) if (!parsed?.[action] && defaults[action] && conflict(defaults, action, defaults[action])) delete defaults[action];
  } catch {
    // Missing or invalid local settings use the working defaults.
  }
  return defaults;
}

function write(userDataPath, config) {
  const off = Object.fromEntries(offActions(readSaved(userDataPath)).map(action => [action, false]));
  fs.mkdirSync(userDataPath, { recursive: true });
  fs.writeFileSync(configPath(userDataPath), `${JSON.stringify({ ...off, ...config }, null, 2)}\n`, "utf8");
}
function ensureShortcuts(userDataPath) {
  const config = readShortcuts(userDataPath);
  write(userDataPath, config);
  return config;
}
/** What the keyboard helpers read: the shortcuts, and `false` for every action that is off. */
function watcherShortcuts(userDataPath) {
  return { ...Object.fromEntries(offActions(readSaved(userDataPath)).map(action => [action, false])), ...readShortcuts(userDataPath) };
}

function saveShortcut(userDataPath, action, binding) {
  if (!SHORTCUT_ACTIONS.has(action)) throw new Error("Unknown shortcut action.");
  if (binding === null) {
    if (!OPTIONAL_ACTIONS.has(action)) throw new Error("This shortcut cannot be turned off.");
    const config = readShortcuts(userDataPath);
    delete config[action];
    const saved = readSaved(userDataPath) || {};
    fs.mkdirSync(userDataPath, { recursive: true });
    fs.writeFileSync(configPath(userDataPath), `${JSON.stringify({ ...saved, ...config, [action]: false }, null, 2)}\n`, "utf8");
    return config;
  }
  const normalized = normalizeShortcutBinding(binding);
  const config = readShortcuts(userDataPath);
  const taken = Object.keys(config).find(other => other !== action && signature(config[other]) === signature(normalized));
  if (taken) throw new Error(`That shortcut is already assigned to ${ACTION_NAMES[taken]}.`);
  config[action] = normalized;
  const saved = readSaved(userDataPath) || {};
  if (saved[action] === false) delete saved[action];
  fs.mkdirSync(userDataPath, { recursive: true });
  fs.writeFileSync(configPath(userDataPath), `${JSON.stringify({ ...Object.fromEntries(offActions(saved).map(name => [name, false])), ...config }, null, 2)}\n`, "utf8");
  return config;
}

module.exports = { ensureShortcuts, normalizeShortcutBinding, readShortcuts, saveShortcut, watcherShortcuts };
