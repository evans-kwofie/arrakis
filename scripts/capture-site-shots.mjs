// Captures the product screenshots used by the landing page (site/).
// Seeds a sample library of public-domain books, then records each screen in
// light and dark. Run: node scripts/capture-site-shots.mjs
import { mkdir, readdir, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
const require = createRequire(`${process.cwd()}/package.json`);
const { zipSync, strToU8 } = require('fflate');

const OUT = 'site/assets/screens';
const PORT = 1450;

// Opening of Pride and Prejudice (Jane Austen, 1813; public domain).
const CHAPTER_ONE = [
  'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.',
  'However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered the rightful property of some one or other of their daughters.',
  '“My dear Mr. Bennet,” said his lady to him one day, “have you heard that Netherfield Park is let at last?”',
  'Mr. Bennet replied that he had not.',
  '“But it is,” returned she; “for Mrs. Long has just been here, and she told me all about it.”',
  'Mr. Bennet made no answer.',
  '“Do you not want to know who has taken it?” cried his wife impatiently.',
  '“You want to tell me, and I have no objection to hearing it.”',
  'This was invitation enough.',
  '“Why, my dear, you must know, Mrs. Long says that Netherfield is taken by a young man of large fortune from the north of England; that he came down on Monday in a chaise and four to see the place, and was so much delighted with it, that he agreed with Mr. Morris immediately; that he is to take possession before Michaelmas, and some of his servants are to be in the house by the end of next week.”',
  '“What is his name?”',
  '“Bingley.”',
  '“Is he married or single?”',
  '“Oh! Single, my dear, to be sure! A single man of large fortune; four or five thousand a year. What a fine thing for our girls!”',
  '“How so? How can it affect them?”',
  '“My dear Mr. Bennet,” replied his wife, “how can you be so tiresome! You must know that I am thinking of his marrying one of them.”',
  '“Is that his design in settling here?”',
  '“Design! Nonsense, how can you talk so! But it is very likely that he may fall in love with one of them, and therefore you must visit him as soon as he comes.”',
];

function makeEpub() {
  const xhtml = `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en"><head><title>Chapter 1</title></head><body><h1>Chapter 1</h1>${CHAPTER_ONE.map(p => `<p>${p}</p>`).join('')}</body></html>`;
  const files = {
    mimetype: 'application/epub+zip',
    'META-INF/container.xml': '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    'book.opf': '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">pride-and-prejudice-sample</dc:identifier><dc:title>Pride and Prejudice</dc:title><dc:creator>Jane Austen</dc:creator><dc:language>en</dc:language><meta property="dcterms:modified">2026-01-01T00:00:00Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="c1" href="chapter1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/></spine></package>',
    'nav.xhtml': '<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><ol><li><a href="chapter1.xhtml">Chapter 1</a></li></ol></nav></body></html>',
    'chapter1.xhtml': xhtml,
  };
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)]))));
}

// title, author, cover background, cover ink, reading progress
const BOOKS = [
  ['Moby-Dick', 'Herman Melville', '#2f4a5c', '#e9e2d2', .46],
  ['Middlemarch', 'George Eliot', '#7d5a46', '#f1e7d6', .23],
  ['Walden', 'Henry David Thoreau', '#5d6b4f', '#eee8d8', 0],
  ['Frankenstein', 'Mary Shelley', '#2b2b2e', '#d9cfbd', 1],
  ['Jane Eyre', 'Charlotte Brontë', '#8a3f3a', '#f2e6dc', 0],
  ['The Odyssey', 'Homer', '#b5874d', '#2a2118', 0],
  ['Meditations', 'Marcus Aurelius', '#d9d2c3', '#3a352d', 0],
  ['Great Expectations', 'Charles Dickens', '#44506b', '#ece5d6', 0],
  ['Dracula', 'Bram Stoker', '#5a2630', '#efdfd6', 0],
  ['Little Women', 'Louisa May Alcott', '#c8a99a', '#3b2a24', 0],
  ['The Time Machine', 'H. G. Wells', '#3f6464', '#e6e2d4', 0],
];

const server = await createServer({ server: { host: '127.0.0.1', port: PORT, strictPort: true, open: false } });
let browser;
try {
  await mkdir(OUT, { recursive: true });
  await server.listen();
  browser = await chromium.launch({ channel: process.env.ARRAKIS_BROWSER_CHANNEL || 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' });
  const page = await context.newPage(); page.setDefaultTimeout(20000);
  await page.route('https://www.youtube.com/**', route => route.fulfill({ contentType: 'text/html', body: '<body style="margin:0;background:#111"></body>' }));
  page.on('pageerror', error => console.warn('page error:', error.message));
  const settle = async () => {
    await page.waitForTimeout(250);
    await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))));
    await page.waitForTimeout(150);
  };
  const shot = async name => { await settle(); await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 86 }); console.log('captured', name); };
  const theme = async scheme => { await page.emulateMedia({ colorScheme: scheme }); await page.waitForFunction(s => document.documentElement.dataset.theme === s, scheme); };

  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.evaluate(() => { localStorage.clear(); return new Promise(resolve => { const req = indexedDB.deleteDatabase('arrakis-library'); req.onsuccess = req.onerror = req.onblocked = resolve; }); });
  await page.reload(); await page.getByRole('heading', { name: 'Library', exact: true }).waitFor();

  // Import the readable sample, then seed covers, progress, collections, notes, words and plans.
  await page.locator('input[type=file]').setInputFiles({ name: 'Pride and Prejudice.epub', mimeType: 'application/epub+zip', buffer: makeEpub() });
  await page.locator('[data-shelf-id]').first().waitFor();
  await page.evaluate(async ({ books, prideColors }) => {
    const lib = await import('/src/data/library.ts');
    const pride = (await lib.listBooks()).find(book => book.title === 'Pride and Prejudice');
    const cover = async (title, author, background, ink) => {
      const canvas = document.createElement('canvas'); canvas.width = 480; canvas.height = 720;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = background; ctx.fillRect(0, 0, 480, 720);
      const glow = ctx.createLinearGradient(0, 0, 480, 720); glow.addColorStop(0, 'rgba(255,255,255,.10)'); glow.addColorStop(1, 'rgba(0,0,0,.14)');
      ctx.fillStyle = glow; ctx.fillRect(0, 0, 480, 720);
      ctx.strokeStyle = ink; ctx.globalAlpha = .55; ctx.lineWidth = 2; ctx.strokeRect(34, 34, 412, 652); ctx.globalAlpha = 1;
      ctx.fillStyle = ink; ctx.textAlign = 'center';
      ctx.font = '600 22px "Helvetica Neue", Arial, sans-serif'; ctx.letterSpacing = '6px';
      ctx.fillText(author.toUpperCase(), 240, 118);
      ctx.letterSpacing = '0px';
      const words = title.split(' '); const lines = [];
      for (const word of words) { const last = lines[lines.length - 1]; if (last && (last + ' ' + word).length <= 11) lines[lines.length - 1] = last + ' ' + word; else lines.push(word); }
      const size = lines.some(line => line.length > 9) ? 64 : 76;
      ctx.font = `400 ${size}px "Iowan Old Style", Georgia, serif`;
      const top = 360 - (lines.length - 1) * size * .58;
      lines.forEach((line, i) => ctx.fillText(line, 240, top + i * size * 1.16));
      ctx.globalAlpha = .6; ctx.fillRect(210, 600, 60, 2); ctx.globalAlpha = 1;
      return await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    };
    const db = await new Promise(resolve => { const req = indexedDB.open('arrakis-library'); req.onsuccess = () => resolve(req.result); });
    const records = [];
    for (const [i, [title, author, background, ink, progress]] of books.entries()) {
      records.push({ id: `sample-${i}`, title, author, accent: background, filename: `${title}.epub`, format: 'EPUB', file: new Uint8Array([i]).buffer, fileSize: 400000 + i * 90000, progress, importedAt: Date.now() - (i + 2) * 86400000, coverChecked: true, metadataChecked: true, cover: await cover(title, author, background, ink), coverType: 'image/png', finishedAt: progress === 1 ? Date.now() - 6 * 86400000 : undefined, rating: progress === 1 ? 5 : undefined });
    }
    const prideCover = await cover('Pride and Prejudice', 'Jane Austen', prideColors[0], prideColors[1]);
    await new Promise((resolve, reject) => {
      const tx = db.transaction(['books', 'progress', 'collections'], 'readwrite');
      const store = tx.objectStore('books');
      const get = store.get(pride.id);
      get.onsuccess = () => store.put({ ...get.result, cover: prideCover, coverType: 'image/png', accent: prideColors[0] });
      for (const record of records) store.put(record);
      const now = Date.now();
      tx.objectStore('progress').put({ id: pride.id, progress: .12, lastReadAt: now - 3600000 });
      tx.objectStore('progress').put({ id: 'sample-0', lastLocation: 'x', progress: .46, lastReadAt: now - 86400000 });
      tx.objectStore('progress').put({ id: 'sample-1', lastLocation: 'x', progress: .23, lastReadAt: now - 2 * 86400000 });
      const collections = tx.objectStore('collections');
      collections.put({ id: 'c-classics', name: 'Classics', description: 'The long nineteenth century.', color: '#a76f46', bookIds: [pride.id, 'sample-1', 'sample-4', 'sample-7', 'sample-9'], createdAt: 1 });
      collections.put({ id: 'c-sea', name: 'The sea', description: '', color: '#37565a', bookIds: ['sample-0', 'sample-5'], createdAt: 2 });
      collections.put({ id: 'c-quiet', name: 'Quiet hours', description: '', color: '#74836b', bookIds: ['sample-2', 'sample-6'], createdAt: 3 });
      tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error);
    });
    db.close();
    await lib.saveShelfOrder([pride.id, ...records.map(record => record.id)]);

    const day = 86400000, now = Date.now();
    const marks = (bookId, list) => localStorage.setItem(`arrakis-marks-${bookId}`, JSON.stringify(list.map((mark, i) => ({ id: `${bookId}-m${i}`, kind: mark.note ? 'note' : 'highlight', value: `epubcfi(/6/2!/4/${(i + 1) * 2}/1:0)`, chapter: 'Chapter 1', progress: .02 + i * .1, createdAt: now - (i + 1) * day, ...mark }))));
    marks(pride.id, [
      { excerpt: 'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.', color: '#d8ad61', note: 'Still the best opening line. The irony is all in “universally”.' },
      { excerpt: '“You want to tell me, and I have no objection to hearing it.”', color: '#92ad87' },
    ]);
    marks('sample-0', [{ excerpt: 'Call me Ishmael.', color: '#82a9bd', chapter: 'Loomings' }]);
    marks('sample-3', [{ excerpt: 'Beware; for I am fearless, and therefore powerful.', color: '#d79288', chapter: 'Chapter 20' }]);
    marks('sample-4', [{ excerpt: 'I am no bird; and no net ensnares me: I am a free human being with an independent will.', color: '#aa98bd', chapter: 'Chapter 23', note: 'Underline for book club.' }]);

    const words = await import('/src/data/savedWords.ts');
    words.saveWord({ word: 'chaise', phonetic: '/ʃeɪz/', partOfSpeech: 'noun', definition: 'A light, open carriage for one or two people, usually drawn by one horse.', bookId: pride.id, bookTitle: 'Pride and Prejudice', location: 'x1', chapter: 'Chapter 1', progress: .1 });
    words.saveWord({ word: 'Michaelmas', phonetic: '/ˈmɪkəlməs/', partOfSpeech: 'noun', definition: 'The feast of St Michael on 29 September, a traditional date for settling rents and leases.', bookId: pride.id, bookTitle: 'Pride and Prejudice', location: 'x2', chapter: 'Chapter 1', progress: .11 });
    words.saveWord({ word: 'leviathan', phonetic: '/lɪˈvaɪəθən/', partOfSpeech: 'noun', definition: 'A sea monster; anything of immense size and power.', bookId: 'sample-0', bookTitle: 'Moby-Dick', location: 'x3', chapter: 'Etymology', progress: .01 });
    words.saveWord({ word: 'quiescence', phonetic: '/kwiˈɛsəns/', partOfSpeech: 'noun', definition: 'A state of inactivity or dormancy; stillness.', bookId: 'sample-2', bookTitle: 'Walden', location: 'x4', chapter: 'Solitude', progress: .3 });

    (await import('/src/data/readingGoal.ts')).saveReadingGoal({ year: new Date().getFullYear(), target: 24 });
    const plans = await import('/src/data/readingPlans.ts');
    const iso = offset => new Date(now + offset * day).toISOString().slice(0, 10);
    plans.createReadingPlan({ bookId: pride.id, date: iso(1), time: '20:30', duration: 30, reminderMinutes: 10 });
    plans.createReadingPlan({ bookId: 'sample-0', date: iso(3), time: '07:15', duration: 25, reminderMinutes: 5 });
    plans.createReadingPlan({ bookId: 'sample-1', date: iso(5), time: '21:00', duration: 45, reminderMinutes: null });
    const activity = await import('/src/data/readingActivity.ts');
    for (const [offset, book, progress] of [[-1, pride.id, .12], [-2, 'sample-0', .46], [-3, 'sample-0', .40], [-5, 'sample-1', .23], [-6, 'sample-3', 1], [-8, 'sample-3', .8], [-9, 'sample-0', .3], [-11, 'sample-1', .15]]) activity.recordReadingActivity(book, progress, now + offset * day);

    const writing = await import('/src/data/writingProjects.ts');
    const project = await writing.createWritingProject({ title: 'The Lighthouse Keeper', author: 'A. Reader', template: 'fiction' });
    const { sections } = await writing.loadWritingProject(project.id);
    sections[0].wordCount = 96;
    sections[0].content = { type: 'doc', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'The lamp had been lit every night for forty years, and on the forty-first it would be lit again. Ada climbed the iron stairs with the same care her father had shown, counting the turns out of habit rather than need.' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Below, the sea worked patiently at the rocks. She had stopped hearing it years ago, the way one stops hearing a clock, and noticed it only now that she meant to leave.' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'At the top she set the matches down beside the logbook and opened it to a clean page. For a long moment she did not write anything at all.' }] },
    ] };
    await writing.saveWritingSection(sections[0]);
  }, { books: BOOKS, prideColors: ['#6f8a82', '#f3ede0'] });
  await page.reload(); await page.locator('[data-shelf-id]').first().waitFor();
  await page.evaluate(() => Promise.all([...document.images].map(img => img.decode().catch(() => {}))));

  const navigate = async name => {
    const toggle = page.getByRole('button', { name: 'Expand navigation', exact: true });
    if (await toggle.count()) await toggle.click();
    await page.locator('.library-nav').getByRole('button', { name, exact: true }).click();
    if (name === 'Writing Desk') return;
    await page.mouse.move(1400, 10); await page.keyboard.press('Escape');
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.library-nav')).opacity === '0');
  };

  // Library
  for (const scheme of ['light', 'dark']) { await theme(scheme); await page.mouse.move(1400, 880); await shot(`library-${scheme}`); }
  await theme('light');
  await page.getByRole('button', { name: 'Expand navigation', exact: true }).click(); await page.mouse.move(700, 880);
  await page.locator('.library-nav.open').waitFor(); await shot('library-collections-light');
  await page.getByRole('button', { name: 'Collapse navigation', exact: true }).click();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.library-nav')).opacity === '0');
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  for (const title of ['Moby-Dick', 'The Odyssey', 'Walden']) await page.getByRole('button', { name: `Select ${title}`, exact: true }).click();
  await page.getByRole('toolbar', { name: 'Selected books' }).getByRole('button', { name: 'Add to collection' }).click();
  await page.mouse.move(1400, 880); await shot('library-select-light');
  await theme('dark'); await shot('library-select-dark'); await theme('light');
  await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Done', exact: true }).click();

  for (const name of ['Highlights', 'Words', 'Calendar']) {
    await navigate(name);
    if (name === 'Calendar') await page.getByRole('button', { name: 'Month', exact: true }).click();
    for (const scheme of ['light', 'dark']) { await theme(scheme); await shot(`${name.toLowerCase()}-${scheme}`); }
    await theme('light');
  }

  // Writing Studio
  await navigate('Writing Desk'); await page.locator('.writing-project-row').waitFor();
  await page.locator('.writing-project-open').first().click(); await page.locator('.manuscript-prose').waitFor();
  for (const scheme of ['light', 'dark']) { await theme(scheme); await shot(`studio-${scheme}`); }
  await theme('light');
  await page.goto(`http://127.0.0.1:${PORT}/`); await page.locator('[data-shelf-id]').first().waitFor();

  // Reader
  await page.getByRole('button', { name: 'Open Pride and Prejudice', exact: true }).first().click();
  await page.waitForFunction(() => document.querySelector('foliate-view')?.renderer?.getContents?.().length > 0);
  await page.waitForTimeout(1200); await page.mouse.move(720, 450);
  const readerTheme = async name => {
    await page.getByRole('button', { name: 'Aa', exact: true }).click();
    await page.locator('.reading-settings').getByRole('button', { name: name[0].toUpperCase() + name.slice(1), exact: true }).click();
    await page.locator('.reading-settings').getByRole('button', { name: 'Done', exact: true }).click();
    await page.waitForTimeout(700); await page.mouse.move(720, 450);
  };
  await shot('reader-paper');
  await page.getByRole('button', { name: 'Aa', exact: true }).click(); await shot('reader-settings');
  await page.locator('.reading-settings').getByRole('button', { name: 'Done', exact: true }).click();
  await readerTheme('sepia'); await shot('reader-sepia');
  await readerTheme('night'); await shot('reader-night');
  await page.getByRole('button', { name: 'Search book', exact: true }).click();
  await page.getByRole('textbox', { name: 'Find in book' }).fill('fortune');
  await page.locator('.book-search-results>button').first().waitFor(); await shot('reader-search-night');
  await page.getByRole('button', { name: 'Close search', exact: true }).click();
  await page.getByRole('button', { name: 'Radio', exact: true }).click(); await page.getByRole('button', { name: 'YouTube', exact: true }).click();
  await shot('reader-radio-night');
  await readerTheme('paper');
  // Publish as WebP (needs cwebp, e.g. `brew install webp`) and drop the JPEG originals.
  for (const file of (await readdir(OUT)).filter(name => name.endsWith('.jpg'))) {
    execFileSync('cwebp', ['-quiet', '-q', '80', '-resize', '2400', '0', `${OUT}/${file}`, '-o', `${OUT}/${file.replace(/\.jpg$/, '.webp')}`]);
    await rm(`${OUT}/${file}`);
  }
} finally { await browser?.close(); await server.close(); }
