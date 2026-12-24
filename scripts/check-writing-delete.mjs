import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
const server = await createServer({ server: { host: '127.0.0.1', port: 1445, strictPort: true, open: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: process.env.ARRAKIS_BROWSER_CHANNEL || 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:1445');
  await page.getByRole('heading', { name: 'Library', exact: true }).waitFor();
  const ids = await page.evaluate(async () => {
    const api = await import('/src/data/writingProjects.ts');
    const prefs = await import('/src/writing/studioPreferences.ts');
    const projects = [];
    for (const title of ['Remove this manuscript', 'Keep this manuscript']) {
      const project = await api.createWritingProject({ title, author: 'Author', template: 'fiction' });
      project.assets = [{ id: 'image', fileName: 'image.png', name: 'image.png', dataUrl: 'data:image/png;base64,', mediaType: 'image/png', size: 0, createdAt: 1 }];
      await api.saveWritingProject(project);
      prefs.rememberStudioSection(project.id, project.sections[0].id);
      projects.push(project.id);
    }
    return projects;
  });
  async function desk() {
    await page.getByRole('button', { name: 'Expand navigation', exact: true }).click();
    await page.getByRole('button', { name: 'Writing Desk', exact: true }).click();
    await page.locator('.writing-project-row').first().waitFor();
  }
  await desk();
  const row = page.locator('.writing-project-row').filter({ hasText: 'Remove this manuscript' });
  const trigger = row.getByRole('button', { name: 'Delete Remove this manuscript', exact: true });
  await page.mouse.move(0, 0);
  await page.getByRole('button', { name: 'New project', exact: true }).focus();
  assert.equal(await trigger.evaluate(e => getComputedStyle(e).opacity), '0');
  await row.hover(); assert.equal(await trigger.evaluate(e => getComputedStyle(e).opacity), '1');
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  assert.equal(await dialog.getByRole('button', { name: 'Cancel', exact: true }).evaluate(e => e === document.activeElement), true);
  await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'detached' });
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Delete Remove this manuscript');
  await trigger.press('Enter'); await dialog.waitFor();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  assert.equal(await row.count(), 1);
  await trigger.click();
  // Simulate a failed second storage write: sections must roll back and the row must stay.
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'arrakis-writing-projects-preview') {
        Storage.prototype.setItem = original;
        throw new Error('Test storage failure');
      }
      return original.call(this, key, value);
    };
  });
  await dialog.getByRole('button', { name: 'Delete manuscript', exact: true }).click();
  await dialog.getByRole('alert').waitFor(); assert.equal(await row.count(), 1);
  const preserved = await page.evaluate(async id => (await (await import('/src/data/writingProjects.ts')).loadWritingProject(id)).sections.length, ids[0]);
  assert.equal(preserved, 1);
  await dialog.getByRole('button', { name: 'Delete manuscript', exact: true }).click();
  await row.waitFor({ state: 'detached' });
  const state = await page.evaluate(() => ({ projects: JSON.parse(localStorage.getItem('arrakis-writing-projects-preview')), sections: JSON.parse(localStorage.getItem('arrakis-writing-sections-preview')), remembered: JSON.parse(localStorage.getItem('arrakis-studio-last-sections')) }));
  assert.deepEqual(state.projects.map(p => p.id), [ids[1]]);
  assert.deepEqual(state.sections.map(s => s.projectId), [ids[1]]);
  assert.equal(state.projects[0].assets.length, 1);
  assert.equal(state.remembered[ids[0]], undefined); assert(state.remembered[ids[1]]);
  await page.reload(); await desk(); assert.equal(await page.locator('.writing-project-row').count(), 1);
  await page.locator('.writing-project-open').click(); await page.locator('.manuscript-prose').waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS: hover/focus control, cancel/Escape, failure rollback/retry, persistent deletion, and remaining project opens.');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await page.locator('.writing-project-row').hover();
  await page.getByRole('button', { name: 'Delete Keep this manuscript', exact: true }).click();
  await dialog.getByRole('button', { name: 'Delete manuscript', exact: true }).click();
  await page.getByRole('heading', { name: 'The first page is waiting', exact: true }).waitFor();
  await page.waitForFunction(() => document.activeElement?.classList.contains('new-project-button'));
  console.log('PASS: deleting the final manuscript shows the empty state and restores keyboard focus.');
} finally { await browser?.close(); await server.close(); }
