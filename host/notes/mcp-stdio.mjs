// For programs that start an MCP server themselves: passes stdin to the LocalFlow MCP address and the answers back.
//   LOCALFLOW_NOTES_TOKEN=… node mcp-stdio.mjs [http://127.0.0.1:47823/mcp]
import { createInterface } from 'node:readline';

const address = process.argv[2] || process.env.LOCALFLOW_NOTES_URL || 'http://127.0.0.1:47823/mcp', token = process.env.LOCALFLOW_NOTES_TOKEN;
if (!token || !/^http:\/\/(127\.0\.0\.1|localhost):\d+\/mcp$/.test(address)) { console.error('Set LOCALFLOW_NOTES_TOKEN and use the address shown in LocalFlow → Settings → Connections.'); process.exit(1); }
let chain = Promise.resolve();
createInterface({ input: process.stdin }).on('line', line => {
  if (!line.trim()) return;
  chain = chain.then(async () => {
    let id; try { id = JSON.parse(line).id; } catch { return; }
    try {
      const response = await fetch(address, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${token}` }, body: line }), text = await response.text();
      if (response.status === 200) process.stdout.write(`${text}\n`); else if (response.status !== 202 && id !== undefined) process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message: JSON.parse(text).error || `LocalFlow answered ${response.status}.` } })}\n`);
    } catch { if (id !== undefined) process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message: 'LocalFlow is not running, or its local connection is turned off.' } })}\n`); }
  });
});
