const { test, expect } = require('./fixtures');

test('hub lists the tools in both languages without overflow', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'SJN open tools' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'FieldCheck' })).toBeVisible();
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

test('booking links carry UTM tags', async ({ page }) => {
  await page.goto('/');
  const links = page.locator('a[href^="https://calendly.com/sjnsols/"]');
  for (const href of await links.evaluateAll((as) => as.map((a) => a.getAttribute('href')))) {
    expect(href).toContain('utm_source=labs');
  }
});
