// macOS prints notes with Playwright's headless Chromium (bundled under runtime/browsers);
// Windows prints through WebView2 in the native shell. The HTML is self-contained (pdf.cjs).
async function printPdf({ html, path, landscape, scale = 1 }) {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load', timeout: 120_000 });
    await page.pdf({ path, landscape: landscape === true, printBackground: true, scale: Math.max(.1, Math.min(2, scale)), preferCSSPageSize: true });
    return path;
  } finally {
    await browser.close();
  }
}
module.exports = { printPdf };
