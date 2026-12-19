const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('./fixtures');

// The policy lives twice: in _headers (Cloudflare Pages) and in a <meta> tag (any other host).
// They must say the same thing, apart from frame-ancestors, which a <meta> tag can't set.
const ROOT = path.join(__dirname, '..', 'site');

function parse(policy) {
  const map = {};
  for (const part of policy.split(';')) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name && name !== 'frame-ancestors') map[name] = values.sort();
  }
  return map;
}

// Every page under site/, the hub and each tool.
function htmlPages(dir = ROOT) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return htmlPages(full);
    return entry.name.endsWith('.html') ? [full] : [];
  });
}

test('the meta and header security policies match on every page', () => {
  const headers = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');
  const fromHeaders = headers.match(/Content-Security-Policy:\s*(.+)/)[1];
  const pages = htmlPages();
  expect(pages.length).toBeGreaterThan(1);
  for (const page of pages) {
    const fromMeta = fs
      .readFileSync(page, 'utf8')
      .match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
    expect(fromMeta, path.relative(ROOT, page)).not.toBeNull();
    expect(parse(fromMeta[1]), path.relative(ROOT, page)).toEqual(parse(fromHeaders));
  }
});

test('only Cloudflare Web Analytics is allowed from outside', () => {
  const policy = parse(
    fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').match(/Content-Security-Policy:\s*(.+)/)[1],
  );
  const outside = Object.values(policy)
    .flat()
    .filter((v) => v.startsWith('http'));
  expect(outside.sort()).toEqual(['https://cloudflareinsights.com', 'https://static.cloudflareinsights.com']);
});
