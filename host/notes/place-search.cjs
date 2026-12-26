// Address search for place properties through OpenStreetMap's Nominatim, only when "Look up addresses" is on in the
// settings (off at first). Nominatim's usage policy is kept: the app names itself as LocalFlow and sends nothing about
// the user, at most one request a second, answers are kept for the session, and a search runs only when the user asks
// for it (no search while typing). The map view stays without tiles: only the typed text and chosen points leave.
const { fetchPublic } = require('./link-preview.cjs');

const SERVICE = 'https://nominatim.openstreetmap.org', GAP = 1100, LIMIT = 400_000;
const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
exports.createPlaceSearch = ({ getNotes }) => {
  let next = 0; const cache = new Map();
  const base = () => (process.env.LOCALFLOW_LINK_PREVIEW_TEST === '1' && process.env.LOCALFLOW_NOMINATIM) || SERVICE;
  const allowed = async () => { const { settings } = await (await getNotes()).call('workspaceRead', {}); if (settings.placeSearch !== true) throw Object.assign(new Error('Address search is off. Turn on “Look up addresses” in Settings → Places and maps.'), { code: 'OFF' }); };
  /** One request a second for the whole app, also when several editors ask at once. */
  async function ask(path) {
    if (cache.has(path)) return cache.get(path);
    const wait = Math.max(0, next - Date.now()); next = Math.max(next, Date.now()) + GAP; if (wait) await new Promise(resolve => setTimeout(resolve, wait));
    const answer = await fetchPublic(`${base()}${path}`, 'application/json', LIMIT, { 'User-Agent': 'LocalFlow' });
    if (!answer.complete) throw new Error('The answer of the address search was too large.');
    const value = JSON.parse(answer.data.toString('utf8')); cache.set(path, value); if (cache.size > 200) cache.delete(cache.keys().next().value); return value;
  }
  const place = item => ({ name: clean(item.name) || clean(item.display_name).split(',')[0], address: clean(item.display_name), lat: Number(Number(item.lat).toFixed(6)), lon: Number(Number(item.lon).toFixed(6)) });
  return {
    async placeSearch({ query }) {
      const text = clean(query); if (text.length < 3 || text.length > 200) throw new Error('Type at least three letters of the address.');
      await allowed(); const found = await ask(`/search?format=jsonv2&limit=5&q=${encodeURIComponent(text)}`);
      return { places: (Array.isArray(found) ? found : []).filter(item => Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lon))).map(place), attribution: 'Data © OpenStreetMap contributors, ODbL' };
    },
    async placeReverse({ lat, lon }) {
      const latitude = Number(lat), longitude = Number(lon); if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) throw new Error('Invalid position.');
      await allowed(); const found = await ask(`/reverse?format=jsonv2&zoom=18&lat=${latitude.toFixed(5)}&lon=${longitude.toFixed(5)}`);
      return { place: found && found.display_name ? { ...place(found), lat: latitude, lon: longitude } : null, attribution: 'Data © OpenStreetMap contributors, ODbL' };
    },
  };
};
