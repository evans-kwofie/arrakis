import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
const server = await createServer({ server: { host: '127.0.0.1', port: 1446, strictPort: true, open: false } });
const output = process.env.ARRAKIS_SCREENSHOTS;
let browser;
try {
  if (output) await mkdir(output, { recursive: true });
  await server.listen();
  browser = await chromium.launch({ channel: process.env.ARRAKIS_BROWSER_CHANNEL || 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });
  page.setDefaultTimeout(12000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const shot = async name => {
    await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))));
    if (output) await page.screenshot({ path: `${output}/${name}.png` });
  };
  await page.goto('http://127.0.0.1:1446');
  await page.getByRole('heading', { name: 'Library', exact: true }).waitFor();
  await page.evaluate(async () => {
    const api = await import('/src/data/writingProjects.ts');
    const project = await api.createWritingProject({ title: 'Under the oak', author: 'H. G. Wells', template: 'fiction' });
    const { sections } = await api.loadWritingProject(project.id);
    sections[0].content = { type: 'doc', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'The house stood a little way back from the road. In the afternoon, the branches of the old oak laid their shadows across its windows.' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'She had come here to write. A notebook waited on the table, open to a page that was still, for the moment, entirely her own.' }] },
    ] };
    await api.saveWritingSection(sections[0]);
    await (await import('/src/data/library.ts')).listBooks();
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('arrakis-library', 5);
      req.onsuccess = () => {
        const db = req.result, tx = db.transaction('books', 'readwrite');
        const books = [['The Waves','Virginia Woolf','#728d91'],['A Room of One\u2019s Own','Virginia Woolf','#b99b70'],['Walden','Henry David Thoreau','#74836b'],['The Garden','Andrew Marvell','#a5867e'],['A Passage to India','E. M. Forster','#9d8b62'],['The Sea, the Sea','Iris Murdoch','#6d818e']];
        books.forEach(([title,author,accent],i) => {
          const canvas = document.createElement('canvas'); canvas.width=240;canvas.height=340;
          const ctx = canvas.getContext('2d');ctx.fillStyle=accent;ctx.fillRect(0,0,240,340);ctx.fillStyle='#f3efe4';ctx.font='20px Georgia';ctx.fillText(title.substring(0,20),20,100);ctx.font='12px sans-serif';ctx.fillText(author,20,280);
          const bytes=Uint8Array.from(atob(canvas.toDataURL().split(',')[1]),c=>c.charCodeAt(0));
          tx.objectStore('books').put({ id:`visual-${i}`,title,author,accent,filename:`book-${i}.epub`,format:'EPUB',file:new Uint8Array([i]).buffer,fileSize:1,progress:i<3?.15*(i+1):0,importedAt:6-i,coverChecked:true,metadataChecked:true,cover:bytes,coverType:'image/png' });
        });
        tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);
      };
    });
  });
  await page.reload(); await page.locator('[data-shelf-id]').first().waitFor();
  await shot('library-light');
  async function navigate(name) {
    const toggle = page.getByRole('button', { name: 'Expand navigation', exact: true });
    if (await toggle.count()) await toggle.click();
    await page.locator('.library-nav').getByRole('button', { name, exact: true }).click();
    if (name === 'Writing Desk') return;
    await page.mouse.move(1400, 10); await page.keyboard.press('Escape');
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.library-nav')).opacity === '0');
  }
  for (const name of ['Highlights', 'Words', 'Calendar']) { await navigate(name); await shot(name.toLowerCase() + '-light'); }
  await navigate('Settings');
  await page.getByRole('heading', { name: 'Appearance', exact: true }).waitFor();
  await shot('settings-light');
  const themes = page.getByRole('group', { name: 'Application theme' });
  await themes.getByRole('button', { name: 'Dark', exact: true }).click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await shot('settings-dark');
  await themes.getByRole('button', { name: 'System', exact: true }).click();
  await page.emulateMedia({colorScheme:'dark'});
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
  await page.emulateMedia({colorScheme:'light'});
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='light');
  await page.setViewportSize({width:700,height:900});await shot('settings-compact');
  assert(await page.locator('.settings-page').evaluate(e=>e.getBoundingClientRect().right<=innerWidth));
  await page.setViewportSize({width:1440,height:1000});
  await navigate('Writing Desk'); await page.locator('.writing-project-row').waitFor();await shot('writing-desk-light');
  await page.locator('.writing-project-open').click();await page.locator('.manuscript-prose').waitFor();await shot('studio-light');
  await page.getByRole('button',{name:'Studio settings',exact:true}).click();
  const quotes=page.getByRole('switch',{name:'Smart quotes',exact:true});await quotes.check();assert(await quotes.isChecked());
  await shot('studio-settings-light');
  await page.locator('.inspector-panel').evaluate(e=>e.scrollTo(0,e.scrollHeight));
  assert(await page.getByText('Keyboard shortcuts',{exact:true}).isVisible());
  await page.getByRole('button',{name:'Projects',exact:true}).click();
  await page.getByRole('button',{name:'Library',exact:true}).click();
  await navigate('Settings');await themes.getByRole('button',{name:'Dark',exact:true}).click();
  await navigate('Writing Desk');await page.locator('.writing-project-open').click();await page.locator('.manuscript-prose').waitFor();
  await shot('studio-dark');await page.getByRole('button',{name:'Studio settings',exact:true}).click();assert(await quotes.isChecked());await shot('studio-settings-dark');
  await page.setViewportSize({width:960,height:640});
  await page.mouse.move(940,10);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.locator('.studio-titlebar:visible').count(),1);
  assert.equal(await page.locator('.studio-layout').evaluate(e=>Math.round(e.getBoundingClientRect().bottom)),640);
  await page.getByRole('button',{name:'Redo',exact:true}).scrollIntoViewIfNeeded();
  assert(await page.getByRole('button',{name:'Redo',exact:true}).evaluate(e=>e.getBoundingClientRect().right<=e.closest('.manuscript-toolbar').getBoundingClientRect().right));
  await shot('studio-minimum');
  assert(await page.locator('.studio-inspector').evaluate(e=>e.getBoundingClientRect().right<=innerWidth));
  assert.deepEqual(errors,[]);
  console.log('PASS: light/dark/system theme changes, compact settings layout, writing navigation, persisted studio switches, and scrollable inspector.');
} finally { await browser?.close(); await server.close(); }
