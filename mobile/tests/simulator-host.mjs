// Issue a one-use URL to the local simulator. Keep it out of logs and artifacts.
import { writeFileSync } from 'node:fs';
import { createHost } from './host.mjs';

const host = await createHost();
try {
  await host.notes.create({ label: 'Field notes', content: 'The first snow' });
  const code = await host.code();
  writeFileSync(process.argv[2], code, { mode: 0o600 });
  await new Promise(resolve => {
    process.once('SIGTERM', resolve);
    process.once('SIGINT', resolve);
  });
} finally { await host.close(); }
