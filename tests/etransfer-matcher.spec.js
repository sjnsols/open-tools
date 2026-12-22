const { test, expect } = require('./fixtures');
const { test: rule } = require('@playwright/test');
const { xlsx } = require('./xlsx-file');

const PAGE = '/etransfer-matcher/';

// ---- Rules: pure functions, no browser needed. All names and amounts are made up. ----

const load = async () => ({
  ...(await import('../site/shared/csv.js')),
  ...(await import('../site/shared/bank-file.js')),
  ...(await import('../site/etransfer-matcher/interac.js')),
  ...(await import('../site/etransfer-matcher/open-invoices.js')),
  ...(await import('../site/etransfer-matcher/pairing.js')),
});

/** A transfer received, as the matcher sees it. */
const transfer = (sender, dollars, extra = {}) => ({
  date: '2026-11-10',
  sender,
  message: '',
  cents: Math.round(dollars * 100),
  ...extra,
});
/** An open invoice. */
const invoice = (number, customer, dollars, date = '2026-10-01') => ({
  number,
  customer,
  cents: Math.round(dollars * 100),
  date,
});
/** [certainty, invoice numbers] for each transfer. */
const outcome = (pairs) => pairs.map((p) => [p.certainty, p.lines.map((l) => l.invoice.number)]);

rule('the sender is read from the wordings Canadian banks use', async () => {
  const { senderOf } = await load();
  const read = (description, detail = '') => senderOf({ description, detail, cents: 100 });
  expect(read('Virement Interac de /MARIE EXEMPLE /', 'Facture 1042')).toEqual({
    sender: 'MARIE EXEMPLE',
    message: 'Facture 1042',
  });
  expect(read('Virement Interac de: DEMO EXEMPLE').sender).toBe('DEMO EXEMPLE');
  expect(read('VIREMENT INTERAC REÇU GARAGE EXEMPLE').sender).toBe('GARAGE EXEMPLE');
  expect(read('Interac e-Transfer from /JANE EXAMPLE /').sender).toBe('JANE EXAMPLE');
  expect(read('INTERAC e-Transfer From: Jane Example').sender).toBe('Jane Example');
  expect(read('e-Transfer received', 'JANE EXAMPLE')).toEqual({ sender: 'JANE EXAMPLE', message: '' });
  expect(read('e-Transfer - Autodeposit JANE EXAMPLE C1A2B3C4D5E6').sender).toBe('JANE EXAMPLE');
  expect(read('E-TFR JANE EXAMPLE').sender).toBe('JANE EXAMPLE');
  expect(read('Deposit', 'INTERAC E-TRANSFER JANE EXAMPLE').sender).toBe('JANE EXAMPLE');
  expect(read('INTERNET BANKING E-TRANSFER 105512345678 JANE EXAMPLE').sender).toBe('JANE EXAMPLE');
  expect(read("Virement Interac de /L'ATELIER D'EXEMPLE INC. /").sender).toBe("L'ATELIER D'EXEMPLE INC.");
});

rule(
  'a transfer without a name is kept, other deposits and money sent are not transfers received',
  async () => {
    const { senderOf } = await load();
    const read = (description, detail = '', cents = 100) => senderOf({ description, detail, cents });
    expect(read('INTERAC E-TRANSFER')).toEqual({ sender: '', message: '' });
    expect(read('INTERAC e-Transfer 105512345678').sender).toBe('');
    expect(read('PAYROLL DEPOSIT', 'ACME')).toBeNull();
    expect(read('Virement Interac à /PERSONNE /', '', -100)).toBeNull();
    expect(read('Annulation - Virement Interac à /PERSONNE /')).toBeNull();
    expect(read('Interac e-Transfer cancelled')).toBeNull();
    expect(read('INTERAC PURCHASE - GROCER')).toBeNull();
  },
);

rule('one transfer, one invoice: same customer and same amount', async () => {
  const { pair } = await load();
  const pairs = pair(
    [transfer('GARAGE EXEMPLE', 460.5)],
    [invoice('1001', 'Garage Exemple inc.', 460.5), invoice('1002', 'Autre Client', 460.5)],
  );
  expect(outcome(pairs)).toEqual([['match', ['1001']]]);
  expect(pairs[0].reason).toBe('name-amount');
});

rule('one transfer for several invoices, to the cent', async () => {
  const { pair } = await load();
  const open = [
    invoice('1', 'Boulangerie Démo', 114.98),
    invoice('2', 'Boulangerie Démo', 229.95),
    invoice('3', 'Boulangerie Démo', 57.49),
    invoice('4', 'Garage Exemple', 172.47),
  ];
  const pairs = pair([transfer('BOULANGERIE DEMO', 172.47)], open);
  expect(outcome(pairs)).toEqual([['match', ['1', '3']]]);
  expect(pairs[0].reason).toBe('name-sum');
  expect(pairs[0].lines.reduce((sum, l) => sum + l.cents, 0)).toBe(17247);
  // One cent off is not a match.
  expect(outcome(pair([transfer('BOULANGERIE DEMO', 172.48)], open))[0][0]).not.toBe('match');
});

rule('several ways to reach the amount: shown as one to check, oldest invoices first', async () => {
  const { pair } = await load();
  const pairs = pair(
    [transfer('Demo Client', 100)],
    [
      invoice('30', 'Demo Client', 100, '2026-10-30'),
      invoice('10', 'Demo Client', 100, '2026-10-10'),
      invoice('20', 'Demo Client', 50, '2026-10-20'),
    ],
  );
  expect(outcome(pairs)).toEqual([['check', ['10']]]);
  expect(pairs[0].reason).toBe('several-ways');
});

rule('a sum that needs an invoice dated after the transfer is one to check', async () => {
  const { pair } = await load();
  // A monthly contract: the transfer pays November's invoice, already marked as paid, not December's.
  const pairs = pair(
    [
      transfer('Demo Client', 459),
      transfer('Exemple inc.', 300),
      transfer('Someone', 80, { message: 'Invoice 1077' }),
    ],
    [
      invoice('1071', 'Demo Client', 459, '2026-12-01'),
      invoice('1072', 'Exemple inc.', 100, '2026-10-01'),
      invoice('1073', 'Exemple inc.', 200, '2026-11-11'),
      invoice('1074', 'Exemple inc.', 999, '2026-10-01'),
      invoice('1077', 'Test ltée', 80, '2026-12-01'),
    ],
  );
  expect(outcome(pairs)).toEqual([
    ['check', ['1071']],
    ['check', ['1072', '1073']],
    ['match', ['1077']],
  ]);
  expect(pairs[0].reason).toBe('later');
  // The same day, or a list without dates, stays sure.
  const same = pair(
    [transfer('Demo Client', 459), transfer('Exemple inc.', 300)],
    [invoice('1', 'Demo Client', 459, '2026-11-10'), invoice('2', 'Exemple inc.', 300, '')],
  );
  expect(outcome(same)).toEqual([
    ['match', ['1']],
    ['match', ['2']],
  ]);
});

rule("TD's code is not a name, and the reason says the bank gives none", async () => {
  const { senderOf, pair } = await load();
  expect(senderOf({ description: 'E-TRANSFER ***gpj', detail: '', cents: 100 }).sender).toBe('');
  expect(senderOf({ description: 'E-TRANSFER ***Ab3 JANE EXAMPLE', detail: '', cents: 100 }).sender).toBe(
    'JANE EXAMPLE',
  );
  const pairs = pair(
    [transfer('', 50), transfer('', 75), transfer('', 12)],
    [invoice('1', 'Demo', 50), invoice('2', 'Test', 75), invoice('3', 'Exemple', 75)],
  );
  expect(outcome(pairs)).toEqual([
    ['check', ['1']],
    ['none', []],
    ['none', []],
  ]);
  expect(pairs.map((p) => p.reason)).toEqual(['amount-no-name', 'no-name-several', 'nothing']);
});

rule('an invoice number in the message wins over names and amounts', async () => {
  const { pair } = await load();
  const open = [
    invoice('F-1042', 'Gestion Exemple inc.', 300),
    invoice('F-1043', 'Gestion Exemple inc.', 200),
    invoice('F-1050', 'Autre Client', 500),
  ];
  const both = pair([transfer('PAUL TEST', 500, { message: 'Factures 1042 et 1043' })], open);
  expect(outcome(both)).toEqual([['match', ['F-1042', 'F-1043']]]);
  expect(both[0].reason).toBe('number');
  const short = pair([transfer('PAUL TEST', 120, { message: 'F-1042 acompte' })], open);
  expect(outcome(short)).toEqual([['check', ['F-1042']]]);
  expect(short[0].reason).toBe('part');
  expect(short[0].lines[0].cents).toBe(12000);
});

rule('each invoice is paid once: a second equal transfer is not matched to it', async () => {
  const { pair } = await load();
  const pairs = pair(
    [transfer('Demo Client', 80), transfer('Demo Client', 80, { date: '2026-11-12' })],
    [invoice('7', 'Demo Client', 80)],
  );
  expect(outcome(pairs)).toEqual([
    ['match', ['7']],
    ['none', []],
  ]);
});

rule('a sure match is settled before a guess can take its invoice', async () => {
  const { pair } = await load();
  const pairs = pair(
    [transfer('', 80), transfer('Demo Client', 80, { date: '2026-11-12' })],
    [invoice('7', 'Demo Client', 80)],
  );
  expect(outcome(pairs)).toEqual([
    ['none', []],
    ['match', ['7']],
  ]);
});

rule('part payments: the rest stays open and the next transfer can finish it', async () => {
  const { pair } = await load();
  const pairs = pair(
    [transfer('Demo Client', 400), transfer('Demo Client', 600, { date: '2026-11-20' })],
    [invoice('7', 'Demo Client', 1000)],
  );
  expect(outcome(pairs)).toEqual([
    ['check', ['7']],
    ['check', ['7']],
  ]);
  expect(pairs.map((p) => [p.reason, p.lines[0].cents, p.lines[0].left])).toEqual([
    ['part', 40000, 60000],
    ['rest', 60000, 0],
  ]);
});

rule('another name with the only invoice at that amount is a suggestion, never a match', async () => {
  const { pair } = await load();
  const open = [
    invoice('7', 'Gestion Exemple inc.', 512.34),
    invoice('8', 'Autre', 80),
    invoice('9', 'Encore', 80),
  ];
  expect(outcome(pair([transfer('MARIE TEST', 512.34)], open))).toEqual([['check', ['7']]]);
  expect(pair([transfer('MARIE TEST', 512.34)], open)[0].reason).toBe('amount-only');
  // Two invoices at that amount: nothing to choose on.
  expect(outcome(pair([transfer('MARIE TEST', 80)], open))).toEqual([['none', []]]);
});

rule(
  'a customer with many open invoices is searched without freezing, and never guessed as sure',
  async () => {
    const { pair } = await load();
    const open = Array.from({ length: 200 }, (_, i) => invoice(String(i + 1), 'Demo Client', 10 + i * 0.37));
    const started = Date.now();
    const [found] = pair([transfer('Demo Client', 4321.99)], open);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(found.certainty).not.toBe('match');
  },
);

rule('open invoices: QuickBooks aging detail, with titles, groups, payments and credits', async () => {
  const { parseRecords, readOpenInvoices } = await load();
  const text = [
    'Entreprise Exemple,,,,,,,',
    'A/R Aging Detail Report,,,,,,,',
    '"As of Nov 30, 2026",,,,,,,',
    ',Date,Transaction type,Num,Customer,Due date,Amount,Open balance',
    '1 - 30 days past due,,,,,,,',
    ',10/01/2026,Invoice,1001,Garage Exemple inc.,10/31/2026,"1,460.50","460.50"',
    ',10/05/2026,Payment,,Garage Exemple inc.,10/05/2026,-50.00,-50.00',
    ',10/06/2026,Credit Memo,CM-1,Demo,10/06/2026,-20.00,-20.00',
    'Total for 1 - 30 days past due,,,,,,"1,390.50","$390.50"',
    'TOTAL,,,,,,"1,390.50","$390.50"',
  ].join('\n');
  const list = readOpenInvoices(parseRecords(text).records);
  expect(list.invoices).toEqual([
    { number: '1001', customer: 'Garage Exemple inc.', cents: 46050, date: '2026-10-01' },
  ]);
  expect(list.notInvoices).toBe(2);
});

rule('open invoices: customers as group headings, French headers, and paid lines left out', async () => {
  const { parseRecords, readOpenInvoices } = await load();
  const grouped = readOpenInvoices(
    parseRecords(
      ',Date,Type,N°,Échéance,Solde impayé\nBoulangerie Démo,,,,,\n,2026-10-01,Facture,55,2026-10-31,"114,98"\n' +
        'Total pour Boulangerie Démo,,,,,"114,98"\nTotal Exemple,,,,,\n,2026-10-02,Facture,56,2026-10-31,"10,00"\n',
    ).records,
  );
  expect(grouped.invoices.map((i) => [i.number, i.customer, i.cents])).toEqual([
    ['55', 'Boulangerie Démo', 11498],
    ['56', 'Total Exemple', 1000],
  ]);
  const flat = readOpenInvoices(
    parseRecords(
      'Facture;Client;Total;Solde\nF-1;Démo;100,00;0,00\nF-2;Démo;1 200,00;200,00\nF-3;Démo;5,00;abc\n',
    ).records,
  );
  expect(flat.invoices.map((i) => [i.number, i.cents])).toEqual([['F-2', 20000]]);
  expect([flat.paid, flat.unreadable]).toEqual([1, 1]);
});

rule('a list without a customer or an amount is refused with a reason', async () => {
  const { parseRecords, readOpenInvoices } = await load();
  const read = (text) => () => readOpenInvoices(parseRecords(text).records);
  expect(read('Name;Phone\nA;5\n')).toThrow('no-invoice-columns');
  expect(read('Invoice,Customer,Balance\n')).toThrow('empty');
});

rule('a number in the message that fits nothing never beats the right customer and amount', async () => {
  const { pair } = await load();
  const pairs = pair(
    [transfer('Demo Client', 80, { message: 'Entretien 2026' })],
    [invoice('2026', 'Autre Client', 300), invoice('7', 'Demo Client', 80)],
  );
  expect(outcome(pairs)).toEqual([['match', ['7']]]);
});

rule('a cancelled transfer is left out wherever the bank writes it', async () => {
  const { senderOf } = await load();
  expect(senderOf({ description: 'Deposit', detail: 'INTERAC E-TRANSFER CANCELLED', cents: 100 })).toBeNull();
});

rule('a busy year is paired in seconds', async () => {
  const { pair } = await load();
  const names = Array.from(
    { length: 800 },
    (_, i) => `Client Numero${String.fromCharCode(97 + (i % 26))}${i} Exemple`,
  );
  const open = Array.from({ length: 2000 }, (_, i) => invoice(String(5000 + i), names[i % 800], 10 + i));
  const received = Array.from({ length: 1200 }, (_, i) => transfer(names[i % 800].toUpperCase(), 10 + i));
  const started = Date.now();
  const pairs = pair(received, open);
  expect(Date.now() - started).toBeLessThan(15_000);
  expect(pairs.filter((p) => p.certainty === 'match')).toHaveLength(1200);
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

/** @param {import('@playwright/test').Download} download */
async function textOf(download) {
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

const INVOICES =
  'Num,Customer,Date,Open balance\n501,Garage Exemple inc.,2026-10-01,114.98\n502,Café Démo,2026-10-02,57.49\n';
const bankRow = (day, words, moneyIn, message = '') =>
  `Caisse,012345,EOP,2026/11/${day},00001,${words},,,${moneyIn},,,,,,100.00,${message}\n`;

test('the example shows sure matches, ones to check, and what is left, in both languages', async ({
  page,
}) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'See an example' }).click();
  await expect(page.locator('#example-note')).toBeVisible();
  await expect(page.locator('#headline')).toContainText('$3,334.28');
  await expect(page.locator('#summary')).toContainText('5 of 9 e-Transfers');
  await expect(page.locator('#ready-list > li')).toHaveCount(5);
  await expect(page.locator('#check-list > li')).toHaveCount(3);
  await expect(page.locator('#none-table tbody tr')).toHaveCount(1);
  const bakery = page.locator('#ready-list > li', { hasText: 'BOULANGERIE DEMO' });
  await expect(bakery.locator('.pays li')).toHaveCount(3);
  await expect(bakery).toContainText('$344.93');
  // The three parts of the bar add up to every transfer received.
  await expect(page.locator('#legend')).toContainText(/\$1,247\.34.* to check \(3\)/);
  await expect(page.locator('#legend')).toContainText('$75.00');
  await noOverflow(page);

  await page.getByRole('button', { name: 'Français' }).click();
  await expect(page.locator('#headline')).toContainText(/3\s334,28\s\$/);
  await expect(page.locator('#summary')).toContainText('5 virements sur 9');
  await noOverflow(page);
  await page.getByRole('button', { name: "L'effacer et utiliser mes fichiers" }).click();
  await expect(page.locator('#results')).toBeHidden();
});

test('a Windows-1252 bank file and an Excel report give a list to download', async ({ page }) => {
  await page.goto(PAGE);
  const bank = Buffer.from(
    bankRow('03', 'Virement Interac de /CAFÉ DÉMO /', '57.49') + bankRow('04', 'Paie /ACME', '900.00'),
    'latin1',
  );
  await page.locator('#bank-file').setInputFiles(file('releve.csv', bank));
  await expect(page.locator('#bank-status')).toContainText('1 e-Transfer received');
  await expect(page.locator('#next')).toContainText('Now add your unpaid invoices');
  const report = xlsx({
    Sheet1: [
      ['Entreprise Exemple'],
      ['A/R Aging Detail'],
      [null, 'Date', 'Transaction type', 'Num', 'Customer', 'Open balance'],
      ['Current'],
      [null, '10/02/2026', 'Invoice', 502, 'Café Démo', 57.49],
      ['Total for Current', null, null, null, null, 57.49],
      ['TOTAL', null, null, null, null, 57.49],
    ],
  });
  await page.locator('#invoices-file').setInputFiles(file('ar.xlsx', report));
  await expect(page.locator('#summary')).toContainText('1 of 1 e-Transfer');
  await expect(page.locator('#ready-list')).toContainText('CAFÉ DÉMO');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download the list (CSV)' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('e-transfers-and-invoices.csv');
  expect(await textOf(download)).toBe(
    '\uFEFFDate,Sender,Message,Transfer,Result,Invoice,Customer,Paid on invoice,Left on invoice,Why\r\n' +
      '2026-11-03,CAFÉ DÉMO,,57.49,Ready,502,Café Démo,57.49,0.00,Same customer and same amount.\r\n',
  );
});

test('hostile names stay text on the page and in the download', async ({ page }) => {
  await page.goto(PAGE);
  await page
    .locator('#bank-file')
    .setInputFiles(
      file(
        'bank.csv',
        'Date,Description,Amount\n2026-11-01,"INTERAC e-Transfer From: <img src=x onerror=alert(1)>",5\n' +
          '2026-11-02,"INTERAC e-Transfer From: =HYPERLINK(""http://example.com"")",6\n',
      ),
    );
  await page
    .locator('#invoices-file')
    .setInputFiles(file('inv.csv', 'Invoice,Customer,Balance\n=1+1,@Demo,6\n'));
  await expect(page.locator('#none-table')).toContainText('<img src=x onerror=alert(1)>');
  await expect(page.locator('#results img')).toHaveCount(0);
  await page.getByRole('button', { name: 'Français' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Télécharger la liste (CSV)' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('virements-et-factures.csv');
  const text = await textOf(download);
  expect(text).toContain(`"'=HYPERLINK(""http://example.com"")"`);
  expect(text).toContain(";'=1+1;'@Demo;6,00;0,00;");
});

test('files with nothing to match say what is wrong and what to do', async ({ page }) => {
  await page.goto(PAGE);
  const bank = page.locator('#bank-status');
  const add = (content) => page.locator('#bank-file').setInputFiles(file('bank.csv', content));
  await add('');
  await expect(bank).toContainText('No data rows');
  await add('%PDF-1.7\n"');
  await expect(bank).toContainText('This is a PDF');
  await add('Name,Phone\nDemo,555\n');
  await expect(bank).toContainText('date, a description and an amount');
  await add('Date,Description,Amount\n2026-11-01,PAYROLL,5\n');
  await expect(bank).toContainText('No e-Transfer received');
  await add('Date,Description,Amount\n2026-11-01,"INTERAC e-Transfer,5\n');
  await expect(bank).toContainText('quotation mark');
  const invoices = page.locator('#invoices-status');
  await page
    .locator('#invoices-file')
    .setInputFiles(file('x.csv', 'Customer,Current,1 - 30,Total\nDemo,5,0,5\n'));
  await expect(invoices).toContainText('one row per invoice');
  await expect(page.locator('#results')).toBeHidden();
  await noOverflow(page);
});

test('the amount column can be changed, and other periods bring a warning', async ({ page }) => {
  await page.goto(PAGE);
  await page
    .locator('#bank-file')
    .setInputFiles(file('b.csv', bankRow('03', 'Virement Interac de /GARAGE EXEMPLE /', '100.00')));
  await page
    .locator('#invoices-file')
    .setInputFiles(file('i.csv', 'Invoice,Customer,Subtotal,Balance\n1,Garage Exemple,100.00,114.98\n'));
  await expect(page.locator('#check-list > li')).toHaveCount(1);
  await expect(page.locator('#warning')).toBeVisible();
  await page.getByText('Change', { exact: true }).click();
  await page.getByLabel('Amount still owed').selectOption('Subtotal');
  await expect(page.locator('#ready-list > li')).toHaveCount(1);
  await expect(page.locator('#warning')).toBeHidden();
});

test('dates that can be read two ways are said out loud', async ({ page }) => {
  await page.goto(PAGE);
  const content = 'Date,Description,Amount\n03/04/2026,INTERAC e-Transfer From: DEMO,5\n';
  await page.locator('#bank-file').setInputFiles(file('bank.csv', content));
  await expect(page.locator('#bank-status')).toContainText('dates read as month/day');
});

test('pasted rows work, and real files replace the example', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'See an example' }).click();
  await expect(page.locator('#results')).toBeVisible();
  const source = page.locator('.source').last();
  await source.getByText('Or paste the rows').click();
  await source.getByRole('textbox').fill(INVOICES.replaceAll(',', '\t'));
  await source.getByRole('button', { name: 'Use these rows' }).click();
  await expect(page.locator('#invoices-status')).toContainText('Pasted rows: 2 unpaid invoices');
  await expect(page.locator('#bank-status')).toBeEmpty();
  await expect(page.locator('#results')).toBeHidden();
});

test('a bank file without names says so instead of blaming the invoices', async ({ page }) => {
  await page.goto(PAGE);
  const names = { name: 'td.csv', mimeType: 'text/csv' };
  const bank = '11/02/2026,E-TRANSFER ***gpj,,75.00,100.00\n11/03/2026,E-TRANSFER ***k94,,75.00,175.00\n';
  await page.setInputFiles('#bank-file', { ...names, buffer: Buffer.from(bank) });
  const open = 'Num,Customer,Date,Open balance\n1,Demo,2026-10-01,75.00\n2,Test,2026-10-02,75.00\n';
  await page.setInputFiles('#invoices-file', { ...names, name: 'open.csv', buffer: Buffer.from(open) });
  await expect(page.locator('#warning')).toBeHidden();
  await expect(page.locator('#no-names')).toBeVisible();
  await expect(page.locator('#none-table')).not.toContainText('gpj');
});
