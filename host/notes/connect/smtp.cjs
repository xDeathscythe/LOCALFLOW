// A small mail sender (SMTP, RFC 5321) for the user's own mail server or app password. Always encrypted: port 465 with
// TLS from the start, any other port only after STARTTLS. Sign-in with AUTH PLAIN or LOGIN. The password goes only to
// the server after the encryption is up and never into a log.
const net = require('node:net');
const tls = require('node:tls');
const { randomBytes } = require('node:crypto');

const WAIT = 30_000;
const ADDRESS = /^[^\s@<>"(),;:\\[\]]+@[^\s@<>"(),;:\\[\]]+\.[^\s@<>"(),;:\\[\]]+$|^[^\s@<>"(),;:\\[\]]+@localhost$/i;
const oneLine = value => String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
const encodeWord = text => /^[\x20-\x7e]*$/.test(text) ? text : `=?UTF-8?B?${Buffer.from(text, 'utf8').toString('base64')}?=`;
const named = (name, address) => name ? `${/^[\w .-]*$/.test(name) ? `"${name}"` : encodeWord(name)} <${address}>` : address;

/** Addresses of a list written with commas, semicolons or spaces. */
function addresses(text) {
  const list = String(text || '').split(/[,;\s]+/).map(item => item.replace(/^<|>$/g, '').trim()).filter(Boolean);
  for (const item of list) if (!ADDRESS.test(item)) throw new Error(`“${item.slice(0, 80)}” is not a mail address.`);
  return list;
}

/** The message as the server receives it, lines ending in CRLF. */
function message({ from, senderName, to, cc, replyTo, subject, text, date = new Date() }) {
  const domain = from.split('@')[1] || 'localhost', body = Buffer.from(String(text || '').replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n');
  const headers = [`Date: ${date.toUTCString().replace('GMT', '+0000')}`, `From: ${named(oneLine(senderName), from)}`, `To: ${to.join(', ')}`, ...(cc.length ? [`Cc: ${cc.join(', ')}`] : []), ...(replyTo.length ? [`Reply-To: ${replyTo.join(', ')}`] : []),
    `Subject: ${encodeWord(oneLine(subject))}`, `Message-ID: <${randomBytes(12).toString('hex')}@${domain}>`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', 'X-Mailer: LocalFlow'];
  return `${headers.join('\r\n')}\r\n\r\n${body}`;
}

/** Talks to the server line by line. */
function conversation(socket) {
  let buffer = '', waiting = null, failure = null; const replies = [];
  const deliver = () => { if (!waiting) return; if (failure) { const { reject } = waiting; waiting = null; reject(failure); return; } if (replies.length) { const { resolve } = waiting; waiting = null; resolve(replies.shift()); } };
  const onData = chunk => {
    buffer += chunk.toString('utf8'); if (buffer.length > 1_000_000) { failure = new Error('The mail server sent too much.'); deliver(); return; }
    let lines = []; for (;;) { const end = buffer.indexOf('\n'); if (end < 0) break; lines.push(buffer.slice(0, end).replace(/\r$/, '')); buffer = buffer.slice(end + 1); }
    for (const line of lines) { (onData.current ||= []).push(line); if (/^\d{3}( |$)/.test(line)) { const all = onData.current; onData.current = null; replies.push({ code: Number(line.slice(0, 3)), lines: all.map(item => item.slice(4)) }); } }
    deliver();
  };
  const onError = error => { failure = error; deliver(); }, onClose = () => { failure ||= new Error('The mail server closed the connection.'); deliver(); };
  const attach = target => { target.on('data', onData); target.on('error', onError); target.on('close', onClose); };
  const detach = target => { target.off('data', onData); target.off('error', onError); target.off('close', onClose); };
  attach(socket);
  return {
    read: () => new Promise((resolve, reject) => { waiting = { resolve, reject }; deliver(); }),
    async send(line, expect, hide) {
      socket.write(`${line}\r\n`); const reply = await this.read();
      if (!expect.includes(reply.code)) { const said = reply.lines.join(' ').slice(0, 200); throw Object.assign(new Error(reply.code === 535 || reply.code === 534 ? `The mail server did not accept the sign-in. Check the user name and the app password. (${said})` : `The mail server refused ${hide || line.split(' ')[0]}: ${reply.code} ${said}`), { code: reply.code }); }
      return reply;
    },
    swap(next) { detach(socket); socket = next; attach(next); },
    get socket() { return socket; },
  };
}

const trust = (host, error) => new Error(/certificate|self.signed|altnames/i.test(error.message) ? `The certificate of ${host} cannot be trusted.` : error.code === 'ENOTFOUND' ? `${host} was not found.` : error.code === 'ECONNREFUSED' ? `${host} does not take mail on this port.` : `The mail server cannot be reached: ${error.message}`);
/** Connects, encrypts and signs in. Returns the conversation and the last EHLO answer. */
async function open(settings) {
  const host = oneLine(settings.host), port = Number(settings.port) || 465, implicit = settings.security ? /^tls$/i.test(settings.security) : port === 465; if (!host) throw new Error('Mail is not set up: enter the mail server in Settings.');
  const secure = { servername: net.isIP(host) ? undefined : host, ...(settings.ca ? { ca: settings.ca } : {}), minVersion: 'TLSv1.2' };
  const raw = await new Promise((resolve, reject) => {
    const socket = implicit ? tls.connect({ host, port, ...secure }) : net.connect({ host, port });
    const fail = error => { socket.destroy(); reject(trust(host, error)); };
    socket.once('error', fail); socket.once(implicit ? 'secureConnect' : 'connect', () => { socket.off('error', fail); resolve(socket); });
    socket.setTimeout(WAIT, () => socket.destroy(new Error('The mail server did not answer in time.')));
  });
  const talk = conversation(raw);
  try {
    const hello = await talk.read(); if (hello.code !== 220) throw new Error(`The mail server is not ready: ${hello.lines.join(' ').slice(0, 200)}`);
    let ehlo = await talk.send('EHLO [127.0.0.1]', [250]);
    if (!implicit) {
      if (!ehlo.lines.some(line => /^STARTTLS\b/i.test(line))) throw new Error('This mail server offers no encryption on this port. Use port 465 or 587.');
      await talk.send('STARTTLS', [220]);
      const upgraded = await new Promise((resolve, reject) => { const secured = tls.connect({ socket: talk.socket, ...secure }); secured.once('secureConnect', () => resolve(secured)); secured.once('error', error => reject(trust(host, error))); });
      talk.swap(upgraded); ehlo = await talk.send('EHLO [127.0.0.1]', [250]);
    }
    const auth = ehlo.lines.find(line => /^AUTH\b/i.test(line)) || '';
    if (settings.user && settings.password) {
      if (/\bPLAIN\b/i.test(auth)) await talk.send(`AUTH PLAIN ${Buffer.from(`\0${settings.user}\0${settings.password}`, 'utf8').toString('base64')}`, [235], 'the sign-in');
      else if (/\bLOGIN\b/i.test(auth)) { await talk.send('AUTH LOGIN', [334]); await talk.send(Buffer.from(settings.user, 'utf8').toString('base64'), [334], 'the sign-in'); await talk.send(Buffer.from(settings.password, 'utf8').toString('base64'), [235], 'the sign-in'); }
      else throw new Error('This mail server offers no sign-in that LocalFlow knows (PLAIN or LOGIN).');
    }
    return { talk, ehlo, host };
  } catch (error) { talk.socket.destroy(); throw error; }
}

/** Sends one mail. settings: { host, port, user, password, from, senderName?, ca? (tests) }; mail: { to, cc, bcc, replyTo, subject, message, senderName } */
async function sendMail(settings, mail) {
  const from = addresses(settings.from || settings.user)[0]; if (!from) throw new Error('Mail is not set up: enter the sender address in Settings.');
  const to = addresses(mail.to), cc = addresses(mail.cc), bcc = addresses(mail.bcc), replyTo = addresses(mail.replyTo);
  if (!to.length && !cc.length && !bcc.length) throw new Error('Enter at least one mail address.');
  if (to.length + cc.length + bcc.length > 100) throw new Error('One mail goes to at most 100 addresses.');
  const { talk } = await open(settings);
  try {
    await talk.send(`MAIL FROM:<${from}>`, [250]);
    for (const address of [...to, ...cc, ...bcc]) await talk.send(`RCPT TO:<${address}>`, [250, 251]);
    await talk.send('DATA', [354]);
    const data = message({ from, senderName: mail.senderName || settings.senderName, to, cc, replyTo, subject: mail.subject, text: mail.message }).replace(/(^|\r\n)\./g, '$1..');
    await talk.send(`${data}\r\n.`, [250], 'the mail');
    await talk.send('QUIT', [221]).catch(() => {});
    return { sent: true, recipients: to.length + cc.length + bcc.length };
  } finally { talk.socket.destroy(); }
}

/** Connects and signs in, for the Test button. */
async function testMail(settings) { const { talk, host } = await open(settings); try { await talk.send('QUIT', [221]).catch(() => {}); return { ok: true, detail: `Signed in at ${host}` }; } finally { talk.socket.destroy(); } }

module.exports = { sendMail, testMail, addresses, message };
