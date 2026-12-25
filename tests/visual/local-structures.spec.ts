import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Run the shipped worker and viewer on the local preview. No public database
// access or simulated chemistry results are needed to build custom structures.
const label = 'Studio draft 17';
const carvone = 'C=C(C)[C@@H]1CC=C(C)C(=O)C1';
const openCarvone = 'C=C(C)C1CC=C(C)C(=O)C1';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const privateRequests = new WeakMap<BrowserContext, string[]>();

test.beforeEach(async ({ context, baseURL }) => {
  const leaked: string[] = [];
  privateRequests.set(context, leaked);
  context.on('request', request => {
    const target = new URL(request.url());
    if (target.pathname.startsWith('/api/chem/') ||
        [label, carvone, openCarvone].some(value => decodeURIComponent(target.search).includes(value) || request.postData()?.includes(value))) {
      leaked.push(target.pathname);
    }
  });
  await context.route('**/*', route =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort()
  );
});

test.afterEach(async ({ context }) => {
  // Includes dedicated workers and newly opened pages.
  expect(privateRequests.get(context)).toEqual([]);
});

async function exportSdf(page: Page) {
  const [download] = await Promise.all([page.waitForEvent('download'), button(page, 'SDF').click()]);
  return readFile(await download.path(), 'utf8');
}

test('search builds a private SMILES directly and preserves the model after invalid input', async ({ page }) => {
  await page.goto('/molecule/');
  const input = page.locator('#compound-search');
  const entry = page.locator('#smiles-entry');
  await input.fill(carvone);
  await expect(button(page, 'Build 3D locally')).toBeVisible();
  await input.press('Enter');
  await expect(entry).toHaveValue(carvone);
  await expect(page.locator('#local-name')).toHaveValue('');
  await expect(page.locator('.studio-source')).toContainText('C10H14O · Estimated 3D', { timeout: 20000 });
  const sdf = await exportSdf(page);
  expect(sdf).toContain('>  <CHEMVAULT_SMILES>\n' + carvone);
  await button(page, 'Search').click();
  await input.fill('SMILES: C1CC');
  await input.press('Enter');
  await expect(entry).toHaveValue('C1CC');
  await expect(page.locator('.studio-form [role=alert]')).toBeVisible();
  expect(await exportSdf(page)).toBe(sdf);
  await button(page, 'Search').click();
  await input.fill('SMILES: CCO');
  page.once('dialog', dialog => dialog.dismiss());
  await input.press('Enter');
  await expect(input).toBeVisible();
  await button(page, 'SMILES').first().click();
  await expect(entry).toHaveValue('C1CC');
});

test('an explicit SMILES stays local when built or sent straight to Draw', async ({ page }) => {
  await page.goto('/molecule/');
  const input = page.locator('#compound-search');
  await input.fill('SMILES: CCO');
  await button(page, 'Build 3D locally').click();
  await expect(page.locator('#smiles-entry')).toHaveValue('CCO');
  await expect(page.locator('.studio-source')).toContainText('C2H6O · Estimated 3D', { timeout: 20000 });
  await button(page, 'Search').click();
  await input.fill('SMILES: CCN');
  await button(page, 'Draw structure').click();
  await expect(page.locator('#draw-smiles')).toHaveValue('CCN');
  await expect(page.locator('.studio-sketch svg circle')).toHaveCount(3, { timeout: 12000 });
  await button(page, 'Build locally').click();
  await expect(page.locator('.studio-source')).toContainText('C2H7N · Estimated 3D', { timeout: 20000 });
});

test('short chains require explicit local selection and can be edited from the drawing', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/molecule/');
  const input = page.locator('#compound-search');
  for (const term of ['CO', 'NO', 'C2H6O', 'CCO']) {
    await input.fill(term);
    await expect(button(page, 'Search PubChem')).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await button(page, 'Use as SMILES').click();
  await expect(page.locator('#smiles-entry')).toHaveValue('CCO');
  await expect(page.locator('.studio-source')).toContainText('C2H6O · Estimated 3D', { timeout: 20000 });
  await button(page, 'Draw').click();
  await expect(page.locator('.studio-sketch svg circle')).toHaveCount(3, { timeout: 12000 });
});

test('custom compound can be built, changed, exported and reopened without PubChem', async ({ page }) => {
  await page.goto('/molecule/');
  await page.locator('#compound-search').fill(label);
  await button(page, 'Create locally').click();
  await expect(page.locator('#local-name')).toHaveValue(label);
  const entry = page.locator('#smiles-entry');
  const status = page.locator('.studio-source');
  await entry.fill(carvone);
  await button(page, 'Build locally').click();
  await expect(status).toContainText(label + ' · C10H14O · Estimated 3D', { timeout: 20000 });
  const first = await exportSdf(page);
  expect(first.split(/\r?\n/)[1].slice(20, 22)).toBe('3D');
  expect(first).toContain('>  <CHEMVAULT_SMILES>\n' + carvone);
  expect(first).not.toContain('PUBCHEM_COMPOUND_CID');

  await entry.fill('C1CC');
  await button(page, 'Build locally').click();
  await expect(page.locator('.studio-form [role=alert]')).toBeVisible();
  expect(await exportSdf(page)).toBe(first);

  await entry.fill('CCO');
  await page.locator('#local-name').fill('New draft');
  await button(page, 'Build locally').click();
  await expect(status).toContainText('New draft · C2H6O', { timeout: 20000 });
  const edited = await exportSdf(page);
  expect(edited).not.toBe(first);

  await button(page, 'Upload').click();
  const input = page.locator('input[type=file]');
  const open = async (text: string) => {
    await input.setInputFiles({ name: 'custom.sdf', mimeType: 'chemical/x-mdl-sdfile', buffer: Buffer.from(text) });
    await button(page, 'Load File').click();
  };
  await open(first.replace(carvone, 'CCN'));
  await expect(page.locator('.studio-import [role=alert]')).toContainText('does not match');
  expect(await exportSdf(page)).toBe(edited);
  await open(first);
  await expect(status).toContainText(label + ' · C10H14O · Imported 3D SDF');
  await button(page, 'Edit SMILES').click();
  await expect(entry).toHaveValue(carvone);
  expect(await exportSdf(page)).toBe(first);
});

test('stereoisomer previews preserve the draft and verify the selected 3D structure on import', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/molecule/?mode=smiles');
  const entry = page.locator('#smiles-entry');
  const selector = page.getByLabel('Preview stereoisomer');
  const preview = page.locator('.studio-stereo');
  await entry.fill(openCarvone);
  await button(page, 'Build locally').click();
  await expect(preview).toContainText('Assumed stereochemistry', { timeout: 20000 });
  await expect(selector).toHaveValue('0');
  const first = await exportSdf(page);
  const tag = '>  <CHEMVAULT_STEREO_PREVIEW>\n';
  const firstMetadata = first.split(tag)[1].split('\n')[0];
  await entry.fill('CCN');
  await selector.selectOption('1');
  await expect(preview).toContainText('Preview 2', { timeout: 20000 });
  await expect(entry).toHaveValue('CCN');
  await expect(button(page, 'Edit this isomer')).toBeDisabled();
  const second = await exportSdf(page);
  const secondMetadata = second.split(tag)[1].split('\n')[0];
  expect(second).toContain('>  <CHEMVAULT_SMILES>\n' + openCarvone);
  expect(JSON.parse(secondMetadata).smiles).not.toBe(JSON.parse(firstMetadata).smiles);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await button(page, 'Upload').click();
  const open = async (text: string) => {
    await page.locator('input[type=file]').setInputFiles({
      name: 'preview.sdf', mimeType: 'chemical/x-mdl-sdfile', buffer: Buffer.from(text)
    });
    await button(page, 'Load File').click();
  };
  await open(second.replace(secondMetadata, firstMetadata));
  await expect(page.locator('.studio-import [role=alert]')).toContainText('does not match');
  expect(await exportSdf(page)).toBe(second);
  await open(second);
  await expect(page.locator('.studio-source')).toContainText('Imported 3D SDF');
  await expect(selector).toHaveValue('1');
  await button(page, 'Edit SMILES').click();
  await expect(entry).toHaveValue(openCarvone);
  await button(page, 'Edit this isomer').click();
  await expect(entry).toHaveValue(JSON.parse(secondMetadata).smiles);
  await button(page, 'Build locally').click();
  await expect(preview).toHaveCount(0, { timeout: 20000 });
  await expect(page.locator('.studio-source')).toContainText('Estimated 3D');
});

test('draw preserves a substituted ring, and an edited SMILES overrides the old sketch', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/molecule/?mode=smiles');
  await page.locator('#smiles-entry').fill('Oc1ccccc1');
  await button(page, 'Draw').click();
  await expect(page.locator('.studio-sketch svg circle')).toHaveCount(7, { timeout: 12000 });
  await page.locator('#local-name').fill('Ring');
  await button(page, 'Build locally').click();
  const source = page.locator('.studio-source');
  await expect(source).toContainText('Ring · C6H6O · Estimated 3D', { timeout: 20000 });
  await page.locator('#draw-smiles').fill('[Na+].[Cl-]');
  await button(page, 'Build locally').click();
  await expect(source).toContainText('2D diagram');
  await expect(source).toContainText('Disconnected');
  const sdf = await exportSdf(page);
  expect(sdf).toContain('\n[Na+].[Cl-]\n');
  expect(sdf.split(/\r?\n/)[1].slice(20, 22)).toBe('2D');
  await button(page, 'Structure Details').click();
  await expect(page.getByRole('dialog')).toContainText('2D diagram shows connectivity');
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('a drawn ring and side chain survive conversion and canvas edits', async ({ page }) => {
  await page.goto('/molecule/?mode=draw');
  await page.getByTitle('Benzene', { exact: true }).click();
  const canvas = page.getByRole('img', { name: '2D molecule drawing canvas' });
  await canvas.click();
  await expect(canvas.locator('circle')).toHaveCount(6);
  await button(page, 'OH').click();
  await canvas.locator('text').first().click();
  await expect(canvas.locator('circle')).toHaveCount(8);
  await button(page, 'Build locally').click();
  await expect(page.locator('.studio-source')).toContainText('C6H6O · Estimated 3D', { timeout: 20000 });
  await button(page, 'Undo').click();
  await button(page, 'Build locally').click();
  await expect(page.locator('.studio-source')).toContainText('C6H6 · Estimated 3D', { timeout: 20000 });
});

test('a local SMILES file stays editable when conformer data is unavailable', async ({ page, context }) => {
  await context.route('**/vendor/openchemlib-*/resources.json', route => route.abort());
  await page.goto('/molecule/?mode=upload');
  await page.locator('input[type=file]').setInputFiles({
    name: 'lab.smi', mimeType: 'text/plain', buffer: Buffer.from('CCO name\nCCN')
  });
  await button(page, 'Build locally').click();
  await expect(page.locator('.studio-source')).toContainText('lab · C2H6O · 2D diagram');
  await expect(page.locator('.studio-source')).toContainText('parameters were unavailable');
  await button(page, 'Edit SMILES').click();
  await expect(page.locator('#smiles-entry')).toHaveValue('CCO');
});

test('cancel interrupts the worker without overwriting a model', async ({ page, context }) => {
  await page.goto('/molecule/?mode=smiles');
  await page.locator('#smiles-entry').fill('CCO');
  await page.getByLabel('2D only').check();
  await button(page, 'Build locally').click();
  await expect(page.locator('.studio-source')).toContainText('C2H6O');
  const original = await exportSdf(page);
  await page.getByLabel('2D only').uncheck();
  await page.locator('#smiles-entry').fill(carvone);
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await context.route('**/vendor/openchemlib-*/resources.json', async route => {
    await hold;
    await route.abort().catch(() => undefined);
  });
  try {
    await button(page, 'Build locally').click();
    await button(page, 'Cancel build').click();
    await expect(page.getByText(/Build cancelled/)).toBeVisible();
    await expect(page.locator('#smiles-entry')).toHaveValue(carvone);
    expect(await exportSdf(page)).toBe(original);
  } finally {
    release();
  }
});
