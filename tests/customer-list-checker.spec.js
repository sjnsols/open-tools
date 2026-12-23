const { test, expect } = require('./fixtures');
const { test: rule } = require('@playwright/test');
const { xlsx } = require('./xlsx-file');

const PAGE = '/customer-list-checker/';

// ---- Rules: pure functions, no browser needed. All names and details are made up. ----

async function load() {
  return {
    ...(await import('../site/shared/csv.js')),
    ...(await import('../site/customer-list-checker/records.js')),
    ...(await import('../site/customer-list-checker/compare.js')),
  };
}

const record = (name, extra = {}) => ({
  name,
  otherNames: [],
  emails: [],
  phones: [],
  postal: '',
  address: '',
  ...extra,
});

/** What matters of a comparison: names only. */
const outline = (result) => ({
  onlyFirst: result.onlyFirst.map((r) => r.name),
  onlySecond: result.onlySecond.map((r) => r.name),
  same: result.same.map((p) => [p.first.name, p.second.name]),
  maybe: result.maybe.map((p) => [p.first.name, p.second.name, p.why]),
});

rule('the same customer under two spellings is one customer', async () => {
  const { compareLists } = await load();
  const result = compareLists(
    [record('Les Entreprises Démo Inc.'), record('Garage Exemple'), record('9123-4567 Québec inc.')],
    [record('GARAGE EXEMPLE LTÉE'), record('Entreprises Demo ltée'), record('91234567 Quebec Inc')],
  );
  expect(outline(result)).toEqual({
    onlyFirst: [],
    onlySecond: [],
    same: [
      ['Les Entreprises Démo Inc.', 'Entreprises Demo ltée'],
      ['Garage Exemple', 'GARAGE EXEMPLE LTÉE'],
      ['9123-4567 Québec inc.', '91234567 Quebec Inc'],
    ],
    maybe: [],
  });
});

rule('customers in one list only', async () => {
  const { compareLists } = await load();
  const result = compareLists(
    [record('Garage Exemple'), record('Café Démo')],
    [record('Café Demo'), record('Clinique Test')],
  );
  expect(outline(result)).toMatchObject({ onlyFirst: ['Garage Exemple'], onlySecond: ['Clinique Test'] });
});

rule('close names, or another name with the same email or phone, are shown to check', async () => {
  const { compareLists } = await load();
  const result = compareLists(
    [
      record('Gestion Exemple Nord inc.'),
      record('Marie Test', { emails: ['marie@example.com'] }),
      record('Atelier Un', { phones: ['4505550100'] }),
    ],
    [
      record('Gestion Exemple Sud inc.'),
      record('Boulangerie Fictive', { emails: ['marie@example.com'] }),
      record('Studio Deux', { phones: ['4505550100'] }),
    ],
  );
  expect(outline(result)).toEqual({
    onlyFirst: [],
    onlySecond: [],
    same: [],
    maybe: [
      ['Gestion Exemple Nord inc.', 'Gestion Exemple Sud inc.', 'name'],
      ['Marie Test', 'Boulangerie Fictive', 'email'],
      ['Atelier Un', 'Studio Deux', 'phone'],
    ],
  });
});

rule('the best pair wins: an exact name is never taken by a close one', async () => {
  const { compareLists } = await load();
  const result = compareLists(
    [record('Construction Exemple Laval'), record('Construction Exemple')],
    [record('Construction Exemple')],
  );
  expect(outline(result)).toEqual({
    onlyFirst: ['Construction Exemple Laval'],
    onlySecond: [],
    same: [['Construction Exemple', 'Construction Exemple']],
    maybe: [],
  });
});

rule('a company in one list, its contact person in the other', async () => {
  const { compareLists } = await load();
  const result = compareLists(
    [record('Démo inc.', { otherNames: ['Marie Exemple'] })],
    [record('Exemple, Marie')],
  );
  expect(outline(result).same).toEqual([['Démo inc.', 'Exemple, Marie']]);
});

rule('what differs between the two records, and what only one of them has', async () => {
  const { differences } = await load();
  const first = record('Garage Exemple inc.', {
    emails: ['a@example.com'],
    phones: ['4505550100', '5145550101'],
    postal: 'H7X1A1',
    address: '1 rue Démo, Laval',
  });
  const kinds = (second) =>
    differences(first, record('Garage Exemple inc.', second)).map((d) => [d.field, d.first, d.second]);
  expect(
    kinds({ emails: ['A@EXAMPLE.COM'.toLowerCase()], phones: ['5145550101'], postal: 'H7X1A1' }),
  ).toEqual([]);
  expect(
    kinds({ emails: ['b@example.com'], phones: ['4505550199'], postal: 'H7X1A2', address: '1 rue Démo' }),
  ).toEqual([
    ['email', 'a@example.com', 'b@example.com'],
    ['phone', '450-555-0100, 514-555-0101', '450-555-0199'],
    ['address', '1 rue Démo, Laval H7X 1A1', '1 rue Démo H7X 1A2'],
  ]);
  expect(kinds({})).toEqual([
    ['email', 'a@example.com', ''],
    ['phone', '450-555-0100, 514-555-0101', ''],
    ['address', '1 rue Démo, Laval H7X 1A1', ''],
  ]);
  const spelling = differences(record('Démo inc.'), record('Demo Inc'));
  expect(spelling).toEqual([{ field: 'spelling', first: 'Démo inc.', second: 'Demo Inc' }]);
  const order = differences(record('Marie Exemple'), record('Exemple, Marie'));
  expect(order).toEqual([{ field: 'spelling', first: 'Marie Exemple', second: 'Exemple, Marie' }]);
  expect(differences(record('DEMO  inc'), record('Demo inc'))).toEqual([]);
});

rule('the same customer twice in one list is reported', async () => {
  const { findDuplicates } = await load();
  expect(
    findDuplicates([record('Démo inc.'), record('Garage'), record('DEMO'), record('Demo ltée')]).map((g) =>
      g.map((r) => r.name),
    ),
  ).toEqual([['Démo inc.', 'DEMO', 'Demo ltée']]);
});

rule('lists are read whatever their columns: job app, French accounting, QuickBooks report', async () => {
  const { parseRecords, readRecords } = await load();
  const read = (text) => readRecords(parseRecords(text).records);
  expect(
    read(
      'First Name,Last Name,Company Name,E-mails,Phone,Mobile,Billing Postal Code\nMarie,Exemple,Démo inc.,"A@Example.com, b@example.com",(450) 555-0100,1-514-555-0101,h7x 1a1\nPaul,Test,,,,,\n',
    ).records,
  ).toEqual([
    {
      name: 'Démo inc.',
      otherNames: ['Marie Exemple'],
      emails: ['a@example.com', 'b@example.com'],
      phones: ['4505550100', '5145550101'],
      postal: 'H7X1A1',
      address: '',
    },
    record('Paul Test'),
  ]);
  expect(
    read(
      'Client;Courriel;Téléphone;Adresse;Ville;Code postal\nDémo;x@example.com;450 555-0100 poste 12;1 rue A;Laval;H7X 1A1\n',
    ).records[0],
  ).toMatchObject({
    name: 'Démo',
    phones: ['4505550100'],
    address: '1 rue A, Laval',
    postal: 'H7X1A1',
  });
  const report = read(
    ',Demo Co,,,\n,Customer Contact List,,,\n,Customer,Phone Numbers,Email,Billing Address\n,Garage,Phone: 450-555-0100 Mobile: 514-555-0101,,"1 rue A\nLaval QC H7X 1A1"\n,"Thursday, October 15, 2026 09:00 AM GMT-04:00",,,\n',
  );
  expect(report.records).toHaveLength(1);
  expect(report.records[0]).toMatchObject({ phones: ['4505550100', '5145550101'], postal: 'H7X1A1' });
  expect(() => read('Date,Amount\n1,2\n')).toThrow('no-names');
  expect(() => readRecords([])).toThrow('empty');
});

rule('an email or phone typed for everyone ("none@example.com") links nobody', async () => {
  const { compareLists } = await load();
  const filler = { emails: ['none@example.com'], phones: ['0000000000'] };
  const list = (word) => Array.from({ length: 3000 }, (_, i) => record(`${word}${i.toString(36)}`, filler));
  const started = Date.now();
  const result = compareLists(list('Alpha'), list('Zoulou'));
  expect(result.same).toEqual([]);
  expect(result.maybe).toEqual([]);
  expect(Date.now() - started).toBeLessThan(10_000);
});

rule('two lists of 5,000 customers are compared in seconds', async () => {
  const { compareLists } = await load();
  const names = Array.from({ length: 5000 }, (_, i) => `Construction ${(i * 7919).toString(36)}ex Démo inc.`);
  const started = Date.now();
  const result = compareLists(
    names.map((name) => record(name)),
    names.slice(1000).map((name) => record(name.toUpperCase().replace(' INC.', ' LTÉE'))),
  );
  expect(Date.now() - started).toBeLessThan(20_000);
  expect(result.same).toHaveLength(4000);
  expect(result.onlyFirst.length + result.maybe.length).toBe(1000);
});

// ---- The page ----

/** @param {string} name @param {string | Buffer} content */
const file = (name, content) => ({
  name,
  mimeType: 'application/octet-stream',
  buffer: Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8'),
});

async function noOverflow(page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBe(0);
}

const add = (page, id, content, name = 'list.csv') =>
  page.locator(`#${id}-file`).setInputFiles(file(name, content));

test('the example shows what differs, what may match and what is missing, in both languages', async ({
  page,
}) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'See an example' }).click();
  await expect(page.locator('#headline')).toHaveText(/^77$/); // 7, once per language
  await expect(page.locator('#legend')).toContainText('same details in both lists');
  await expect(page.locator('#different-list > li')).toHaveCount(2);
  await expect(page.locator('#different-list')).toContainText('compta@garage.example');
  await expect(page.locator('#maybe-list > li')).toHaveCount(1);
  await expect(page.locator('#only-first-table tbody tr')).toHaveCount(2);
  await expect(page.locator('#only-second-table tbody tr')).toHaveCount(2);
  await expect(page.locator('#duplicates')).toContainText('Café Modèle');
  await noOverflow(page);
  await page.getByLabel('Also show names written differently').check();
  await expect(page.locator('#different-list > li')).toHaveCount(4);
  await page.getByRole('button', { name: 'Français' }).click();
  await expect(page.locator('#legend')).toContainText('mêmes renseignements dans les deux listes');
  await noOverflow(page);
});

test('an Excel list against a French CSV, and the list of what to fix', async ({ page }) => {
  await page.goto(PAGE);
  const crm = xlsx({
    Clients: [
      ['Company Name', 'Email', 'Phone'],
      ['Démo inc.', 'a@example.com', '450-555-0100'],
      ['=1+1', null, null],
    ],
  });
  await add(page, 'first', crm, 'crm.xlsx');
  await expect(page.locator('#next')).toContainText('Now add the list from your accounting');
  await add(
    page,
    'second',
    Buffer.from('Client;Courriel;Téléphone\r\nDEMO LTÉE;b@example.com;450 555-0100\r\nCafé;;\r\n', 'latin1'),
  );
  await expect(page.locator('#headline')).toContainText('3');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download what to fix (CSV)' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('customers-to-fix.csv');
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  expect(Buffer.concat(chunks).toString('utf8')).toBe(
    '\uFEFFFinding,Customer in the job app or CRM,Customer in accounting,Detail,In the job app or CRM,In accounting\r\n' +
      'Different details,Démo inc.,DEMO LTÉE,Email,a@example.com,b@example.com\r\n' +
      "Only in the job app or CRM,'=1+1,,,,\r\n" +
      'Only in accounting,,Café,,,\r\n',
  );
});

test('a customer listed twice is in the download, even when the lists agree', async ({ page }) => {
  await page.goto(PAGE);
  await add(page, 'first', 'Name\nDémo inc.\nDemo\n');
  await add(page, 'second', 'Name\nDémo inc.\nDemo\n');
  await expect(page.locator('#headline')).toContainText('0');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download what to fix (CSV)' }).click(),
  ]);
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8');
  expect(text).toContain('More than once in one list,"Démo inc., Demo",,,,\r\n');
  expect(text).toContain('More than once in one list,,"Démo inc., Demo",,,\r\n');
});

test('two lists that agree say so', async ({ page }) => {
  await page.goto(PAGE);
  await add(page, 'first', 'Name,Email\nDemo,a@example.com\n');
  await add(page, 'second', 'Name,Email\nDemo,a@example.com\n');
  await expect(page.locator('#headline')).toContainText('0');
  await expect(page.locator('#summary')).toContainText('Your two lists agree');
  await expect(page.locator('#different')).toBeHidden();
  await expect(page.locator('#download-row')).toBeHidden();
});

test('lists with nobody in common bring a warning; hostile text stays text', async ({ page }) => {
  await page.goto(PAGE);
  await add(page, 'first', 'Name\n<img src=x onerror=alert(1)>\nAlpha Un\nBeta Deux\n');
  await add(page, 'second', 'Name\nGamma Trois\nDelta Quatre\nOmega Cinq\n');
  await expect(page.locator('#warning')).toBeVisible();
  await expect(page.locator('#only-first-table')).toContainText('<img src=x onerror=alert(1)>');
  await expect(page.locator('#results img')).toHaveCount(0);
  await add(page, 'second', 'Date,Amount\n1,2\n');
  await expect(page.locator('#second-status')).toContainText('a column with the customer');
  await expect(page.locator('#results')).toBeHidden();
});
