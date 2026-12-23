const { test, expect } = require('./fixtures');
const { test: rule } = require('@playwright/test');
const { xlsx } = require('./xlsx-file');

const PAGE = '/bank-csv-converter/';

// ---- Rules: pure functions, no browser needed. All names and amounts are made up. ----

async function load(text) {
  const { parseRecords } = await import('../site/shared/csv.js');
  const { readBankRecords } = await import('../site/shared/bank-file.js');
  const convert = await import('../site/bank-csv-converter/convert.js');
  return { ...convert, file: text ? readBankRecords(parseRecords(text).records) : null };
}

/** Transactions of one account with only what a test cares about. */
const line = (cents, extra = {}) => ({
  date: '2026-11-03',
  description: 'DEMO',
  detail: '',
  cents,
  balance: null,
  account: '',
  currency: '',
  card: false,
  source: [],
  ...extra,
});
const QUICKBOOKS = { target: 'quickbooks', columns: 3, lang: 'en', reverse: false };
const WAVE = { ...QUICKBOOKS, target: 'wave' };

rule('accounts and currencies are never mixed in one file', async () => {
  const { file, splitAccounts } = await load(
    'Account Type,Account Number,Transaction Date,Cheque Number,Description 1,Description 2,CAD$,USD$\n' +
      'Chequing,111,11/3/2026,,A,,5.00,\nVisa,222,11/4/2026,,B,,-6.00,\nChequing,111,11/5/2026,,C,,,7.00\n' +
      'Chequing,111,11/6/2026,,D,,8.00,\n',
  );
  expect(
    splitAccounts(file.transactions).map((a) => [a.account, a.currency, a.card, a.transactions.length]),
  ).toEqual([
    ['111', 'CAD', false, 2],
    ['222', 'CAD', true, 1],
    ['111', 'USD', false, 1],
  ]);
});

rule('QuickBooks, 3 columns: day first, plain amounts, no zeros', async () => {
  const { makeFiles } = await load();
  const rows = [
    line(-128550, { description: 'Paiement', detail: 'HYDRO' }),
    line(120, { date: '2026-01-09' }),
    line(-5),
  ];
  expect(makeFiles(rows, QUICKBOOKS)).toEqual([
    'Date,Description,Amount\r\n03/11/2026,Paiement - HYDRO,-1285.50\r\n09/01/2026,DEMO,1.20\r\n03/11/2026,DEMO,-0.05\r\n',
  ]);
});

rule('QuickBooks, 4 columns: credit then debit, the other cell left empty', async () => {
  const { makeFiles } = await load();
  expect(makeFiles([line(500), line(-250)], { ...QUICKBOOKS, columns: 4 })).toEqual([
    'Date,Description,Credit,Debit\r\n03/11/2026,DEMO,5.00,\r\n03/11/2026,DEMO,,2.50\r\n',
  ]);
});

rule('French QuickBooks gets French column names', async () => {
  const { makeFiles } = await load();
  expect(makeFiles([line(500)], { ...QUICKBOOKS, lang: 'fr' })[0].split('\r\n')[0]).toBe(
    'Date,Description,Montant',
  );
  expect(makeFiles([line(500)], { ...QUICKBOOKS, lang: 'fr', columns: 4 })[0].split('\r\n')[0]).toBe(
    'Date,Description,Credit,Debit',
  );
});

rule('Wave: year first, one signed amount, and card purchases as positive amounts', async () => {
  const { makeFiles } = await load();
  expect(makeFiles([line(-500)], WAVE)[0]).toBe('Date,Description,Amount\r\n2026-11-03,DEMO,-5.00\r\n');
  expect(makeFiles([line(-500, { card: true })], WAVE)[0]).toContain('2026-11-03,DEMO,5.00');
  expect(makeFiles([line(-500, { card: true })], QUICKBOOKS)[0]).toContain('03/11/2026,DEMO,-5.00');
  // Two columns are a QuickBooks layout only.
  expect(makeFiles([line(-500)], { ...WAVE, columns: 4 })[0]).toContain('Date,Description,Amount');
});

rule('signs can be reversed when a bank writes them the other way', async () => {
  const { makeFiles } = await load();
  expect(makeFiles([line(-500)], { ...QUICKBOOKS, reverse: true })[0]).toContain(',5.00');
});

rule('descriptions: accents removed, never empty, only numbers, or a formula', async () => {
  const { cleanDescription } = await load();
  const clean = (description, detail = '') => cleanDescription(line(1, { description, detail }), 'en');
  expect(clean('Épicerie  Démo', 'Reçu nº 5')).toBe('Epicerie Demo - Recu no 5');
  expect(clean('Dépôt', 'dépôt')).toBe('Depot');
  expect(clean('', '')).toBe('No description');
  expect(cleanDescription(line(1, { description: '' }), 'fr')).toBe('Sans description');
  expect(clean('000117')).toBe('No. 000117');
  expect(clean('=HYPERLINK("x")')).toBe('HYPERLINK("x")');
  expect(clean('+-@Demo')).toBe('Demo');
  expect(clean('Œuvre “A” – 5 €')).toBe('OEuvre "A" - 5 EUR');
  expect(clean('日本')).toBe('No description');
  expect(clean('a\r\nb\tc')).toBe('a b c');
  // Desjardins puts slashes around names; a slash inside a word stays.
  expect(clean('Virement Interac de /DEMO A/C /', 'Loyer 11/2026')).toBe(
    'Virement Interac de DEMO A/C - Loyer 11/2026',
  );
});

rule('a comma or a quote in a description stays in its cell', async () => {
  const { makeFiles } = await load();
  expect(makeFiles([line(1, { description: 'DEMO, "A"' })], QUICKBOOKS)[0]).toContain(
    '03/11/2026,"DEMO, ""A""",0.01',
  );
});

rule('QuickBooks files stay under 1,000 lines and 350 KB, and lose nothing', async () => {
  const { makeFiles, QUICKBOOKS_LINES, QUICKBOOKS_BYTES } = await load();
  const many = Array.from({ length: 2500 }, (_, i) => line(i + 1));
  const files = makeFiles(many, QUICKBOOKS);
  expect(files).toHaveLength(3);
  const sizes = files.map((text) => text.trimEnd().split('\r\n').length);
  expect(Math.max(...sizes)).toBeLessThanOrEqual(QUICKBOOKS_LINES);
  expect(sizes.reduce((a, b) => a + b - 1, 0)).toBe(2500);
  const cents = files.flatMap((text) =>
    text
      .trimEnd()
      .split('\r\n')
      .slice(1)
      .map((row) => Math.round(Number(row.split(',')[2]) * 100)),
  );
  expect(cents.reduce((a, b) => a + b, 0)).toBe((2500 * 2501) / 2);
  const long = makeFiles(
    Array.from({ length: 900 }, () => line(1, { description: 'x'.repeat(600) })),
    QUICKBOOKS,
  );
  expect(long.length).toBeGreaterThan(1);
  for (const text of long) expect(text.length).toBeLessThanOrEqual(QUICKBOOKS_BYTES);
  expect(makeFiles(many, WAVE)).toHaveLength(1);
});

rule("the bank's own balances prove the amounts, whichever way the file is sorted", async () => {
  const { checkBalances } = await load();
  const day = (date, cents, balance) => line(cents, { date, balance });
  const oldestFirst = [
    day('2026-11-01', 100, 1100),
    day('2026-11-02', -50, 1050),
    day('2026-11-02', 25, 1075),
    day('2026-11-03', 1, 1076),
  ];
  expect(checkBalances(oldestFirst)).toEqual({ checked: 3, wrong: 0 });
  expect(checkBalances([...oldestFirst].reverse())).toEqual({ checked: 3, wrong: 0 });
  // Desjardins: days oldest first, but the newest line of a day first.
  const [a, b, c, d] = oldestFirst;
  expect(checkBalances([a, c, b, d])).toEqual({ checked: 3, wrong: 0 });
  expect(checkBalances([a, b, d])).toEqual({ checked: 2, wrong: 1 });
  expect(checkBalances([line(1), line(2)])).toBeNull();
  expect(checkBalances([a])).toBeNull();
});

rule('dates in the future are counted: Wave refuses them', async () => {
  const { countFuture } = await load();
  expect(countFuture([line(1, { date: '2026-12-01' }), line(1, { date: '2026-12-31' })], '2026-12-22')).toBe(
    1,
  );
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

/** Clicks a download button and returns the file's name and text. */
async function save(page, button) {
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  return [download.suggestedFilename(), Buffer.concat(chunks).toString('utf8')];
}

const add = (page, content, name = 'bank.csv') =>
  page.locator('#bank-file').setInputFiles(file(name, content));

test('the example shows the files, the totals and the balance check, in both languages', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'See an example' }).click();
  await expect(page.locator('#example-note')).toBeVisible();
  await expect(page.locator('#headline')).toContainText('10');
  await expect(page.locator('#totals')).toContainText('$3,911.57');
  await expect(page.locator('#totals')).toContainText('$2,013.29');
  await expect(page.locator('#balance')).toContainText(
    '8 amounts checked against the balances your bank wrote: all agree',
  );
  await expect(page.locator('#files-list > li')).toHaveCount(2);
  await expect(page.locator('#preview-list > li')).toHaveCount(4);
  await expect(page.locator('#next-quickbooks')).toBeVisible();
  await expect(page.locator('#next-wave')).toBeHidden();
  await noOverflow(page);

  const [name, text] = await save(page, page.getByRole('button', { name: 'Download' }).first());
  expect(name).toBe('quickbooks-012345-EOP.csv');
  expect(text.split('\r\n').slice(0, 3)).toEqual([
    'Date,Description,Amount',
    '02/11/2026,Virement Interac de BOULANGERIE DEMO - Facture 1041,1149.75',
    '03/11/2026,Achat QUINCAILLERIE FICTIVE,-85.20',
  ]);

  await page.getByRole('button', { name: 'Français' }).click();
  await expect(page.locator('#balance')).toContainText(
    '8 montants vérifiés avec les soldes inscrits par votre banque : tous concordent',
  );
  await noOverflow(page);
});

test('choosing Wave changes the dates, the steps and the file', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'See an example' }).click();
  await page.getByRole('radio', { name: /^Wave/ }).check();
  await expect(page.locator('#preview-list')).toContainText('2026-11-02');
  await expect(page.locator('#next-wave')).toBeVisible();
  await expect(page.locator('#next-quickbooks')).toBeHidden();
  await expect(page.locator('#quickbooks-options')).toBeHidden();
  const [name, text] = await save(page, page.getByRole('button', { name: 'Download' }).last());
  expect(name).toBe('wave-012345-ET01.csv');
  expect(text).toContain('2026-11-30,Interet sur ET,2.32');
});

test('a French Windows-1252 file with semicolons, in four columns for a French QuickBooks', async ({
  page,
}) => {
  await page.goto(PAGE);
  await add(
    page,
    Buffer.from(
      'Date;Description;Débit;Crédit;Solde\r\n30/11/2026;Épicerie Démo;1 285,50;0,00;714,50\r\n' +
        '29/11/2026;Dépôt;0,00;2 000,00;2 000,00\r\n',
      'latin1',
    ),
  );
  await expect(page.locator('#balance')).toContainText('1 amount checked');
  await page.getByRole('button', { name: 'Français' }).click();
  await page.getByText('Options pour QuickBooks').click();
  await page.getByRole('radio', { name: /^Quatre colonnes/ }).check();
  const [name, text] = await save(page, page.getByRole('button', { name: 'Télécharger' }));
  expect(name).toBe('quickbooks.csv');
  expect(text).toBe(
    'Date,Description,Credit,Debit\r\n30/11/2026,Epicerie Demo,,1285.50\r\n29/11/2026,Depot,2000.00,\r\n',
  );
});

test('dates that can be read two ways ask the person before anything else', async ({ page }) => {
  await page.goto(PAGE);
  await add(page, 'Date,Description,Amount\n03/04/2026,A,10\n05/06/2026,B,-20\n');
  await expect(page.locator('#date-question')).toBeVisible();
  await expect(page.locator('#date-question')).toContainText('03/04/2026');
  await expect(page.locator('#preview-list')).toContainText('04/03/2026');
  await page.getByRole('radio', { name: /^Day first/ }).check();
  await expect(page.locator('#preview-list')).toContainText('03/04/2026');
  await add(page, 'Date,Description,Amount\n25/04/2026,A,10\n');
  await expect(page.locator('#date-question')).toBeHidden();
});

test('a balance that does not follow brings a warning with what to do', async ({ page }) => {
  await page.goto(PAGE);
  await add(page, '10/02/2026,A,5.00,,95.00\n10/14/2026,B,,5.00,100.00\n10/15/2026,C,,1.00,999.00\n');
  await expect(page.locator('#warning')).toContainText('1 place');
  await expect(page.locator('#balance')).toBeHidden();
  await add(page, 'Date,Description,Amount\n2026-10-14,A,5\n');
  await expect(page.locator('#warning')).toBeHidden();
  await expect(page.locator('#balance')).toContainText('no balance column');
});

test('a long file is cut into parts QuickBooks accepts, one part for Wave', async ({ page }) => {
  await page.goto(PAGE);
  const rows = Array.from({ length: 1500 }, (_, i) => `2026-10-14,Line ${i},${i + 1}.01`);
  await add(page, `Date,Description,Amount\n${rows.join('\n')}\n`);
  await expect(page.locator('#files-list > li')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /Download/ })).toHaveCount(2);
  const [name] = await save(page, page.getByRole('button', { name: 'Download part 2' }));
  expect(name).toBe('quickbooks-part-2.csv');
  await page.getByRole('radio', { name: /^Wave/ }).check();
  await expect(page.getByRole('button', { name: /Download/ })).toHaveCount(1);
});

test('signs can be reversed, and lines without an amount are counted', async ({ page }) => {
  await page.goto(PAGE);
  await add(page, 'Date,Description,Amount\n2026-10-14,A,5\n2026-10-14,B,0.00\n2026-10-15,C,\n');
  await expect(page.locator('#bank-status')).toContainText('1 transaction read');
  await expect(page.locator('#bank-status')).toContainText('2 lines without a date or an amount left out');
  await page.getByText('Something looks wrong?').click();
  await page.getByLabel('Reverse the signs').check();
  await expect(page.locator('#preview-list')).toContainText('-5.00');
});

test('hostile text stays text, and never becomes a formula', async ({ page }) => {
  await page.goto(PAGE);
  await add(
    page,
    'Date,Description,Amount\n2026-10-14,"<img src=x onerror=alert(1)>",5\n2026-10-14,"=cmd|\' /C calc\'!A0",6\n',
  );
  await expect(page.locator('#preview-list')).toContainText('<img src=x onerror=alert(1)>');
  await expect(page.locator('#results img')).toHaveCount(0);
  const [, text] = await save(page, page.getByRole('button', { name: 'Download' }));
  expect(text).toContain("14/10/2026,cmd|' C calc'!A0,6.00");
});

test('Excel files and pasted rows are read; other files say what is wrong', async ({ page }) => {
  await page.goto(PAGE);
  const book = xlsx({
    Sheet1: [
      ['Date', 'Libellé', 'Retraits', 'Dépôts'],
      [{ date: 46327 }, 'Démo', 12.5, null],
    ],
  });
  await add(page, book, 'banque.xlsx');
  await expect(page.locator('#preview-list')).toContainText('01/11/2026');
  await expect(page.locator('#preview-list')).toContainText('-12.50');
  await add(page, 'Name,Phone\nDemo,555\n');
  await expect(page.locator('#bank-status')).toContainText('date, a description and an amount');
  await expect(page.locator('#results')).toBeHidden();
  await add(page, '%PDF-1.7 whatever');
  await expect(page.locator('#bank-status')).toContainText('PDF');
  await page.getByText('Or paste the rows').click();
  await page.locator('#bank-paste').fill('Date\tDescription\tAmount\n2026-10-14\tA\t5');
  await page.getByRole('button', { name: 'Use these rows' }).click();
  await expect(page.locator('#bank-status')).toContainText('Pasted rows: 1 transaction read');
});
