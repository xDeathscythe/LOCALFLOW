// Text of PDF files for the search, outside the threads of the app.
import { readFileSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
const { extractText, getDocumentProxy } = await import('unpdf');
for (const { url, path } of workerData.files) {
  let text = ''; try { const document = await getDocumentProxy(new Uint8Array(readFileSync(path))); try { text = (await extractText(document, { mergePages: true })).text; } finally { await document.destroy?.(); } } catch { /* A protected or damaged PDF has no text; it is not tried again. */ }
  parentPort.postMessage({ url, text });
}
