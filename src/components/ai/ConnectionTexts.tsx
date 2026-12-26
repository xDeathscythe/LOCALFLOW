import { useState } from 'react';
import { Check, Clipboard } from 'lucide-react';

export type StdioInfo = { command: string; args: string[]; cli?: string; platform?: string };
function Copy({ text, label = 'Copy' }: { text: string; label?: string }) { const [done, setDone] = useState(false); return <button type="button" onClick={() => void window.localflow.copyText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}>{done ? <Check size={13} /> : <Clipboard size={13} />}{done ? 'Copied' : label}</button>; }
const quote = (value: string, windows: boolean) => windows ? `"${value.replace(/"/g, '""')}"` : /^[\w./:-]+$/.test(value) ? value : `'${value.replace(/'/g, `'\\''`)}'`;
const toml = (value: string) => JSON.stringify(value);

/** Ready texts for Claude, Codex, other MCP clients and the command line, for the system LocalFlow runs on. */
export function ConnectionTexts({ url, token, stdio }: { url: string; token: string; stdio: StdioInfo | null }) {
  const windows = (stdio?.platform || (navigator.platform.startsWith('Win') ? 'win32' : 'darwin')) === 'win32', mcp = `${url}/mcp`, [client, setClient] = useState('claude-code');
  const command = stdio ? [stdio.command, ...stdio.args, mcp] : null, config = windows ? '%USERPROFILE%\\.codex\\config.toml' : '~/.codex/config.toml', desktopConfig = windows ? '%APPDATA%\\Claude\\claude_desktop_config.json' : '~/Library/Application Support/Claude/claude_desktop_config.json';
  const setToken = windows ? `$env:LOCALFLOW_NOTES_TOKEN = "${token}"` : `export LOCALFLOW_NOTES_TOKEN=${quote(token, false)}`;
  const texts: Record<string, { label: string; note: string; text: string }> = {
    'claude-code': { label: 'Claude Code', note: 'Run once in a terminal. Claude Code then has the notes tools in every project.', text: `claude mcp add --transport http --scope user localflow-notes ${mcp} --header ${quote(`Authorization: Bearer ${token}`, windows)}` },
    'claude-desktop': { label: 'Claude desktop app', note: `Add to ${desktopConfig} and restart the Claude app. It starts LocalFlow's small bridge program.`, text: JSON.stringify({ mcpServers: { 'localflow-notes': { command: command?.[0] || 'node', args: command?.slice(1) || [], env: { LOCALFLOW_NOTES_TOKEN: token } } } }, null, 2) },
    codex: { label: 'Codex', note: `Add to ${config}. Codex reads the token from the environment variable, so it is not stored in the file.`, text: `[mcp_servers.localflow-notes]\nurl = ${toml(mcp)}\nbearer_token_env_var = "LOCALFLOW_NOTES_TOKEN"\n\n# Before starting Codex:\n# ${setToken}` },
    'codex-stdio': { label: 'Codex (program)', note: `For Codex versions without HTTP servers: add to ${config}.`, text: `[mcp_servers.localflow-notes]\ncommand = ${toml(command?.[0] || 'node')}\nargs = [${(command?.slice(1) || []).map(toml).join(', ')}]\nenv = { LOCALFLOW_NOTES_TOKEN = ${toml(token)} }` },
    other: { label: 'Other MCP clients', note: 'For clients that take an MCP address (Streamable HTTP), such as Cursor, VS Code or Zed.', text: JSON.stringify({ mcpServers: { 'localflow-notes': { type: 'http', url: mcp, headers: { Authorization: `Bearer ${token}` } } } }, null, 2) },
    cli: { label: 'Command line', note: windows ? 'In PowerShell. Add the folder of localflow-notes.cmd to PATH to call it from anywhere.' : 'In Terminal. Link it into a folder on your PATH to call it from anywhere.', text: `${setToken}\n${stdio?.cli ? (windows ? `& ${quote(stdio.cli, true)}` : quote(stdio.cli, false)) : 'localflow-notes'} search plan\n\n# Also: list, read ID, create TITLE, append ID TEXT, files ID, people, views DB, templates DB, --help` },
    curl: { label: 'Scripts (HTTP)', note: 'The same token works for the HTTP API.', text: `curl -H "Authorization: Bearer ${token}" "${url}/v1/search?q=plan"` },
  };
  const current = texts[client];
  return <div className="connectionTexts">
    <div className="aiTabs" role="tablist" aria-label="Program to connect">{Object.entries(texts).map(([id, item]) => <button key={id} type="button" role="tab" aria-selected={client === id} onClick={() => setClient(id)}>{item.label}</button>)}</div>
    <div role="tabpanel" aria-label={current.label}><p>{current.note}</p><pre>{current.text}</pre><Copy text={current.text} label={`Copy for ${current.label}`} /></div>
  </div>;
}
