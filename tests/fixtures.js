// Shared test setup: every test fails if the page logs a console error or throws.
const base = require('@playwright/test');

const test = base.test.extend({
  pageErrors: [
    async ({ page }, use) => {
      const errors = [];
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      page.on('pageerror', (e) => errors.push(String(e)));
      await use(errors);
      base.expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

module.exports = { test, expect: base.expect };
