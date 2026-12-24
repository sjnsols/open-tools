const { test, expect } = require('./fixtures');

test('hub lists the tools in both languages without overflow', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Free tools for your invoices, payments and lists' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'FieldCheck' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Revenue leak finder' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'E-transfer payment matcher' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Bank CSV converter' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'QuickBooks to Wave converter' })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBe(0);
  await page.getByRole('button', { name: 'Français' }).click();
  await expect(
    page.getByRole('heading', { name: 'Des outils gratuits pour vos factures, paiements et listes' }),
  ).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

test('the tools line up with the heading on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/');
  const heading = await page.getByRole('heading', { level: 1 }).boundingBox();
  const tool = await page.getByRole('heading', { name: 'Revenue leak finder' }).boundingBox();
  expect(tool?.x).toBe(heading?.x);
});

for (const url of ['/', '/bank-csv-converter/']) {
  test(`a link can open ${url} in French, and the choice stays`, async ({ page }) => {
    await page.goto(`${url}?lang=fr`);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await page.goto(url);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await page.goto(`${url}?lang=xx`);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  });
}

for (const url of [
  '/',
  '/revenue-leak-finder/',
  '/etransfer-matcher/',
  '/bank-csv-converter/',
  '/quickbooks-to-wave/',
]) {
  test(`booking links carry UTM tags on ${url}`, async ({ page }) => {
    await page.goto(url);
    const links = page.locator('a[href^="https://calendly.com/sjnsols/"], a[href^="https://sjnsols.com"]');
    const hrefs = await links.evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) expect(href).toContain('utm_source=labs');
  });
}
