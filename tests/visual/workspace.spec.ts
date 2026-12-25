import { expect, test, type Request } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.beforeEach(async ({ page, baseURL }) => {
  // Exercise the real signed-out static preview. No authentication or
  // chemistry responses are fabricated, and no requests can leave localhost.
  await page.route('**/*', (route) => {
    const request = new URL(route.request().url());
    return request.origin === baseURL ? route.continue() : route.abort();
  });
});

for (const route of [
  { name: 'home', path: '/' },
  { name: 'workspace', path: '/molecule' },
  { name: 'login', path: '/login' },
  { name: 'molecules', path: '/molecules' },
]) {
  test(`${route.name} layout`, async ({ page }) => {
    await page.goto(route.path, { waitUntil: 'networkidle' });
    await page.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }' });
    await expect(page.locator('body')).toBeVisible();
    await expect(page.getByRole('button', { name: /Switch products/ })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Molecule Studio', exact: true })).toBeVisible();
    await expect(page.getByRole('main')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await expect(page).toHaveScreenshot(`${route.name}.png`, {
      animations: 'disabled',
      fullPage: true,
      maxDiffPixelRatio: 0.01,
    });
  });
}

test('local compound suggestions preserve the query without sending it or untrusted link text', async ({ page }) => {
  const requests: Request[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/chem/')) requests.push(request);
  });
  await page.setViewportSize({ width: 320, height: 860 });
  await page.goto('/molecule/?mode=search&cid=CCO&q=ignored&smiles=ignored', { waitUntil: 'networkidle' });
  await expect(page.getByRole('alert').filter({ hasText: /Invalid compound link/ })).toBeVisible();
  const input = page.locator('#compound-search');
  await expect(input).toHaveValue('');
  await input.fill('咖啡因');
  const suggestions = page.getByRole('group', { name: 'Matching compounds' });
  await expect(suggestions.getByRole('button', { name: /Caffeine.*2519/ })).toBeVisible();
  await input.fill('二甲苯');
  for (const id of ['7237', '7809', '7929']) await expect(suggestions).toContainText('CID ' + id);
  await input.press('Escape');
  await expect(suggestions).toHaveCount(0);
  await page.getByRole('button', { name: 'SMILES', exact: true }).first().click();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(input).toHaveValue('二甲苯');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  expect(requests).toEqual([]);
});

test('a failed public lookup keeps the name for local drawing and SMILES editing', async ({ page }) => {
  const searches: string[] = [];
  await page.route('**/api/chem/pubchem/search?*', route => {
    searches.push(new URL(route.request().url()).searchParams.get('query') || '');
    return route.fulfill({ status: 404, json: { error: 'No matching compound found' } });
  });
  await page.goto('/molecule/');
  const input = page.locator('#compound-search');
  const name = 'Unknown product 47';
  await input.fill(name);
  await input.press('Enter');
  await expect(page.locator('.studio-form [role=alert]')).toContainText('No PubChem match');
  await page.getByRole('button', { name: 'Draw structure', exact: true }).click();
  await expect(page.locator('#local-name')).toHaveValue(name);
  await expect(page.locator('#draw-smiles')).toHaveValue('');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('button', { name: 'Create locally', exact: true }).click();
  await expect(page.locator('#local-name')).toHaveValue(name);
  await expect(page.locator('#smiles-entry')).toHaveValue('');
  expect(searches).toEqual([name]);
});

test('loaded molecule and structure details', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/molecule', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Upload', exact: true }).first().click();
  const water = Buffer.from('3\nVisual regression fixture: water\nO 0.000000 0.000000 0.000000\nH 0.000000 0.757000 0.586000\nH 0.000000 -0.757000 0.586000\n');
  await page.locator('input[type="file"]').setInputFiles({ name: 'water.xyz', mimeType: 'chemical/x-xyz', buffer: water });
  await page.getByRole('button', { name: 'Load File' }).click();
  await page.getByText('Structure loaded', { exact: true }).first().waitFor();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'XYZ', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.xyz$/u);
  expect(await readFile(await download.path())).toEqual(water);
  await expect(page.getByRole('button', { name: /^(Molfile|MOL|SDF)$/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Structure Details' }).click();
  await page.getByRole('dialog', { name: 'Structure Details' }).waitFor();
  await page.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }' });
  await expect(page).toHaveScreenshot('workspace-loaded-details.png', {
    animations: 'disabled',
    fullPage: true,
    maxDiffPixelRatio: 0.01
  });
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByRole('button', { name: 'Draw', exact: true }).first().click();
  await expect(page.locator('.studio-renderer canvas').first()).toBeVisible();
  await page.getByRole('navigation', { name: 'Molecule Studio', exact: true }).getByRole('link', { name: 'My Molecules' }).click();
  await expect(page.locator('.studio-guest')).toBeVisible();
  expect(errors).toEqual([]);
});

for (const mode of [
  { id: 'smiles', editor: '#smiles-entry', action: 'Load SMILES' },
  { id: 'draw', editor: '#draw-smiles', action: 'Generate 3D Model' }
]) {
  test(`${mode.id} only submits chemistry requests after confirmation`, async ({ page }) => {
    const requests: Request[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/api/chem/')) requests.push(request);
    });
    await page.goto('/molecule/?mode=' + mode.id, { waitUntil: 'networkidle' });
    await page.locator(mode.editor).fill('CCO');
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Structure Details' }).click();
    await page.getByRole('dialog').waitFor();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(requests).toEqual([]);
    const expected = ['/api/chem/generate-3d', '/api/chem/properties'].map(path => new URL(path, page.url()).href);
    // Next dev redirects POSTs to a trailing slash. Pages Functions accepts both paths.
    // Wait for both terminal responses before counting submissions and validating each hop.
    const completed = expected.map(url => page.waitForResponse(response => {
      const request = response.request();
      const original = request.redirectedFrom() ?? request;
      return original.url() === url && (response.status() < 300 || response.status() >= 400);
    }));
    await Promise.all([...completed, page.getByRole('button', { name: mode.action, exact: true }).click()]);

    const submissions = requests.filter(request => !request.redirectedFrom());
    expect(submissions.map(request => request.url()).sort()).toEqual(expected);
    for (const request of requests) {
      expect(request.method()).toBe('POST');
      expect(request.postDataJSON()).toEqual({ smiles: 'CCO' });
      const previous = request.redirectedFrom();
      if (!previous) continue;
      expect(submissions.includes(previous)).toBe(true);
      expect(previous.redirectedTo()).toBe(request);
      expect((await previous.response())?.status()).toBe(308);
      expect(request.url()).toBe(previous.url() + '/');
    }
  });
}

test('a structure download offers a local Workbench import without transferring its contents', async ({ page }) => {
  await page.goto('/molecule/?mode=upload');
  const input = page.locator('input[type="file"][aria-label="Structure file"]');
  const water = Buffer.from([
    'Water', '  ChemVault        3D', '',
    '  3  2  0  0  0  0  0  0  0  0999 V2000',
    '    0.0000    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0',
    '    0.7570    0.0000    0.5860 H   0  0  0  0  0  0  0  0  0  0  0  0',
    '   -0.7570    0.0000    0.5860 H   0  0  0  0  0  0  0  0  0  0  0  0',
    '  1  2  1  0', '  1  3  1  0', 'M  END', '',
  ].join('\n'));
  await input.setInputFiles({ name: 'water.mol', mimeType: 'chemical/x-mdl-molfile', buffer: water });
  await page.getByRole('button', { name: 'Load File' }).click();
  await page.getByText('Structure loaded', { exact: true }).first().waitFor();
  const panel = page.getByRole('region', { name: 'Export actions' });
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'MOL', exact: true }).click()
  ]);
  expect(await readFile(await file.path())).toEqual(water);
  await expect(page.getByText(/MOL download requested/)).toBeVisible();
  const next = panel.getByRole('link', { name: /Open a file in Workbench/ });
  await expect(next).toHaveAttribute('href', /\/workbench\?open=file$/);
  await expect(next).toHaveAttribute('rel', /noreferrer/);
  await input.setInputFiles({ name: 'backup.cvault', mimeType: 'application/octet-stream', buffer: Buffer.from('local fixture') });
  await expect(page.getByRole('alert').filter({ hasText: /backup belongs in Workbench/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load File' })).toBeDisabled();
  await page.getByRole('button', { name: 'Keep previous selection' }).click();
  await expect(page.getByText('water.mol', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load File' })).toBeEnabled();
});

test('invalid replacements leave the loaded structure available on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/molecule/?mode=upload', { waitUntil: 'networkidle' });
  const input = page.locator('input[aria-label="Structure file"]');
  const load = page.getByRole('button', { name: 'Load File', exact: true });
  const original = Buffer.from('3\nWater\nO 0 0 0\nH 0 0.757 0.586\nH 0 -0.757 0.586\n');
  await input.setInputFiles({ name: 'water.xyz', mimeType: 'text/plain', buffer: original });
  await page.getByRole('button', { name: 'Draw', exact: true }).first().click();
  await page.getByRole('button', { name: 'Upload', exact: true }).first().click();
  await expect(load).toBeEnabled();
  await load.click();
  const source = page.getByRole('region', { name: 'Molecular structure', exact: true });
  await expect(source).toContainText('Imported water.xyz');
  await input.setInputFiles({ name: 'broken.sdf', mimeType: 'text/plain', buffer: Buffer.from('No structural data') });
  await load.click();
  const alert = page.getByRole('alert').filter({ hasText: /Could not read the SDF structure/ });
  await expect(alert).toBeInViewport({ ratio: 1 });
  await expect(alert).toBeFocused();
  await expect(source).toContainText('Imported water.xyz');
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
  expect(download.suggestedFilename()).toBe('water.xyz');
  expect(await readFile(await download.path())).toEqual(original);
  await expect(page.getByRole('status').filter({ hasText: /XYZ download requested/ })).toBeInViewport();
  const longName = 'water_' + 'A'.repeat(90) + '.xyz';
  await input.setInputFiles({ name: longName, mimeType: 'text/plain', buffer: original });
  await expect(alert).toHaveCount(0);
  await load.click();
  await expect(source).toContainText('Imported ' + longName);
  await expect(page.getByText(/XYZ download requested/)).toHaveCount(0);
  const panel = page.getByRole('region', { name: 'Export actions' });
  const fits = await panel.evaluate((element) => element.scrollWidth <= element.clientWidth);
  expect(fits).toBe(true);
  const [second] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'XYZ', exact: true }).click()
  ]);
  expect(await readFile(await second.path())).toEqual(original);
});
