const fs = require("fs");
const path = require("path");
const BUNDLED_WHISPER_MODELS = ["large-v3"];
const packaged = process.env.LOCALFLOW_PACKAGED === '1';
const userData = () => process.env.LOCALFLOW_USER_DATA || (process.platform === 'darwin'
  ? path.join(require('os').homedir(), 'Library', 'Application Support', 'LocalFlow')
  : path.join(process.env.APPDATA, 'localflow'));

function appRoot() {
  return process.env.LOCALFLOW_APP_ROOT || path.resolve(__dirname, "..");
}

function resourcesRoot() {
  return appRoot();
}

function dotEnvPath() {
  return packaged ? path.join(userData(), ".env") : path.join(appRoot(), ".env");
}

function loadDotEnv() {
  const envPath = dotEnvPath();
  if (!fs.existsSync(envPath)) {
    return;
  }
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) {
      continue;
    }
    const index = trimmed.indexOf("=");
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^["']|["']$/g, "");
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function bundledCodexBinary() {
  const mac = process.platform === "darwin";
  const platform = mac ? `darwin-${process.arch}` : "win32-x64";
  const target = mac ? `${process.arch === "arm64" ? "aarch64" : "x86_64"}-apple-darwin` : "x86_64-pc-windows-msvc";
  return path.join(appRoot(), "node_modules", "@openai", `codex-${platform}`, "vendor", target, "bin", mac ? "codex" : "codex.exe");
}

function resolveCodexBinary() {
  const candidates = [process.env.LOCALFLOW_CODEX_BIN, bundledCodexBinary()].filter(Boolean);
  const binary = candidates.find((candidate) => fs.existsSync(candidate));
  if (!binary) throw new Error('LocalFlow Codex runtime is missing. Repair the installation or run npm ci in the source checkout.');
  return binary;
}

function resolveNiwaCodexBinary() {
  if (process.env.LOCALFLOW_NIWA_CODEX_BIN) return process.env.LOCALFLOW_NIWA_CODEX_BIN;
  return resolveCodexBinary();
}

// Claude background tasks are an opt-in add-on of one profile (scripts/install-claude-agent-macos.sh, scripts/install-claude-agent-windows.ps1).
// LocalFlow builds do not contain the Claude Agent SDK, so the feature stays hidden without it.
function resolveClaudeSdk() {
  const file = process.env.LOCALFLOW_CLAUDE_SDK || path.join(userData(), "runtime", "claude-agent", "node_modules", "@anthropic-ai", "claude-agent-sdk", "sdk.mjs");
  return fs.existsSync(file) ? file : null;
}

function nodeVersionFolders(home) {
  const root = path.join(home, ".nvm", "versions", "node");
  try { return fs.readdirSync(root).sort((left, right) => right.localeCompare(left, "en", { numeric: true })).map((version) => path.join(root, version, "bin")); } catch { return []; }
}

// Apps started from Finder do not get the shell's PATH, so the known install locations are checked directly.
// On Windows the installer, WinGet and npm each use their own folder; PATH covers a custom one. The npm command is a script, so its program is used.
function resolveClaudeBinary() { return resolveBoardBinary("claude"); }
function resolveBoardBinary(worker) {
  const name = { claude: "claude", codex: "codex", cursor: "cursor-agent" }[worker];
  const configured = process.env[`LOCALFLOW_${worker.toUpperCase()}_BIN`];
  // ensureRuntimeEnv sets the bundled default for internal requests. Board tasks
  // prefer a separately installed CLI unless the user explicitly selected one.
  if (configured && (worker !== "codex" || configured !== bundledCodexBinary())) return fs.existsSync(configured) ? configured : null;
  const home = require("os").homedir();
  const candidates = process.platform === "win32"
    ? [
        path.join(home, ".local", "bin", name + ".exe"),
        worker === "cursor" && process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "cursor-agent", "cursor-agent.exe"),
        process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Microsoft", "WinGet", "Links", name + ".exe"),
        ...[process.env.APPDATA && path.join(process.env.APPDATA, "npm"), ...(process.env.PATH || "").split(";")]
          .filter((folder) => folder && path.isAbsolute(folder))
          .flatMap((folder) => [path.join(folder, name + ".exe"),
            worker === "codex" && path.join(folder, "node_modules", "@openai", "codex", "bin", "codex.js"),
            worker === "claude" && path.join(folder, "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe")]),
      ].filter(Boolean)
    : [
        path.join(home, ".local", "bin"), path.join(home, ".claude", "local"), "/opt/homebrew/bin", "/usr/local/bin",
        ...(process.env.PATH || "").split(":").filter((folder) => path.isAbsolute(folder)),
        // npm's own folder when it is not one of the above, and Node version managers, newest first.
        path.join(home, ".npm-global", "bin"), path.join(home, ".volta", "bin"), path.join(home, ".bun", "bin"), ...nodeVersionFolders(home),
      ].map((folder) => path.join(folder, name));
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found && worker === "codex") {
    try { return resolveCodexBinary(); } catch { return null; }
  }
  return found || null;
}

function bundledWhisperRoot() {
  const candidates = [
    path.join(appRoot(), "models", "whisper"),
  ];
  return candidates.find((candidate) =>
    BUNDLED_WHISPER_MODELS.every((model) => fs.existsSync(path.join(candidate, model, "model.bin")))
  );
}

function persistDotEnvValue(key, value) {
  const envPath = dotEnvPath();
  const line = `${key}=${value}`;
  if (!fs.existsSync(envPath)) {
    fs.writeFileSync(envPath, `${line}\n`, "utf8");
    return;
  }
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  let updated = false;
  const nextLines = lines.map((currentLine) => {
    const trimmed = currentLine.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) {
      return currentLine;
    }
    const currentKey = trimmed.slice(0, trimmed.indexOf("=")).trim();
    if (currentKey !== key) {
      return currentLine;
    }
    updated = true;
    return line;
  });
  if (!updated) {
    nextLines.push(line);
  }
  fs.writeFileSync(envPath, `${nextLines.join("\n").replace(/\n+$/g, "")}\n`, "utf8");
}

function ensureRuntimeEnv() {
  const bundledRuntimeDir = path.join(resourcesRoot(), "runtime");
  const defaultRuntimeDir = packaged
    ? path.join(userData(), "runtime")
    : bundledRuntimeDir;
  const runtimeDir = process.env.LOCALFLOW_DATA_DIR || defaultRuntimeDir;
  const cacheDir = path.join(runtimeDir, "cache");
  const tempDir = path.join(runtimeDir, "temp");
  const hfDir = path.join(cacheDir, "huggingface");
  const bundledCudaBinDir = path.join(bundledRuntimeDir, "cuda", "bin");
  const cudaBinDir = process.env.LOCALFLOW_CUDA_BIN || (fs.existsSync(bundledCudaBinDir)
    ? bundledCudaBinDir
    : path.join(runtimeDir, "cuda", "bin"));
  const bundledPythonPackages = path.join(bundledRuntimeDir, "python-packages");

  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.mkdirSync(tempDir, { recursive: true });
  fs.mkdirSync(hfDir, { recursive: true });
  fs.mkdirSync(cudaBinDir, { recursive: true });

  process.env.LOCALFLOW_DATA_DIR = runtimeDir;
  process.env.LOCALFLOW_TEMP_DIR = process.env.LOCALFLOW_TEMP_DIR || tempDir;
  process.env.TMP = process.env.LOCALFLOW_TEMP_DIR;
  process.env.TEMP = process.env.LOCALFLOW_TEMP_DIR;
  process.env.HF_HOME = process.env.HF_HOME || hfDir;
  process.env.HUGGINGFACE_HUB_CACHE = process.env.HUGGINGFACE_HUB_CACHE || path.join(hfDir, "hub");
  process.env.HF_HUB_CACHE = process.env.HF_HUB_CACHE || process.env.HUGGINGFACE_HUB_CACHE;
  process.env.XDG_CACHE_HOME = process.env.XDG_CACHE_HOME || cacheDir;
  process.env.PYTHONIOENCODING = "utf-8";
  if (packaged && process.platform === "darwin") {
    process.env.PYTHONDONTWRITEBYTECODE = "1";
    process.env.PYTHONNOUSERSITE = "1";
  }
  process.env.LOCALFLOW_CUDA_BIN = cudaBinDir;
  process.env.LOCALFLOW_CODEX_BIN = resolveCodexBinary();
  process.env.LOCALFLOW_WHISPER_DOWNLOAD_ROOT = process.env.LOCALFLOW_WHISPER_DOWNLOAD_ROOT || bundledWhisperRoot() || path.join(runtimeDir, "models", "whisper");
  if (fs.existsSync(bundledPythonPackages)) {
    process.env.PYTHONPATH = [bundledPythonPackages, process.env.PYTHONPATH].filter(Boolean).join(path.delimiter);
  }
  process.env.PATH = `${cudaBinDir}${path.delimiter}${process.env.PATH || ""}`;
}

function resolvePython() {
  if (process.platform === "darwin") {
    // A packaged app carries its own interpreter; older installs kept a venv in the profile.
    const bundled = path.join(resourcesRoot(), "runtime", "python", "bin", "python3.11");
    if (packaged && fs.existsSync(bundled)) return { command: process.env.LOCALFLOW_PYTHON || bundled, args: [] };
    const root = packaged ? path.join(userData(), "runtime") : appRoot();
    const venv = path.join(root, ".venv", "bin", "python");
    return { command: process.env.LOCALFLOW_PYTHON || (fs.existsSync(venv) ? venv : "/usr/bin/python3"), args: [] };
  }
  const bundledPython = path.join(resourcesRoot(), "runtime", "python", "python.exe");
  if (fs.existsSync(bundledPython)) {
    return { command: bundledPython, args: [] };
  }
  const root = appRoot();
  const venvPython = path.join(root, ".venv", "Scripts", "python.exe");
  if (fs.existsSync(venvPython)) {
    return { command: venvPython, args: [] };
  }
  if (process.env.LOCALFLOW_PYTHON) {
    return { command: process.env.LOCALFLOW_PYTHON, args: [] };
  }
  return { command: "py", args: ["-3.11"] };
}

module.exports = { appRoot, resourcesRoot, loadDotEnv, persistDotEnvValue, ensureRuntimeEnv, resolvePython, resolveCodexBinary, resolveNiwaCodexBinary, resolveClaudeSdk, resolveClaudeBinary, resolveBoardBinary, BUNDLED_WHISPER_MODELS };
