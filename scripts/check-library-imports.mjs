import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { zipSync, strToU8 } from 'fflate';
function epub(text='A quiet morning in the library.') {
 const files={mimetype:'application/epub+zip','META-INF/container.xml':'<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
 'book.opf':'<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">dedup-test</dc:identifier><dc:title>Import test</dc:title><dc:creator>Test Author</dc:creator><dc:language>en</dc:language></metadata><manifest><item id="c" href="chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c"/></spine></package>',
 'chapter.xhtml':`<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter</title></head><body><p>${text}</p></body></html>`};
 return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([key,value])=>[key,strToU8(value)])),{mtime:new Date('2020-01-01')}));
}
function pdf(text='A quiet morning.') {
 const stream=`BT /F1 12 Tf 40 700 Td (${text}) Tj ET`;
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 let content='%PDF-1.4\n';const offsets=[0];objects.forEach((object,i)=>{offsets.push(content.length);content+=`${i+1} 0 obj\n${object}\nendobj\n`;});const xref=content.length;
 return Buffer.from(content+`xref\n0 ${offsets.length}\n0000000000 65535 f \n`+offsets.slice(1).map(n=>`${String(n).padStart(10,'0')} 00000 n \n`).join('')+`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
}
const server=await createServer({server:{host:'127.0.0.1',port:1442,strictPort:true,open:false}});
let browser;
try{
 await server.listen();browser=await chromium.launch({channel:process.env.ARRAKIS_BROWSER_CHANNEL||'chrome',headless:true});
 const context=await browser.newContext();const page=await context.newPage();
 await page.route('**/import-test.html',route=>route.fulfill({contentType:'text/html',body:'<html><body>Library import test</body></html>'}));
 await page.goto('http://127.0.0.1:1442/import-test.html');
 const bytes=[...epub()];
 const result=await page.evaluate(async bytes=>{
  const lib=await import('/src/data/library.ts');
  const first=await lib.importBook(new File([new Uint8Array(bytes)],'original.epub'));
  await lib.updateBookProgress(first.id,'saved-location',.45,1000);
  await lib.updateBookReview(first.id,5,'Keep this review');
  await lib.updateBookFinishedAt(first.id,2000);
  localStorage.setItem(`arrakis-marks-${first.id}`,JSON.stringify([{id:'note',note:'Keep this note'}]));
  const collection=await lib.createCollection({name:'Reading',description:'',color:'#fff'});
  await lib.saveCollection({...collection,bookIds:[first.id]});
  const repeated=await lib.importBook(new File([new Uint8Array(bytes)],'renamed.epub',{lastModified:1}));
  return {first:first.id,repeated,count:(await lib.listBooks()).length,collections:await lib.listCollections(),notes:JSON.parse(localStorage.getItem(`arrakis-marks-${repeated.id}`))};
 },bytes);
 assert.equal(result.first,result.repeated.id);assert.equal(result.count,1);assert.equal(result.repeated.progress,.45);assert.equal(result.repeated.lastLocation,'saved-location');assert.equal(result.repeated.rating,5);assert.equal(result.repeated.review,'Keep this review');assert.equal(result.repeated.finishedAt,2000);assert.equal(result.notes[0].note,'Keep this note');assert.deepEqual(result.collections[0].bookIds,[result.first]);
 console.log('PASS: unchanged/renamed EPUB retains ID, progress, notes, review, completion and collection membership.');
 const other=await context.newPage();await other.route('**/import-test.html',route=>route.fulfill({contentType:'text/html',body:'<html></html>'}));await other.goto('http://127.0.0.1:1442/import-test.html');
 const pdfBytes=[...pdf()];
 const concurrent=await Promise.all([page,other].map(p=>p.evaluate(async bytes=>{const lib=await import('/src/data/library.ts');return Promise.all([lib.importBookWithStatus(new File([new Uint8Array(bytes)],'paper.pdf')),lib.importBookWithStatus(new File([new Uint8Array(bytes)],'copy.pdf'))]);},pdfBytes)));
 assert.equal(new Set(concurrent.flat().map(result=>result.book.id)).size,1);assert.equal(concurrent.flat().filter(result=>!result.alreadyExists).length,1);
 const changed=pdf('A noisy morning.');assert.equal(changed.length,pdfBytes.length);
 const changedId=await page.evaluate(async bytes=>{const lib=await import('/src/data/library.ts');return (await lib.importBook(new File([new Uint8Array(bytes)],'paper.pdf'))).id;},[...changed]);
 assert.notEqual(changedId,concurrent[0][0].book.id);assert.equal(await page.evaluate(async()=>(await (await import('/src/data/library.ts')).listBooks()).length),3);
 console.log('PASS: concurrent PDF imports across two windows store one record; same-name/same-size changed bytes stay distinct.');
 await other.close();await context.close();
 const legacyContext=await browser.newContext();const legacy=await legacyContext.newPage();await legacy.route('**/import-test.html',route=>route.fulfill({contentType:'text/html',body:'<html></html>'}));await legacy.goto('http://127.0.0.1:1442/import-test.html');
 const migration=await legacy.evaluate(async bytes=>{
  await new Promise((resolve,reject)=>{const req=indexedDB.open('arrakis-library',3);req.onupgradeneeded=()=>{const db=req.result;const books=db.createObjectStore('books',{keyPath:'id'});books.createIndex('importedAt','importedAt');db.createObjectStore('progress',{keyPath:'id'});db.createObjectStore('collections',{keyPath:'id'});};req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction(['books','progress'],'readwrite');for(const [id,progress,lastReadAt] of [['legacy-a',.8,100],['legacy-b',.4,200]]){tx.objectStore('books').put({id,title:'Legacy',author:'Reader',filename:'old.epub',format:'EPUB',file:new Blob([new Uint8Array(bytes)]),fileSize:bytes.length,progress:0,importedAt:1,coverChecked:false,metadataChecked:false,accent:'#123'});tx.objectStore('progress').put({id,progress,lastReadAt,lastLocation:id+'-location'});}tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);};});
  const lib=await import('/src/data/library.ts');const [,imported]=await Promise.all([lib.listBooks(),lib.importBook(new File([new Uint8Array(bytes)],'again.epub'))]);return {imported,books:await lib.listBooks()};
 },bytes);
 assert.equal(migration.imported.id,'legacy-b');assert.equal(migration.imported.progress,.4);assert.equal(migration.imported.lastLocation,'legacy-b-location');assert.equal(migration.books.length,2);assert(migration.books.every(b=>b.contentHash?.length===64));
 console.log('PASS: v3 library/Blob migration and concurrent metadata repairs preserve fingerprints and the most recently read legacy copy.');
 await legacyContext.close();
 const ui=await browser.newPage();await ui.goto('http://127.0.0.1:1442/');
 const input=ui.locator('input[type=file]');
 await input.setInputFiles({name:'original.epub',mimeType:'application/epub+zip',buffer:Buffer.from(bytes)});
 await ui.getByRole('button',{name:'Import book',exact:true}).waitFor();
 await ui.getByRole('button',{name:'Open Import test',exact:true}).waitFor();
 assert.equal(await ui.locator('.import-notice').count(),0);
 await input.setInputFiles([{name:'copy.epub',mimeType:'application/epub+zip',buffer:Buffer.from(bytes)},{name:'again.epub',mimeType:'application/epub+zip',buffer:Buffer.from(bytes)}]);
 await ui.getByRole('button',{name:'Import book',exact:true}).waitFor();
 assert.equal(await ui.getByRole('button',{name:'Open Import test',exact:true}).count(),1);
 await ui.getByRole('status').filter({hasText:'“Import test” is already in your library. Your reading progress has been kept.'}).waitFor();
 await ui.getByRole('button',{name:'Dismiss import message'}).click();assert.equal(await ui.locator('.import-notice').count(),0);
 await ui.reload();await ui.getByRole('button',{name:'Open Import test',exact:true}).waitFor();assert.equal(await ui.getByRole('button',{name:'Open Import test',exact:true}).count(),1);
 console.log('PASS: repeated batch imports show one library card before and after reload.');
 await input.setInputFiles([{name:'different.epub',mimeType:'application/epub+zip',buffer:epub('A different edition with changed contents.')},{name:'broken.pdf',mimeType:'application/pdf',buffer:Buffer.from('broken')}]);
 await ui.getByText('That book could not be imported. It may be damaged or unsupported.',{exact:true}).waitFor();
 assert.equal(await ui.getByRole('button',{name:'Open Import test',exact:true}).count(),2);
 console.log('PASS: a later failed import does not hide a successfully imported book.');
}finally{await browser?.close();await server.close();}
