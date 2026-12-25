import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
const server = await createServer({ server: { host: '127.0.0.1', port: 1444, strictPort: true, open: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: process.env.ARRAKIS_BROWSER_CHANNEL || 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }); page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:1444/'); await page.getByRole('heading', { name: 'Library', exact: true }).waitFor();
  await page.evaluate(async () => {
    const lib = await import('/src/data/library.ts'); await lib.listBooks();
    await new Promise((resolve, reject) => { const req = indexedDB.open('arrakis-library', 5); req.onsuccess = () => { const db = req.result, tx = db.transaction(['books', 'collections'], 'readwrite'); for (let i = 1; i <= 6; i++) { const id = `book-${i}`; tx.objectStore('books').put({ id, title: `Book ${String(i).padStart(2, '0')}`, author: 'Author', filename: id + '.epub', format: 'EPUB', file: new Uint8Array([i]).buffer, fileSize: 1, progress: 0, importedAt: 10 - i, coverChecked: true, metadataChecked: true, accent: '#456' }); } tx.objectStore('collections').put({ id: 'coll-a', name: 'Alpha', description: '', color: '#a76f46', bookIds: ['book-1'], createdAt: 1 }); tx.objectStore('collections').put({ id: 'coll-b', name: 'Beta', description: '', color: '#37565a', bookIds: [], createdAt: 2 }); tx.oncomplete = () => { db.close(); resolve(); }; tx.onabort = () => reject(tx.error); }; });
  });
  await page.reload(); await page.locator('[data-shelf-id="book-6"]').waitFor();
  const members = () => page.evaluate(async () => Object.fromEntries((await (await import('/src/data/library.ts')).listCollections()).map(c => [c.id, [...c.bookIds].sort()])));
  const shelf = () => page.locator('[data-shelf-id]').evaluateAll(nodes => nodes.map(node => node.dataset.shelfId));
  const idle = () => page.locator('.bookcase[aria-busy=false]').waitFor();
  const navClosed = () => page.locator('.library-nav[aria-hidden=true]').waitFor();

  // 1. Per-book menu toggles collection membership and stays open.
  await page.locator('[data-shelf-id="book-3"] .book-object').hover();
  await page.getByRole('button', { name: 'Actions for Book 03', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Add to collection…' }).click();
  const beta = page.getByRole('menuitemcheckbox', { name: 'Beta' });
  await beta.click(); await page.locator('[role=menuitemcheckbox][aria-checked=true]', { hasText: 'Beta' }).waitFor();
  assert.deepEqual((await members())['coll-b'], ['book-3']);
  await beta.click(); await page.locator('[role=menuitemcheckbox][aria-checked=false]', { hasText: 'Beta' }).waitFor();
  assert.deepEqual((await members())['coll-b'], []);
  await page.keyboard.press('Escape'); await page.getByRole('menu').waitFor({ state: 'detached' });
  console.log('PASS: book menu adds to and removes from a collection, staying open between toggles.');

  // 2. Handle drag to the left edge opens the sidebar; dropping on a collection adds the book.
  const dragTo = async (from, collectionId) => {
    const start = await from.boundingBox();
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2); await page.mouse.down();
    await page.mouse.move(start.x + 40, start.y + 20, { steps: 4 });
    await page.mouse.move(12, 500, { steps: 12 });
    await page.locator('.library-nav.open').waitFor(); await page.waitForTimeout(350); // let the sidebar finish sliding in
    const target = await page.locator(`[data-collection-drop="${collectionId}"]`).boundingBox();
    await page.mouse.move(target.x + 30, target.y + target.height / 2, { steps: 10 });
    await page.locator(`[data-collection-drop="${collectionId}"].is-drop-target`).waitFor();
    await page.mouse.up();
  };
  await page.locator('[data-shelf-id="book-4"] .book-object').hover();
  await dragTo(page.getByRole('button', { name: 'Move Book 04', exact: true }), 'coll-b');
  await idle(); await page.getByRole('status').filter({ hasText: 'Added “Book 04” to Beta.' }).waitFor();
  assert.deepEqual((await members())['coll-b'], ['book-4']); await navClosed();
  console.log('PASS: handle drag to the edge opens the sidebar and files the book in a collection.');

  // 3. Native drag from a cover does the same.
  await dragTo(page.locator('[data-shelf-id="book-5"] .book-object'), 'coll-b');
  await idle(); await page.waitForFunction(async () => (await (await import('/src/data/library.ts')).listCollections()).find(c => c.id === 'coll-b').bookIds.includes('book-5'));
  await navClosed(); assert.equal(await page.locator('.reader-app,.pdf-reader').count(), 0);
  console.log('PASS: cover drag files the book without opening it.');

  // 4. Selection with click and shift-click; bulk add shows a mixed state first.
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Select Book 01', exact: true }).click();
  await page.getByRole('button', { name: 'Select Book 03', exact: true }).click({ modifiers: ['Shift'] });
  await page.getByText('3 selected', { exact: true }).waitFor();
  await page.getByRole('toolbar', { name: 'Selected books' }).getByRole('button', { name: 'Add to collection' }).click();
  const alpha = page.locator('[role=menuitemcheckbox]', { hasText: 'Alpha' });
  assert.equal(await alpha.getAttribute('aria-checked'), 'mixed');
  await alpha.click(); await page.locator('[role=menuitemcheckbox][aria-checked=true]', { hasText: 'Alpha' }).waitFor();
  assert.deepEqual((await members())['coll-a'], ['book-1', 'book-2', 'book-3']);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.getByRole('toolbar', { name: 'Selected books' }).waitFor({ state: 'detached' });
  assert.equal(await page.getByRole('button', { name: 'Open Book 01', exact: true }).count(), 1);
  console.log('PASS: shift-click range selection and bulk add (mixed → all); Escape leaves selection mode.');

  // 5. Multi-drag: a selected group is filed together.
  await page.getByRole('button', { name: 'Open Book 02', exact: true }).click({ modifiers: ['ControlOrMeta'] });
  await page.getByRole('button', { name: 'Select Book 06', exact: true }).click();
  await page.getByText('2 selected', { exact: true }).waitFor();
  await page.locator('[data-shelf-id="book-6"] .book-object').hover();
  await dragTo(page.getByRole('button', { name: 'Move Book 06', exact: true }), 'coll-b');
  await idle(); await page.getByRole('status').filter({ hasText: 'Added 2 books to Beta.' }).waitFor();
  assert.deepEqual((await members())['coll-b'], ['book-2', 'book-4', 'book-5', 'book-6']);
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  console.log('PASS: dragging a selected book files the whole selection.');

  // 6. In a collection, bulk Move to… moves books between collections.
  await page.getByRole('button', { name: 'Expand navigation' }).click();
  await page.locator('[data-collection-drop="coll-a"]').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-shelf-id]').length === 3);
  await page.mouse.move(1200, 120); await page.keyboard.press('Escape'); await navClosed();
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Select Book 01', exact: true }).click();
  await page.getByRole('button', { name: 'Select Book 02', exact: true }).click();
  await page.getByRole('toolbar', { name: 'Selected books' }).getByRole('button', { name: 'Move to…' }).click();
  await page.getByRole('menuitem', { name: 'Beta' }).click();
  await page.getByRole('status').filter({ hasText: 'Moved 2 books to Beta.' }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll('[data-shelf-id]').length === 1);
  const moved = await members();
  assert.deepEqual(moved['coll-a'], ['book-3']); assert(moved['coll-b'].includes('book-1') && moved['coll-b'].includes('book-2'));
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  console.log('PASS: Move to… in a collection removes books from it and adds them to the target in one step.');

  // 7. Remove from collection via the book menu.
  await page.locator('[data-shelf-id="book-3"] .book-object').hover();
  await page.getByRole('button', { name: 'Actions for Book 03', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Remove from Alpha' }).click();
  await page.waitForFunction(() => document.querySelectorAll('[data-shelf-id]').length === 0);
  assert.deepEqual((await members())['coll-a'], []);
  assert.equal((await page.evaluate(async () => (await (await import('/src/data/library.ts')).listBooks()).length)), 6);
  console.log('PASS: Remove from collection keeps the book in the library.');

  // 8. Bulk delete with confirmation.
  await page.getByRole('button', { name: 'Expand navigation' }).click();
  await page.getByRole('button', { name: /^Library/ }).first().click();
  await page.mouse.move(1200, 120); await page.keyboard.press('Escape'); await navClosed();
  await page.locator('[data-shelf-id="book-6"]').waitFor();
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Select Book 05', exact: true }).click();
  await page.getByRole('button', { name: 'Select Book 06', exact: true }).click();
  await page.getByRole('toolbar', { name: 'Selected books' }).getByRole('button', { name: 'Delete…' }).click();
  const dialog = page.getByRole('dialog'); await dialog.getByRole('heading', { name: 'Delete 2 books?' }).waitFor();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click(); assert.equal((await shelf()).length, 6);
  await page.getByRole('toolbar', { name: 'Selected books' }).getByRole('button', { name: 'Delete…' }).click();
  await dialog.getByRole('button', { name: 'Delete 2 books', exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll('[data-shelf-id]').length === 4);
  await page.getByRole('toolbar', { name: 'Selected books' }).waitFor({ state: 'detached' });
  await page.reload(); await page.locator('[data-shelf-id]').first().waitFor();
  assert.deepEqual((await shelf()).sort(), ['book-1', 'book-2', 'book-3', 'book-4']);
  const after = await members(); assert(!after['coll-b'].includes('book-5') && !after['coll-b'].includes('book-6'));
  assert.deepEqual(errors, []);
  console.log('PASS: bulk delete confirms, removes books and their collection membership, and ends selection.');
} finally { await browser?.close(); await server.close(); }
