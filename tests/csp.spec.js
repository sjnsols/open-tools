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

test('the meta and header security policies match', () => {
  const headers = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const fromHeaders = headers.match(/Content-Security-Policy:\s*(.+)/)[1];
  const fromMeta = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  expect(parse(fromMeta)).toEqual(parse(fromHeaders));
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
