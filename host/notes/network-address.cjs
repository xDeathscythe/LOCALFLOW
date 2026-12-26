// Whether an IP address belongs to this computer, its network or no public host. Used before LocalFlow fetches an
// address for a link preview, a clipped picture or a webhook, so that a link cannot reach a router or another program.
// IPv4 written inside IPv6 (::ffff:7f00:1, 64:ff9b::a00:1, 2002:7f00:1::) is checked as the IPv4 address it carries.
const { isIP } = require('node:net');

const V4 = [[0, 8], [10 << 24, 8], [100 << 24 | 64 << 16, 10], [127 << 24, 8], [169 << 24 | 254 << 16, 16], [172 << 24 | 16 << 16, 12], [192 << 24, 24], [192 << 24 | 168 << 16, 16], [198 << 24 | 18 << 16, 15], [224 << 24, 4], [240 << 24, 4]];
const v4Number = text => text.split('.').reduce((sum, part) => sum * 256 + Number(part), 0);
const privateV4 = value => V4.some(([base, bits]) => (value >>> (32 - bits)) === ((base >>> 0) >>> (32 - bits)));

/** Eight 16-bit numbers of an IPv6 address, or null. */
function hextets(text) {
  let value = text.replace(/%.*$/, '').toLowerCase();
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(value);
  if (dotted) { const number = v4Number(dotted[1]); value = `${value.slice(0, dotted.index)}${(number >>> 16).toString(16)}:${(number & 0xffff).toString(16)}`; }
  const [head, tail] = value.includes('::') ? value.split('::') : [value, null], left = head ? head.split(':') : [], right = tail ? tail.split(':') : [];
  const parts = tail === null ? left : [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
  return parts.length === 8 && parts.every(part => /^[0-9a-f]{1,4}$/.test(part)) ? parts.map(part => parseInt(part, 16)) : null;
}

function isPrivateAddress(address) {
  const text = String(address || '').replace(/^\[|\]$/g, ''), kind = isIP(text.replace(/%.*$/, ''));
  if (kind === 4) return privateV4(v4Number(text));
  if (kind !== 6) return true; // Not an address: never treated as public.
  const h = hextets(text); if (!h) return true;
  const embedded = (high, low) => privateV4(((high << 16) | low) >>> 0);
  if (h.slice(0, 7).every(part => part === 0)) return h[7] <= 1; // :: and ::1
  if (h.slice(0, 5).every(part => part === 0) && h[5] === 0xffff) return embedded(h[6], h[7]); // IPv4-mapped
  if (h.slice(0, 6).every(part => part === 0)) return embedded(h[6], h[7]); // IPv4-compatible (old)
  if (h[0] === 0x64 && h[1] === 0xff9b && h.slice(2, 6).every(part => part === 0)) return embedded(h[6], h[7]); // NAT64
  if (h[0] === 0x2002) return embedded(h[1], h[2]); // 6to4
  return (h[0] & 0xfe00) === 0xfc00 || (h[0] & 0xffc0) === 0xfe80 || (h[0] & 0xffc0) === 0xfec0 || (h[0] & 0xff00) === 0xff00 || (h[0] === 0x2001 && h[1] === 0xdb8) || (h[0] === 0x2001 && h[1] === 0);
}

module.exports = { isPrivateAddress };
