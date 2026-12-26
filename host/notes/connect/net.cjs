// One careful way for the connections to reach a service: checked addresses (network-address.cjs), a size limit,
// a timeout, few redirects, the key only for the address it belongs to, and plain errors.
// A public address needs https. An address inside the own network (a GitLab or Jira server in the office, a stand-in in
// the tests) is reached only when the user typed it as the address of the service, like a webhook address.
const dns = require('node:dns');
const http = require('node:http');
const https = require('node:https');
const { isIP } = require('node:net');
const { isPrivateAddress } = require('../network-address.cjs');

const LIMIT = 8_000_000, WAIT = 20_000;

class ServiceError extends Error {
  constructor(message, status, retryAfter) { super(message); this.status = status; if (retryAfter) this.retryAfter = retryAfter; }
}

/** The address as a URL, or a plain error. `privateOk`: the user typed this host as the address of a service. */
function checkUrl(value, { privateOk = false } = {}) {
  let url; try { url = new URL(String(value || '').trim()); } catch { throw new ServiceError('Enter the full address, starting with https://.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new ServiceError('Enter the full address, starting with https://.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && isPrivateAddress(host) && !privateOk) throw new ServiceError('This address leads into the own network. Enter it as the address of the service to allow it.');
  if (url.protocol === 'http:' && !(isIP(host) ? isPrivateAddress(host) : /(^|\.)localhost$/i.test(host)) && !privateOk) throw new ServiceError('Use an address that starts with https://.');
  return url;
}

function lookupFor(privateOk, httpOnlyPrivate) {
  return (host, options, callback) => dns.lookup(host, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(new ServiceError(`${host} was not found. Check the address and the connection to the internet.`));
    const inside = addresses.some(({ address }) => isPrivateAddress(address));
    const outside = addresses.some(({ address }) => !isPrivateAddress(address));
    if (!addresses.length || (inside && !privateOk) || (httpOnlyPrivate && outside)) return callback(new ServiceError(inside ? `${host} leads into the own network. Enter it as the address of the service to allow it.` : 'Use an address that starts with https://.'));
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
}

function once(url, { method = 'GET', headers = {}, body, privateOk, timeout = WAIT, limit = LIMIT, ca }) {
  const data = body === undefined ? null : Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http, all = { 'User-Agent': 'LocalFlow', Accept: 'application/json', 'Accept-Encoding': 'identity', ...headers };
    if (data) { all['Content-Length'] = data.length; if (!Object.keys(all).some(name => name.toLowerCase() === 'content-type')) all['Content-Type'] = 'application/json'; }
    const call = client.request(url, { method, headers: all, agent: false, lookup: lookupFor(privateOk, url.protocol === 'http:'), signal: AbortSignal.timeout(timeout), ...(ca ? { ca } : {}) }, async response => {
      const chunks = []; let size = 0;
      try { for await (const chunk of response) { size += chunk.length; if (size > limit) { response.destroy(); return reject(new ServiceError('The answer is larger than LocalFlow reads.')); } chunks.push(chunk); } }
      catch (error) { return reject(error); }
      resolve({ status: response.statusCode, headers: response.headers, data: Buffer.concat(chunks) });
    });
    call.on('error', error => reject(error instanceof ServiceError ? error : error.name === 'TimeoutError' || error.name === 'AbortError' ? new ServiceError('The service did not answer in time.') : new ServiceError(`The service cannot be reached: ${error.code || error.message}.`)));
    call.end(data || undefined);
  });
}

const retryOf = headers => {
  const after = Number(headers['retry-after']); if (Number.isFinite(after) && after > 0) return Date.now() + after * 1000;
  const date = headers['retry-after'] && !Number.isFinite(after) && Date.parse(headers['retry-after']);
  if (date > Date.now()) return date;
  const reset = Number(headers['x-ratelimit-reset']); if (reset > 1e9 && headers['x-ratelimit-remaining'] === '0') return reset * 1000;
  return undefined;
};

/** Sends one request. Returns { status, headers, text, json? }. Throws ServiceError with status for answers outside 2xx. */
async function request(address, options = {}) {
  let url = checkUrl(address, options), headers = { ...(options.headers || {}) };
  const origin = url.origin;
  for (let hop = 0; hop < 4; hop++) {
    if (options.allow && !options.allow(url)) throw new ServiceError('The file address is outside the service.');
    const answer = await once(url, { ...options, headers, privateOk: options.privateOk && url.origin === origin });
    const next = answer.status >= 300 && answer.status < 400 && answer.headers.location;
    if (next && (options.method || 'GET') === 'GET') {
      const target = new URL(next, url);
      // The key belongs to the address it was given for; another host never sees it.
      if (target.origin !== url.origin) headers = Object.fromEntries(Object.entries(headers).filter(([name]) => !/^(authorization|private-token|cookie|x-figma-token|boxapi)$/i.test(name)));
      url = checkUrl(target.href, { privateOk: options.privateOk && target.origin === origin }); continue;
    }
    if (options.binary && answer.status >= 200 && answer.status < 300) return answer;
    const text = answer.data.toString('utf8'); let json;
    if (/json/i.test(String(answer.headers['content-type'] || '')) || options.json) try { json = JSON.parse(text); } catch { if (options.json && answer.status >= 200 && answer.status < 300) throw new ServiceError('The service answered with something that is not JSON.'); }
    if (answer.status < 200 || answer.status >= 300) {
      const said = json && (json.message || json.error_description || json.error || json.errorMessages?.[0] || json.errors?.[0]?.message);
      const words = answer.status === 401 ? 'The key was not accepted. Check it or make a new one.' : answer.status === 403 ? (retryOf(answer.headers) ? 'The service asks to wait before the next request.' : 'The key has no access to this. Check its permissions.') : answer.status === 404 ? 'Not found, or the key cannot see it.' : answer.status === 429 ? 'The service asks to wait before the next request.' : `The service answered with status ${answer.status}.`;
      throw new ServiceError(said && typeof said === 'string' && answer.status !== 401 ? `${words} (${said.slice(0, 200)})` : words, answer.status, retryOf(answer.headers));
    }
    return { status: answer.status, headers: answer.headers, url: url.href, text, json, data: answer.data };
  }
  throw new ServiceError('This address redirects too often.');
}

module.exports = { request, checkUrl, ServiceError };
