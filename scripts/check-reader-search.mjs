import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(`${process.cwd()}/package.json`);
const { preview } = await import(require.resolve('vite'));
const { chromium } = require('playwright-core');
const { zipSync, strToU8 } = require('fflate');
const texts = [
  'The chef stirred onions and garlic in a heavy pan. She added tomatoes, fresh basil and salt. The soup simmered while guests gathered around the kitchen table. Supper would be served with warm bread.',
  'At dawn, Daniel packed a small suitcase and embraced his mother at the garden gate. He looked back at the cottage where he had spent his childhood, then boarded the train for a distant city. His parents waved until the carriage disappeared. Nothing familiar would surround him tomorrow.',
  'The astronomer pointed the telescope toward Jupiter. Several moons were visible beside the giant planet. Calculations of their orbits required careful observations on clear nights. The observatory published measurements of distant stars.'
];
function makePdf() {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R 5 0 R 7 0 R] /Count 3 >>'];
  texts.forEach((text,i) => {
    const stream = `BT /F1 12 Tf 40 700 Td (${text}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 9 0 R >> >> /Contents ${4+i*2} 0 R >>`,`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let pdf='%PDF-1.4\n';const offsets=[0];objects.forEach((object,i)=>{offsets.push(pdf.length);pdf+=`${i+1} 0 obj\n${object}\nendobj\n`;});const xref=pdf.length;
  return Buffer.from(pdf+`xref\n0 ${offsets.length}\n0000000000 65535 f \n`+offsets.slice(1).map(n=>`${String(n).padStart(10,'0')} 00000 n \n`).join('')+`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
}
function makeEpub() {
 const files={mimetype:'application/epub+zip','META-INF/container.xml':'<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
 'book.opf':`<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">semantic-test</dc:identifier><dc:title>Semantic EPUB</dc:title><dc:language>en</dc:language></metadata><manifest>${texts.map((_,i)=>`<item id="c${i}" href="chapter${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${texts.map((_,i)=>`<itemref idref="c${i}"/>`).join('')}</spine></package>`};
 texts.forEach((text,i)=>files[`chapter${i}.xhtml`]=`<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter ${i+1}</title></head><body><h1>Chapter ${i+1}</h1><p>${text.replace('small suitcase','small <em>suitcase</em>')}</p></body></html>`);
 return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([name,text])=>[name,strToU8(text)]))));
}
const server=await preview({preview:{host:'127.0.0.1',port:1438,strictPort:true,open:false}});
const persistent = process.env.ARRAKIS_SEARCH_TEST_PROFILE ? await chromium.launchPersistentContext(process.env.ARRAKIS_SEARCH_TEST_PROFILE,{channel:process.env.ARRAKIS_BROWSER_CHANNEL || 'chrome',headless:true,viewport:{width:1280,height:820}}) : undefined;
const browser = persistent?.browser() ?? await chromium.launch({channel:process.env.ARRAKIS_BROWSER_CHANNEL || 'chrome',headless:true});
try {
 const context=persistent ?? await browser.newContext({viewport:{width:1280,height:820}});
 for(const existing of context.pages()) await existing.close();
 const requests=[];context.on('request',r=>requests.push({url:r.url(),method:r.method()}));
 const page=await context.newPage();page.setDefaultTimeout(20000);
 page.on('console',m=>{if(m.type()==='error')console.log('BROWSER',m.text());});
 page.on('pageerror',e=>console.log('PAGE ERROR',e.message));
 await page.goto(server.resolvedUrls.local[0]);
 await page.evaluate(()=>new Promise(resolve=>{const req=indexedDB.deleteDatabase('arrakis-library');req.onsuccess=resolve;}));
 await page.reload();
 await page.locator('input[type=file]').setInputFiles({name:'Semantic PDF.pdf',mimeType:'application/pdf',buffer:makePdf()});
 await page.getByRole('button',{name:'Open Semantic PDF',exact:true}).click();
 await page.locator('.pdf-reader-stage canvas:not(.loading)').waitFor();
 await page.getByRole('button',{name:'Search book',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'Search book',exact:true}).innerText(), '');
 const input=page.getByRole('textbox',{name:'Find in book'});
 await page.waitForFunction(()=>document.activeElement===document.querySelector('.book-search-panel input'));
 assert.equal(await input.evaluate(el=>getComputedStyle(el).outlineStyle),'none');
 await input.fill('suitcase');
 await page.waitForFunction(()=>document.querySelector('.book-search-results')?.getAttribute('aria-busy')==='false'&&document.querySelector('.book-search-results>button'));
 assert.match(await page.locator('.book-search-results>button').first().innerText(),/Page 2/i);
 await page.locator('.book-search-results>button').first().click();
 await page.waitForFunction(()=>/^Pages? 2(–3)? of 3$/.test(document.querySelector('.pdf-reader-location strong')?.textContent??''));
 await input.press('Escape');assert.equal(await page.locator('#book-search-panel').getAttribute('aria-hidden'),'true');
 assert(await page.locator('.pdf-reader').isVisible());
 await page.keyboard.press('Control+f');await input.waitFor({state:'visible'});
 await input.fill('the part where he leaves home');
 await page.getByRole('button',{name:'Deep search',exact:true}).click();
 let last='';const interval=setInterval(async()=>{try{const status=await page.locator('.book-search-panel>footer').innerText();if(status!==last){console.log('STATUS',status);last=status;}}catch{}},3000);
 try {await page.waitForFunction(()=>document.querySelector('.book-search-results')?.getAttribute('aria-busy')==='false'&&(document.querySelector('.book-search-results>button')||document.querySelector('[role=alert]')),null,{timeout:180000});}finally{clearInterval(interval);}
 assert.equal(await page.locator('[role=alert]').count(),0,await page.locator('.book-search-results').innerText());
 const first=await page.locator('.book-search-results>button').first().innerText();console.log('TOP SEMANTIC PDF',first);assert.match(first,/Page 2/i);assert.match(first,/Daniel/);
 assert(!texts[1].includes('leaves home'));
 await page.locator('.book-search-results>button').first().click();
 assert.match(await page.locator('.pdf-reader-location strong').innerText(),/^Pages? 2(–3)? of 3$/);
 const cacheInfo=await page.evaluate(async()=>{const cache=await caches.open('arrakis-search-model-v1');const keys=await cache.keys();let bytes=0;for(const key of keys){bytes+=(await (await cache.match(key)).arrayBuffer()).byteLength;}return{files:keys.length,bytes};});console.log('MODEL CACHE',cacheInfo);assert(cacheInfo.bytes>20000000&&cacheInfo.bytes<30000000);
 await context.route(/^https:\/\//,route=>route.abort('internetdisconnected'));
 await input.fill('cooking dinner with vegetables');
 await page.waitForFunction(()=>document.querySelector('.book-search-results')?.getAttribute('aria-busy')==='false'&&document.querySelector('.book-search-results>button'));
 assert.match(await page.locator('.book-search-results>button').first().innerText(),/Page 1/i);
 await page.getByRole('button',{name:'Close search',exact:true}).click();
 await page.getByRole('button',{name:'Library',exact:false}).click();
 await page.locator('input[type=file]').setInputFiles({name:'Semantic EPUB.epub',mimeType:'application/epub+zip',buffer:makeEpub()});
 await page.getByRole('button',{name:'Open Semantic EPUB',exact:true}).click();
 await page.getByRole('button',{name:'Search book',exact:true}).click();
 await input.fill('small suitcase');
 await page.waitForFunction(()=>document.querySelector('.book-search-results')?.getAttribute('aria-busy')==='false'&&document.querySelector('.book-search-results>button'));
 assert.match(await page.locator('.book-search-results>button').first().innerText(),/Chapter 2/i);
 await page.locator('.book-search-results>button').first().click();
 await page.waitForFunction(()=>document.querySelector('foliate-view')?.renderer?.getContents?.().some(({doc})=>doc.getSelection()?.toString()==='small suitcase'));
 await input.fill('the part where he leaves home');
 await page.getByRole('button',{name:'Deep search',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.book-search-results')?.getAttribute('aria-busy')==='false'&&(document.querySelector('.book-search-results>button')||document.querySelector('[role=alert]')),null,{timeout:60000});
 assert.equal(await page.locator('[role=alert]').count(),0,await page.locator('.book-search-results').innerText());
 assert.match(await page.locator('.book-search-results>button').first().innerText(),/Chapter 2/i);
 await page.locator('.book-search-results>button').first().click();
 await page.waitForFunction(()=>document.querySelector('foliate-view')?.renderer?.getContents?.().some(({doc})=>doc.getSelection()?.toString().includes('Daniel')));
 await input.fill('cooking');await input.fill('the stars and planets in the night sky');
 await page.waitForFunction(()=>document.querySelector('.book-search-results')?.getAttribute('aria-busy')==='false'&&document.querySelector('.book-search-results>button')?.textContent?.includes('Chapter 3'));
 assert(requests.filter(r=>r.url.startsWith('https://')).every(r=>r.method==='GET'), 'Book text must not be uploaded');
 const fresh=await browser.newContext({viewport:{width:1280,height:820}});
 await fresh.route(/^https:\/\//,route=>route.abort('internetdisconnected'));
 const retryPage=await fresh.newPage();retryPage.setDefaultTimeout(20000);
 await retryPage.goto(server.resolvedUrls.local[0]);
 await retryPage.locator('input[type=file]').setInputFiles({name:'Retry PDF.pdf',mimeType:'application/pdf',buffer:makePdf()});
 await retryPage.getByRole('button',{name:'Open Retry PDF',exact:true}).click();
 await retryPage.getByRole('button',{name:'Search book',exact:true}).click();
 await retryPage.getByRole('textbox',{name:'Find in book'}).fill('leaving family to move away');
 await retryPage.getByRole('button',{name:'Deep search',exact:true}).click();
 await retryPage.getByRole('alert').waitFor();
 assert.match(await retryPage.getByRole('alert').innerText(),/internet connection/);
 await retryPage.getByRole('button',{name:'Exact phrase',exact:true}).click();
 await retryPage.getByRole('textbox',{name:'Find in book'}).fill('suitcase');
 await retryPage.locator('.book-search-results>button').first().waitFor();
 assert.match(await retryPage.locator('.book-search-results>button').first().innerText(),/Page 2/i);
 await fresh.close();
 console.log('PASS: icon-only controls and subtle input focus; exact search across inline EPUB markup; semantic description without exact words; PDF/EPUB navigation; cancellation; cached model reused with external network blocked; cold-download error with working exact-search fallback; local inference');
}finally{await browser.close();await new Promise(resolve=>server.httpServer.close(resolve));}
