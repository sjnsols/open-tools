const { test, expect } = require('./fixtures');

test('hub lists the tools in both languages without overflow', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'SJN open tools' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'FieldCheck' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Revenue leak finder' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'E-transfer payment matcher' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Bank CSV converter' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'QuickBooks to Wave converter' })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBe(0);
  await page.getByRole('button', { name: 'Français' }).click();
  await expect(page.getByRole('heading', { name: 'Outils libres SJN' })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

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
