// Zoom links are recognised without a key and without any request: meeting, webinar, personal room, recording.
// Zoom itself is never asked; the card shows what the address says.
const KINDS = { j: 'Meeting', w: 'Webinar', s: 'Meeting', wc: 'Meeting', my: 'Personal room' };
const spaced = id => id.length === 11 ? `${id.slice(0, 3)} ${id.slice(3, 7)} ${id.slice(7)}` : id.length === 10 ? `${id.slice(0, 3)} ${id.slice(3, 6)} ${id.slice(6)}` : id.length === 9 ? `${id.slice(0, 3)} ${id.slice(3, 6)} ${id.slice(6)}` : id;

const zoom = {
  name: 'Zoom',
  match(url) {
    if (!/(^|\.)(zoom\.us|zoom\.com|zoomgov\.com)$/i.test(url.hostname)) return null;
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'rec' && ['share', 'play'].includes(parts[1])) return { type: 'Recording' };
    if (parts[0] === 'wc' && /^\d{9,11}$/.test(parts[1] || '')) return { type: 'Meeting', id: parts[1] };
    if (KINDS[parts[0]] && parts[1]) return parts[0] === 'my' ? { type: 'Personal room', room: parts[1].slice(0, 60) } : /^\d{9,11}$/.test(parts[1]) ? { type: KINDS[parts[0]], id: parts[1] } : null;
    return null;
  },
  preview(url, ref) {
    const company = url.hostname.toLowerCase().replace(/\.(zoom\.us|zoom\.com|zoomgov\.com)$/, '');
    return { service: 'zoom', kind: 'meeting', title: ref.type === 'Recording' ? 'Zoom recording' : `Zoom ${ref.type.toLowerCase()}`, number: ref.id ? spaced(ref.id) : ref.room, state: ref.type, tone: ref.type === 'Recording' ? 'gray' : 'blue', url: url.href,
      details: [url.searchParams.get('pwd') && 'passcode in the link', company && !/^(www|us\d+web|app)$/.test(company) && company, url.hostname.endsWith('zoomgov.com') && 'ZoomGov'].filter(Boolean) };
  },
};

module.exports = { zoom };
