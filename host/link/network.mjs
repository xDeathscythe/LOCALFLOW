import { createSocket } from 'node:dgram';
import { hostname, networkInterfaces } from 'node:os';

// Connecting a UDP socket sends nothing; it only asks the system which address leads out.
const outward = () => new Promise(resolve => {
  const socket = createSocket('udp4'), done = address => { try { socket.close(); } catch { /* already closed */ } resolve(address); };
  socket.once('error', () => done()); socket.connect(53, '1.1.1.1', () => done(socket.address().address));
});
export async function homeEndpoints(port) {
  const first = await outward();
  const addresses = Object.values(networkInterfaces()).flat().filter(entry => entry.family === 'IPv4' && !entry.internal && !entry.address.startsWith('169.254.')).map(entry => entry.address);
  const name = hostname().split('.')[0].toLowerCase();
  return [...new Set([...addresses.filter(address => address === first), ...addresses])].slice(0, 4).concat(/^[a-z0-9-]{1,63}$/.test(name) ? `${name}.local` : []).map(host => `http://${host}:${port}`);
}
export async function listen(server, ports) {
  const attempt = port => new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '0.0.0.0', () => { server.off('error', reject); resolve(server.address().port); }); });
  for (const port of ports) try { return await attempt(port); } catch (error) { if (!['EADDRINUSE', 'EACCES'].includes(error.code)) throw error; if (port) await new Promise(resolve => setTimeout(resolve, 500)); }
  throw new Error('No network port is available.');
}
