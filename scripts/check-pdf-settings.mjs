import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

// A five-page PDF whose pages say which page they are.
function makePdf(count = 5) {
  const kids = Array.from({ length: count }, (_, i) => `${3 + i * 2} 0 R`).join(' ');
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${kids}] /Count ${count} >>`];
  for (let i = 0; i < count; i++) {
    const stream = `BT /F1 28 Tf 60 700 Td (Page ${i + 1}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 ${3 + count * 2} 0 R >> >> /Contents ${4 + i * 2} 0 R >>`, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let pdf = '%PDF-1.4\n'; const offsets = [0];
  objects.forEach((object, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = pdf.length;
  return Buffer.from(pdf + `xref\n0 ${offsets.length}\n0000000000 65535 f \n` + offsets.slice(1).map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
}

const server = await createServer({ server: { host: '127.0.0.1', port: 1447, strictPort: true, open: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: process.env.ARRAKIS_BROWSER_CHANNEL || 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.setDefaultTimeout(15000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:1447/');
  await page.evaluate(() => { localStorage.clear(); return new Promise(resolve => { const req = indexedDB.deleteDatabase('arrakis-library'); req.onsuccess = resolve; req.onerror = resolve; }); });
  await page.reload(); await page.getByRole('heading', { name: 'Library', exact: true }).waitFor();
  await page.locator('input[type=file]').setInputFiles({ name: 'Five Pages.pdf', mimeType: 'application/pdf', buffer: makePdf() });
  await page.getByRole('button', { name: 'Open Five Pages', exact: true }).click();
  const location = page.locator('.pdf-reader-location strong');
  const canvases = page.locator('.pdf-reader-stage canvas');
  const rendered = () => page.locator('.pdf-reader-stage canvas.loading').waitFor({ state: 'detached' });
  await page.locator('.pdf-reader-stage canvas:not(.loading)').first().waitFor(); await rendered();

  // 1. The default layout is Spread: the cover sits alone, then pages pair 2–3, 4–5.
  assert.equal(await location.innerText(), 'Page 1 of 5'); assert.equal(await canvases.count(), 1);
  await page.getByRole('button', { name: 'Next page' }).click(); await page.waitForFunction(() => document.querySelector('.pdf-reader-location strong')?.textContent === 'Pages 2–3 of 5');
  // Facing pages sit side by side at one scale once both have rendered.
  await page.waitForFunction(() => { const nodes = [...document.querySelectorAll('.pdf-reader-stage canvas')]; if (nodes.length !== 2 || nodes.some(node => node.classList.contains('loading'))) return false; const [left, right] = nodes.map(node => node.getBoundingClientRect()); return left.height > 100 && Math.abs(left.right - right.left) < 6 && Math.abs(left.height - right.height) < 2; });
  await page.keyboard.press('ArrowRight'); await page.waitForFunction(() => document.querySelector('.pdf-reader-location strong')?.textContent === 'Pages 4–5 of 5');
  assert(await page.getByRole('button', { name: 'Next page' }).isDisabled());
  await page.keyboard.press('ArrowLeft'); await page.waitForFunction(() => document.querySelector('.pdf-reader-location strong')?.textContent === 'Pages 2–3 of 5');
  console.log('PASS: spread shows the cover alone, then facing pages, and turns two pages at a time.');

  // 2. The settings panel offers only what applies to a PDF.
  await page.getByRole('button', { name: 'Aa', exact: true }).click();
  const panel = page.getByRole('complementary', { name: 'Reading settings' });
  await panel.getByText('PAGE TONE', { exact: true }).waitFor();
  for (const absent of ['TYPEFACE', 'TEXT SIZE', 'LINE HEIGHT']) assert.equal(await panel.getByText(absent, { exact: true }).count(), 0, `${absent} is hidden for PDFs`);
  await panel.getByText('LIBRARY', { exact: true }).waitFor(); await panel.getByText('DEFAULT LOOK', { exact: true }).waitFor();
  await panel.getByRole('button', { name: 'Add to collection' }).waitFor();
  console.log('PASS: PDF settings show page tone, layout, sound, library and default look, without type controls.');

  // 3. Page tone tints the rendered page.
  const filter = () => canvases.first().evaluate(node => getComputedStyle(node).filter);
  assert.equal(await filter(), 'none');
  await panel.getByRole('button', { name: 'Night', exact: true }).click(); await page.waitForTimeout(300);
  assert.match(await filter(), /invert/);
  await panel.getByRole('button', { name: 'Sepia', exact: true }).click(); await page.waitForTimeout(300);
  assert.match(await filter(), /sepia/);
  console.log('PASS: page tone applies Sepia and Night to the page.');

  // 4. Single layout shows one page and turns one at a time; sound is configurable.
  await panel.getByRole('button', { name: 'Single', exact: true }).click(); await rendered();
  assert.equal(await canvases.count(), 1); assert.equal(await location.innerText(), 'Page 2 of 5');
  await panel.getByRole('button', { name: 'Off', exact: true }).click();
  assert.equal(await panel.getByRole('button', { name: 'Off', exact: true }).getAttribute('aria-pressed'), 'true');
  await panel.getByRole('button', { name: 'Done', exact: true }).click();
  await page.keyboard.press('ArrowRight'); await page.waitForFunction(() => document.querySelector('.pdf-reader-location strong')?.textContent === 'Page 3 of 5');
  console.log('PASS: single layout turns one page at a time; page sound can be turned off.');

  // 5. Save as my default, then reset after changing; the look is shared with EPUBs.
  await page.getByRole('button', { name: 'Aa', exact: true }).click();
  await panel.getByRole('button', { name: 'Save as my default' }).click();
  await panel.getByText('Your saved look · in use').waitFor();
  await panel.getByRole('button', { name: 'Original', exact: true }).click();
  await panel.getByText('Your saved look', { exact: true }).waitFor();
  await panel.getByRole('button', { name: 'Reset to default' }).click();
  assert.equal(await panel.getByRole('button', { name: 'Sepia', exact: true }).getAttribute('aria-pressed'), 'true');
  const stored = await page.evaluate(() => ({ settings: JSON.parse(localStorage.getItem('arrakis-reader-settings')), defaults: JSON.parse(localStorage.getItem('arrakis-reader-defaults')) }));
  assert.deepEqual([stored.settings.theme, stored.settings.layout, stored.settings.pageTurnSound], ['sepia', 'single', 'off']);
  assert.deepEqual([stored.defaults.theme, stored.defaults.layout, stored.defaults.pageTurnSound, stored.defaults.font, stored.defaults.fontSize], ['sepia', 'single', 'off', 'literary', 18]);
  await panel.getByRole('button', { name: 'Go back to Arrakis original' }).click();
  assert.equal(await panel.getByRole('button', { name: 'Original', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => localStorage.getItem('arrakis-reader-defaults')), null);
  console.log('PASS: saving, resetting and restoring the default look work in the PDF reader and use the shared reader settings.');

  // 6. Narrow windows fall back to one page even in Spread.
  await panel.getByRole('button', { name: 'Done', exact: true }).click();
  await page.setViewportSize({ width: 820, height: 900 }); await page.waitForTimeout(300); await rendered();
  assert.equal(await canvases.count(), 1);
  assert.deepEqual(errors, []);
  console.log('PASS: narrow windows show a single page in Spread layout.');
} finally { await browser?.close(); await server.close(); }
