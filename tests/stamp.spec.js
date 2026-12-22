const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('./fixtures');
const { pages, stamped } = require('../scripts/stamp');

test('every page asks for the current version of its styles and scripts', () => {
  for (const page of pages()) {
    const html = fs.readFileSync(page, 'utf8');
    expect(html, path.basename(path.dirname(page))).toMatch(/hub\.css\?v=[0-9a-f]{8}"/);
    expect(html, `${page} is stale: run npm run stamp`).toBe(stamped(page));
  }
});
