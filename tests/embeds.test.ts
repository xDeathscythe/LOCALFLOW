import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ load: (url, context, next) => url.endsWith('.json') ? { format: 'module', shortCircuit: true, source: `export default ${readFileSync(new URL(url), 'utf8')}` } : next(url, context) });
const { embedFor } = await import('../src/components/notes/blocks/embeds.ts');
const hosts: string[] = JSON.parse(readFileSync(new URL('../src/lib/embed-hosts.json', import.meta.url), 'utf8')), policy: string = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8')).app.security.csp;
// Any https page may be framed once the host found that it allows it (embed-check.cjs); macOS asks the shell for every frame (embeds.rs).
assert.deepEqual(/frame-src ([^;]+)/.exec(policy)![1].split(' ').sort(), ['localflow-asset:', 'http://localflow-asset.localhost', 'https:'].sort(), 'The policy allows https frames and the own files.');
assert(hosts.every(host => /^[a-z0-9.-]+$/.test(host)), 'The always allowed sites are plain host names.');
for (const [url, src] of Object.entries({
  'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m5s': 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=65', 'https://youtu.be/dQw4w9WgXcQ': 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
  'https://vimeo.com/76979871': 'https://player.vimeo.com/video/76979871', 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=x': 'https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC',
  'https://www.figma.com/design/abc/Name': 'https://www.figma.com/embed?embed_host=localflow&url=https%3A%2F%2Fwww.figma.com%2Fdesign%2Fabc%2FName', 'https://docs.google.com/document/d/1AbC/edit': 'https://docs.google.com/document/d/1AbC/preview',
  'https://www.google.com/maps/place/Alexanderplatz/@52.52,13.41,15z': 'https://www.google.com/maps?q=Alexanderplatz&output=embed', 'https://x.com/user/status/1234567890': 'https://platform.twitter.com/embed/Tweet.html?id=1234567890',
  '<iframe width="1" src="https://www.youtube.com/embed/dQw4w9WgXcQ?a=1&amp;b=2"></iframe>': 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', 'https://codepen.io/ana/pen/aBcD': 'https://codepen.io/ana/embed/aBcD?default-tab=result',
})) assert.equal(embedFor(url)?.src, src, url);
for (const url of ['https://example.com', 'javascript:alert(1)', 'https://www.youtube.com/watch', 'https://evil.test/youtube.com/watch?v=dQw4w9WgXcQ', 'text', 'https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ']) assert.equal(embedFor(url), null, url);
console.log('EMBEDS_OK: addresses, embed code, refused sites and one list for the policy of both systems');
