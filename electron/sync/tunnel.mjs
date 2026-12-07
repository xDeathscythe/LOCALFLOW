// Cloudflare quick tunnel to the loopback sync host, adapted from Niwa Code host/cloudflare-tunnel.mjs.
// LocalFlow ships its own cloudflared, so remote access works without a separate installation.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export function cloudflaredExecutable(resourcesRoot) {
  if (process.env.CLOUDFLARED_EXE) return process.env.CLOUDFLARED_EXE;
  const bundled = join(resourcesRoot, 'runtime', 'tools', 'cloudflared', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
  return existsSync(bundled) ? bundled : 'cloudflared';
}

export function cloudflareTunnelArgs(localUrl) {
  const url = new URL(localUrl);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname) || !url.port) throw new Error('Remote access can expose only a loopback HTTP host.');
  return ['tunnel', '--no-autoupdate', '--url', url.href.replace(/\/$/, '')];
}

export async function publicTunnelHealthy(endpoint, environmentId, fetchImpl = fetch) {
  try {
    const response = await fetchImpl(`${endpoint}/api/status`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(5_000) });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return false;
    const status = await response.json();
    return status?.name === 'LocalFlow' && status?.runtime === 'ready' && status?.environmentId === environmentId;
  } catch {
    return false;
  }
}

export function startCloudflareTunnel(localUrl, { command, spawn: spawnImpl = spawn } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawnImpl(command || 'cloudflared', cloudflareTunnelArgs(localUrl), { env: { ...process.env, NO_COLOR: '1', TERM: 'dumb' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let output = '', endpoint = '', ready = false;
    const timeout = setTimeout(() => { child.kill(); reject(new Error('Direct remote tunnel did not become ready.')); }, 30_000);
    const inspect = chunk => {
      output = `${output}${chunk}`.slice(-32_000);
      endpoint ||= output.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i)?.[0] || '';
      if (!endpoint || !/Registered tunnel connection/i.test(output) || ready) return;
      ready = true; clearTimeout(timeout);
      resolve({ child, endpoint, transport: 'cloudflare-quic' });
    };
    child.stdout.on('data', inspect);
    child.stderr.on('data', inspect);
    child.once('error', error => { clearTimeout(timeout); if (!ready) reject(error); });
    child.once('exit', code => { clearTimeout(timeout); if (!ready) reject(new Error(`Direct remote tunnel stopped before startup (${code ?? 'unknown'}).`)); });
  });
}
