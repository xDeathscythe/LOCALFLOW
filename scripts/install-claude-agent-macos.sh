#!/bin/bash
# Adds Claude Opus background tasks to this Mac's LocalFlow profile.
# The tasks run through the Claude Code that is installed and signed in here, so they use that account.
# The Claude Agent SDK goes into the profile and stays across app updates; LocalFlow builds do not contain it.
# Anthropic does not allow apps to offer their users Claude plan sign-in, so this stays a personal, local add-on.
# Remove it with: rm -r "<profile>/runtime/claude-agent"
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$PWD/.local-tools/bin:$PATH"
command -v npm >/dev/null || { echo "Install Node 24 or add it to PATH." >&2; exit 1; }
target="${LOCALFLOW_USER_DATA:-$HOME/Library/Application Support/LocalFlow}/runtime/claude-agent"
mkdir -p "$target"
cp scripts/claude-agent/package.json scripts/claude-agent/package-lock.json "$target/"
# The SDK's own copy of Claude Code is optional and left out: LocalFlow runs the installed one.
npm ci --prefix "$target" --omit=optional --omit=peer --ignore-scripts --no-audit --no-fund
echo "Installed in $target. Restart LocalFlow, then choose Claude Opus 5.6 as the coding model."
