const fs = require("fs");
const path = require("path");

const SHORTCUT_ACTIONS = new Set(["dictation", "import-audio", "reset-session", "niwa-agent", "select-copy", "quick-note"]);
const FORBIDDEN_SHORTCUT_KEYS = new Set([0x01, 0x02, 0x04]);
const DEFAULT_SHORTCUTS = Object.freeze({
  "select-copy": { keys: [0x71, 0x72], label: "F2 + F3" },
  "niwa-agent": process.platform === "darwin"
    ? { keys: [0x11, 0x12], label: "Ctrl + Option" }
    : { keys: [0x11, 0x14], label: "Ctrl + Caps Lock" },
  "quick-note": { keys: [0x11, 0x12, 0x4e], label: process.platform === "darwin" ? "Ctrl + Option + N" : "Ctrl + Alt + N" },
  dictation: { keys: [0x11, 0x10], label: "Ctrl + Shift" },
  "import-audio": { keys: [0x11, 0x4f], label: "Ctrl + O" },
  "reset-session": { keys: [0x11, 0x52], label: "Ctrl + R" },
});
const ACTION_NAMES = { dictation: "Quick dictation", "import-audio": "Import audio", "reset-session": "Reset session", "niwa-agent": "Talk to Niwa", "select-copy": "Select Copy", "quick-note": "Note anywhere" };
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

function isAllowedAction(action) { return SHORTCUT_ACTIONS.has(action); }

function readShortcuts(userDataPath) {
  const defaults = defaultShortcuts();
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath(userDataPath), "utf8"));
    const saved = new Set();
    for (const action of SHORTCUT_ACTIONS) {
      if (!parsed?.[action]) continue;
      defaults[action] = normalizeShortcutBinding(parsed[action]);
      saved.add(signature(defaults[action]));
    }
    // The default of a new action never takes a shortcut the user already assigned; it stays unassigned.
    for (const action of SHORTCUT_ACTIONS) if (!parsed?.[action] && saved.has(signature(defaults[action]))) delete defaults[action];
  } catch {
    // Missing or invalid local settings use the working defaults.
  }
  return defaults;
}

function ensureShortcuts(userDataPath) {
  const config = readShortcuts(userDataPath);
  fs.mkdirSync(userDataPath, { recursive: true });
  fs.writeFileSync(configPath(userDataPath), `${JSON.stringify(config, null, 2)}\n`, "utf8");
  return config;
}

function saveShortcut(userDataPath, action, binding) {
  if (!isAllowedAction(action)) throw new Error("Unknown shortcut action.");
  const normalized = normalizeShortcutBinding(binding);
  const config = readShortcuts(userDataPath);
  const conflict = Object.entries(config).find(([otherAction, otherBinding]) => (
    otherAction !== action && signature(otherBinding) === signature(normalized)
  ));
  if (conflict) throw new Error(`That shortcut is already assigned to ${ACTION_NAMES[conflict[0]]}.`);
  config[action] = normalized;
  fs.mkdirSync(userDataPath, { recursive: true });
  fs.writeFileSync(configPath(userDataPath), `${JSON.stringify(config, null, 2)}\n`, "utf8");
  return config;
}

module.exports = { ensureShortcuts, normalizeShortcutBinding, readShortcuts, saveShortcut };
