// Fetch at build time only. Both desktop packages carry the same offline CPU model.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const file = new URL('../runtime/speakers/wespeaker.onnx', import.meta.url);
const url = 'https://huggingface.co/Wespeaker/wespeaker-voxceleb-resnet34/resolve/ff1ac5bca8ef11e90662b879aa923979e0bd277b/voxceleb_resnet34.onnx';
const valid = bytes => createHash('sha256').update(bytes).digest('hex') === '9fea6516d7ad6bf0a76c7689f5a49b65d330fad6dde96c91bb4435ffbfe056a1';
if (!existsSync(file) || !valid(readFileSync(file))) {
  mkdirSync(new URL('.', file), { recursive: true });
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
      if (!response.ok) throw Error('WeSpeaker download failed (' + response.status + ')');
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!valid(bytes)) throw Error('WeSpeaker checksum mismatch');
      const temp = new URL(process.pid + '.tmp', file);
      writeFileSync(temp, bytes);
      renameSync(temp, file);
      break;
    } catch (error) {
      if (attempt === 2) throw error;
      await delay(2000);
    }
  }
}
console.log('WeSpeaker model verified');
