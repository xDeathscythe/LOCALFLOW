// Stand-ins for the services of the connections tests: a web server answering like GitHub, GitLab, Jira, Linear,
// Slack and a calendar or table address, and a mail server with TLS. Made-up data only; nothing leaves this computer.
import { createServer } from 'node:http';
import { createServer as createTls, TLSSocket } from 'node:tls';
import { createServer as createTcp } from 'node:net';
import { generateKeyPairSync, sign } from 'node:crypto';

// ── A self-signed certificate for 127.0.0.1 and localhost, written by hand in DER (no openssl needed). ──
const der = (tag, ...parts) => { const body = Buffer.concat(parts.map(part => Buffer.isBuffer(part) ? part : Buffer.from(part))); const length = body.length < 128 ? Buffer.from([body.length]) : body.length < 256 ? Buffer.from([0x81, body.length]) : Buffer.from([0x82, body.length >> 8, body.length & 255]); return Buffer.concat([Buffer.from([tag]), length, body]); };
const seq = (...parts) => der(0x30, ...parts), set = (...parts) => der(0x31, ...parts);
const oid = text => { const [a, b, ...rest] = text.split('.').map(Number), bytes = [a * 40 + b]; for (const value of rest) { const chunk = []; let v = value; do { chunk.unshift(v & 127); v >>= 7; } while (v); bytes.push(...chunk.map((byte, index) => index < chunk.length - 1 ? byte | 128 : byte)); } return der(0x06, Buffer.from(bytes)); };
const utf8 = text => der(0x0c, Buffer.from(text)), time = date => der(0x17, Buffer.from(date.toISOString().replace(/[-:T]/g, '').slice(2, 14) + 'Z'));
export function makeCertificate() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const name = seq(set(seq(oid('2.5.4.3'), utf8('localhost')))), algorithm = seq(oid('1.2.840.10045.4.3.2'));
  const san = seq(oid('2.5.29.17'), der(0x04, seq(der(0x82, Buffer.from('localhost')), der(0x87, Buffer.from([127, 0, 0, 1])))));
  const tbs = seq(der(0xa0, der(0x02, Buffer.from([2]))), der(0x02, Buffer.from([1, 2, 3, 4])), algorithm, name, seq(time(new Date(Date.now() - 86_400_000)), time(new Date(Date.now() + 86_400_000))), name, publicKey.export({ type: 'spki', format: 'der' }), der(0xa3, seq(san)));
  const certificate = seq(tbs, algorithm, der(0x03, Buffer.concat([Buffer.from([0]), sign('sha256', tbs, privateKey)])));
  return { cert: `-----BEGIN CERTIFICATE-----\n${certificate.toString('base64').replace(/.{64}/g, '$&\n')}\n-----END CERTIFICATE-----\n`, key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
}

/** A web server with routes: { 'GET /path': (request, body, url) => ({ status?, json?, text?, body? (bytes), type?, headers? }) }; 'GET /path/*' matches below. */
export async function webStandIn(routes) {
  const seen = [];
  const server = createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk; const url = new URL(request.url, 'http://127.0.0.1');
    seen.push({ method: request.method, path: url.pathname, search: url.search, headers: request.headers, body });
    const route = routes[`${request.method} ${url.pathname}`] || Object.entries(routes).find(([key]) => key.endsWith('*') && `${request.method} ${url.pathname}`.startsWith(key.slice(0, -1)))?.[1];
    const answer = route ? await route(request, body, url) : { status: 404, json: { message: 'Not Found' } };
    response.writeHead(answer.status || 200, { 'Content-Type': answer.type || (answer.json !== undefined ? 'application/json' : 'text/plain'), ...(answer.headers || {}) });
    response.end(answer.body !== undefined ? answer.body : answer.json !== undefined ? JSON.stringify(answer.json) : answer.text || '');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, seen, close: () => new Promise(resolve => server.close(resolve)) };
}

/** A mail server: port 465 style (TLS at once) or STARTTLS. Keeps the messages it received. */
export async function mailStandIn({ certificate, user = 'robin@example.org', password = 'app-password-123', starttls = false }) {
  const mails = [];
  const session = socket => {
    let buffer = '', data = null, mail = { to: [] }, authed = false, secure = !starttls;
    const say = line => socket.write(`${line}\r\n`);
    const handle = line => {
      if (data !== null) { if (line === '.') { mails.push({ ...mail, data: data.join('\r\n') }); data = null; mail = { to: [] }; say('250 2.0.0 queued'); } else data.push(line.startsWith('..') ? line.slice(1) : line); return; }
      const [verb] = line.split(' '), word = verb.toUpperCase();
      if (word === 'EHLO') { say('250-mail.example.test'); if (!secure) say('250-STARTTLS'); else say('250-AUTH PLAIN LOGIN'); say('250 SMTPUTF8'); }
      else if (word === 'STARTTLS' && !secure) { say('220 go ahead'); socket.removeAllListeners('data'); const upgraded = new TLSSocket(socket, { isServer: true, ...certificate }); secure = true; socket = upgraded; upgraded.on('data', onData); upgraded.on('error', () => {}); }
      else if (word === 'AUTH') { const plain = Buffer.from(line.split(' ')[2] || '', 'base64').toString('utf8').split('\0'); if (plain[1] === user && plain[2] === password) { authed = true; say('235 ok'); } else say('535 5.7.8 bad credentials'); }
      else if (word === 'MAIL') { if (!authed) return say('530 sign in first'); mail.from = /<(.*)>/.exec(line)[1]; say('250 ok'); }
      else if (word === 'RCPT') { mail.to.push(/<(.*)>/.exec(line)[1]); say('250 ok'); }
      else if (word === 'DATA') { data = []; say('354 go'); }
      else if (word === 'QUIT') { say('221 bye'); socket.end(); }
      else say('502 unknown');
    };
    const onData = chunk => { buffer += chunk.toString('utf8'); let end; while ((end = buffer.indexOf('\r\n')) >= 0) { const line = buffer.slice(0, end); buffer = buffer.slice(end + 2); handle(line); } };
    socket.on('data', onData); socket.on('error', () => {}); say('220 mail.example.test ESMTP');
  };
  const server = starttls ? createTcp(session) : createTls(certificate, session);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { port: server.address().port, mails, close: () => new Promise(resolve => server.close(resolve)) };
}
