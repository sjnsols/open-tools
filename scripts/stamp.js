// Adds ?v=<hash of the file> to every local stylesheet and script a page under site/ loads.
// Cloudflare tells browsers to keep these files for hours, so without a new address people who
// came back after an update got the new page with the old styles.
// Run `npm run stamp` after changing a CSS or JS file; tests/stamp.spec.js fails when one is stale.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SITE = path.join(__dirname, '..', 'site');
const REFERENCE =
  /(<(?:link rel="stylesheet" href|script(?: type="module")? src)=")([^"?:]+)(?:\?v=[0-9a-f]+)?(")/g;

/** @returns {string[]} every HTML page under a folder */
function pages(/** @type {string} */ dir = SITE) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return pages(full);
    return entry.name.endsWith('.html') ? [full] : [];
  });
}

/** The same hash on Windows, macOS and Linux: line endings don't count. */
function version(/** @type {string} */ file) {
  const text = fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 8);
}

/** The page's HTML with every reference carrying its file's current version. */
function stamped(/** @type {string} */ page) {
  return fs
    .readFileSync(page, 'utf8')
    .replace(
      REFERENCE,
      (_, before, url, after) => `${before}${url}?v=${version(path.join(path.dirname(page), url))}${after}`,
    );
}

module.exports = { pages, stamped };

if (require.main === module) {
  for (const page of pages()) fs.writeFileSync(page, stamped(page));
}
