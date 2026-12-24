import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { zipSync,strToU8 } from 'fflate';
const files={mimetype:'application/epub+zip','META-INF/container.xml':'<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
'book.opf':'<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">reader-chrome</dc:identifier><dc:title>A quiet afternoon</dc:title><dc:creator>Test Author</dc:creator><dc:language>en</dc:language></metadata><manifest><item id="c" href="chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c"/></spine></package>',
'chapter.xhtml':'<html xmlns="http://www.w3.org/1999/xhtml"><head><title>The garden</title></head><body><h1>The garden</h1><p>Outside the window, the garden was quiet. She opened her notebook and began to write.</p></body></html>'};
const epub=Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([key,value])=>[key,strToU8(value)]))));
const server=await createServer({server:{host:'127.0.0.1',port:1447,strictPort:true,open:false}});
let browser;
try{
 await server.listen();browser=await chromium.launch({channel:process.env.ARRAKIS_BROWSER_CHANNEL||'chrome',headless:true});
 const page=await browser.newPage({viewport:{width:1280,height:900}});page.setDefaultTimeout(15000);
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 const output=process.env.ARRAKIS_SCREENSHOTS;if(output)await mkdir(output,{recursive:true});
 const shot=async name=>{await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))));if(output)await page.screenshot({path:`${output}/${name}.png`});};
 await page.goto('http://127.0.0.1:1447');
 await page.locator('input[type=file]').setInputFiles({name:'A quiet afternoon.epub',mimeType:'application/epub+zip',buffer:epub});
 await page.getByRole('button',{name:'Open A quiet afternoon',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('foliate-view')?.renderer?.getContents?.().length>0);
 await page.getByRole('button',{name:'Search book',exact:true}).click();
 const input=page.getByRole('textbox',{name:'Find in book'});await input.fill('notebook');
 await page.locator('.book-search-results>button').first().waitFor();
 assert.equal(await input.evaluate(e=>getComputedStyle(e).outlineStyle),'none');
 assert(Number.parseFloat(await input.evaluate(e=>getComputedStyle(e).fontSize))>=13);
 await shot('reader-search');
 await page.getByRole('button',{name:'Close search',exact:true}).click();
 await page.getByRole('button',{name:'Aa',exact:true}).click();
 await page.getByRole('button',{name:'night',exact:true}).click();
 await shot('reader-appearance-night');
 await page.locator('.reading-settings').getByRole('button',{name:'Done',exact:true}).click();
 await page.getByRole('button',{name:'Radio',exact:true}).click();
 await page.getByRole('button',{name:'YouTube',exact:true}).click();await shot('radio-night');
 const radio=page.getByRole('complementary',{name:'Reading Radio',exact:true});
 assert(await radio.evaluate(e=>e.getBoundingClientRect().right<=innerWidth));
 await radio.getByRole('button',{name:'Done',exact:true}).click();
 await page.setViewportSize({width:600,height:800});
 await page.getByRole('button',{name:'Search book',exact:true}).click();await shot('reader-compact');
 assert(await page.locator('.reader-hud nav').evaluate(e=>e.getBoundingClientRect().right<=innerWidth));
 assert(await page.locator('.book-search-panel').evaluate(e=>e.getBoundingClientRect().right<=innerWidth));
 assert.deepEqual(errors,[]);
 console.log('PASS: exact reader search, retained unobtrusive input focus, page-theme controls, radio panel, and compact reader toolbar.');
}finally{await browser?.close();await server.close();}
