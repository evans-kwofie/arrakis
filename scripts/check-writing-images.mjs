import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { unzipSync, strFromU8 } from 'fflate';

const server = await createServer({ server: { host: '127.0.0.1', port: 1444, strictPort: true, open: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: process.env.ARRAKIS_BROWSER_CHANNEL || 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1500, height: 1100 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:1444/');
  await page.getByRole('heading', { name: 'Library', exact: true }).waitFor();
  const fixture = await page.evaluate(async () => {
    const api = await import('/src/data/writingProjects.ts');
    const project = await api.createWritingProject({ title: 'Illustrated manuscript', author: 'Test Author', template: 'fiction' });
    const { sections } = await api.loadWritingProject(project.id);
    const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
    sections[0].content = { type: 'doc', content: [paragraph('Before illustration.'), paragraph('After illustration.')] };
    const second = api.makeWritingSection(project.id, 'chapter', 'Chapter Two', 1);
    const contents = api.makeWritingSection(project.id, 'contents', 'Contents', 2);
    for (const section of [sections[0], second, contents]) await api.saveWritingSection(section);
    project.sections = [sections[0], second, contents].map(api.sectionMeta);
    await api.saveWritingProject(project);
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 180;
    const context = canvas.getContext('2d');
    context.fillStyle = '#cc5544'; context.fillRect(0, 0, 320, 180);
    return { projectId: project.id, firstId: sections[0].id, secondId: second.id, png: canvas.toDataURL().split(',')[1] };
  });
  async function openStudio() {
    await page.getByRole('button', { name: 'Expand navigation', exact: true }).click();
    await page.getByRole('button', { name: 'Writing Desk', exact: true }).click();
    await page.locator('.writing-project-open').filter({ hasText: 'Illustrated manuscript' }).click();
    await page.locator('.manuscript-prose').waitFor();
  }
  const manuscript = page.locator('.manuscript-prose');
  const images = manuscript.locator('.manuscript-image img');
  const insert = page.getByRole('button', { name: 'Insert into manuscript', exact: true });
  await openStudio();
  // Set the cursor at the start of the second paragraph, using a real DOM selection.
  await manuscript.locator('p').nth(1).evaluate(element => {
    element.closest('[contenteditable]').focus();
    const range = document.createRange(); range.setStart(element.firstChild, 0); range.collapse(true);
    const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
  });
  await page.getByRole('button', { name: 'Insert image', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add images', exact: true }).first().click();
  await (await chooser).setFiles({ name: 'Landscape.png', mimeType: 'image/png', buffer: Buffer.from(fixture.png, 'base64') });
  await insert.click();
  await images.waitFor();
  assert.deepEqual(await manuscript.locator(':scope > *').evaluateAll(nodes => nodes.map(n => n.tagName)), ['P', 'FIGURE', 'P']);
  assert.equal(await images.getAttribute('alt'), 'Landscape');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await images.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await images.waitFor();
  await images.click();
  await page.keyboard.press('Backspace');
  await images.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await images.waitFor();
  await page.waitForFunction(id => {
    const sections = JSON.parse(localStorage.getItem('arrakis-writing-sections-preview') || '[]');
    return sections.find(s => s.id === id)?.content.content.some(n => n.type === 'image');
  }, fixture.firstId);
  const saved = await page.evaluate(async id => (await import('/src/data/writingProjects.ts')).loadWritingProject(id), fixture.projectId);
  assert.equal(saved.project.coverAssetId, undefined);
  const imageNode = saved.sections.find(s => s.id === fixture.firstId).content.content[1];
  assert.equal(imageNode.type, 'image');
  assert.equal(imageNode.attrs.assetId, saved.project.assets[0].id);
  assert(!JSON.stringify(imageNode).includes('data:'));
  console.log('PASS: upload, cursor placement, undo/redo, delete, and asset-ID persistence without changing the cover.');

  await page.reload(); await openStudio(); await images.waitFor();
  await page.getByRole('button', { name: 'Insert image', exact: true }).click();
  await page.locator('.asset-list>button').filter({ hasText: 'Landscape.png' }).click();
  await page.locator('.binder-section-open').filter({ hasText: 'Chapter Two' }).click();
  await insert.click(); await images.waitFor();
  await page.locator('.binder-section-open').filter({ hasText: 'Contents' }).click();
  assert.equal(await insert.isDisabled(), true);
  await page.locator('.binder-section-open').filter({ hasText: 'Chapter One' }).click();
  await images.waitFor(); assert.equal(await images.count(), 1);
  console.log('PASS: saved images reopen, insertion follows the active chapter, and generated contents rejects insertion.');

  const exported = await page.evaluate(async projectId => {
    const { loadWritingProject } = await import('/src/data/writingProjects.ts');
    const { generateExport } = await import('/src/writing/export/generateExport.ts');
    const { project, sections } = await loadWritingProject(projectId);
    const selected = sections.filter(s => s.kind === 'chapter');
    const options = { presentation: 'book', sectionIds: selected.map(s => s.id), includeCover: false, includeContents: false };
    const output = {};
    for (const format of ['docx', 'epub', 'pdf']) {
      const blob = await generateExport(project, sections, { ...options, format });
      output[format] = Array.from(new Uint8Array(await blob.arrayBuffer()));
    }
    const pdfjs = await import('/node_modules/pdfjs-dist/build/pdf.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = '/node_modules/pdfjs-dist/build/pdf.worker.min.mjs';
    const loading = pdfjs.getDocument({ data: new Uint8Array(output.pdf) });
    const pdf = await loading.promise;
    let imageCount = 0;
    let text = '';
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const ops = await page.getOperatorList();
      imageCount += ops.fnArray.filter(op => op === pdfjs.OPS.paintImageXObject || op === pdfjs.OPS.paintInlineImageXObject).length;
      text += (await page.getTextContent()).items.map(i => i.str || '').join(' ');
    }
    await loading.destroy();
    const { prepareManuscript } = await import('/src/writing/export/manuscript.ts');
    let missingError = '';
    try { await prepareManuscript({ ...project, assets: [] }, sections, { ...options, format: 'epub' }); }
    catch (error) { missingError = error.message; }
    return { ...output, imageCount, text, missingError };
  }, fixture.projectId);
  const docx = unzipSync(new Uint8Array(exported.docx));
  const wordXml = strFromU8(docx['word/document.xml']);
  assert(Object.keys(docx).some(name => name.startsWith('word/media/') && name.endsWith('.png')));
  assert(wordXml.indexOf('Before illustration.') < wordXml.indexOf('<w:drawing>'));
  assert(wordXml.indexOf('<w:drawing>') < wordXml.indexOf('After illustration.'));
  assert(wordXml.includes('descr="Landscape"'));
  const epub = unzipSync(new Uint8Array(exported.epub));
  const chapter = strFromU8(epub['EPUB/section_1.xhtml']);
  assert(chapter.indexOf('Before illustration.') < chapter.indexOf('<figure>'));
  assert(chapter.indexOf('<figure>') < chapter.indexOf('After illustration.'));
  assert(chapter.includes('alt="Landscape"'));
  assert.equal(Object.keys(epub).filter(name => name.startsWith('EPUB/images/')).length, 1);
  assert(strFromU8(epub['EPUB/package.opf']).includes('href="images/image-1.png" media-type="image/png"'));
  assert.equal(exported.imageCount, 2);
  assert(exported.text.includes('Before illustration.'));
  assert(exported.text.includes('After illustration.'));
  assert.match(exported.missingError, /image.*missing/i);
  assert.deepEqual(errors, []);
  console.log('PASS: Word, EPUB and PDF contain body pictures; reading order, image reuse, and missing-asset errors verified.');
} finally {
  await browser?.close();
  await server.close();
}
