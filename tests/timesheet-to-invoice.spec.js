const { test, expect } = require('./fixtures');
const { test: rule } = require('@playwright/test');
const { xlsx } = require('./xlsx-file');

const PAGE = '/timesheet-to-invoice/';

// ---- Rules: pure functions, no browser needed. All names and amounts are made up. ----

async function load() {
  return {
    ...(await import('../site/shared/csv.js')),
    ...(await import('../site/timesheet-to-invoice/hours.js')),
    ...(await import('../site/timesheet-to-invoice/timesheet.js')),
    ...(await import('../site/timesheet-to-invoice/taxes.js')),
    ...(await import('../site/timesheet-to-invoice/invoices.js')),
    ...(await import('../site/timesheet-to-invoice/export.js')),
  };
}

const entry = (customer, person, hours, extra = {}) => ({
  date: '2026-11-03',
  customer,
  person,
  job: '',
  task: '',
  minutes: Math.round(hours * 60),
  rateCents: null,
  cents: null,
  ...extra,
});
const SETTINGS = {
  rates: new Map([
    ['', 8000],
    ['Marie', 9500],
  ]),
  perJob: false,
  lines: 'person',
  region: 'QC',
  firstNumber: '1001',
  date: '2026-11-30',
  days: 30,
  item: 'Main-d’œuvre',
};

rule('hours, the ways people write them', async () => {
  const { readMinutes } = await load();
  expect(
    ['7.5', '7,5', '7:30', '7h30', '7 h 30', '7h', '7 hrs', '450 min', '0.25', '1 h 5 min'].map(readMinutes),
  ).toEqual([450, 450, 450, 450, 450, 420, 420, 450, 15, 65]);
  expect(['', 'x', '-2', '7:75', '25h61'].map(readMinutes)).toEqual([null, null, null, null, null]);
  expect(readMinutes('1.3333')).toBe(80);
});

rule('GST and QST: Revenu Québec rounding, on the whole invoice, exact to the cent', async () => {
  const { taxesOn } = await load();
  const qc = (cents) => taxesOn(cents, 'QC').map((tax) => tax.cents);
  expect(qc(10000)).toEqual([500, 998]); // 9.975 rounds up from half a cent
  expect(qc(100)).toEqual([5, 10]);
  expect(qc(10)).toEqual([1, 1]); // 0.5 cent rounds up
  expect(qc(9)).toEqual([0, 1]); // 0.45 cent doesn't
  expect(qc(20000)).toEqual([1000, 1995]);
  expect(qc(123456789)).toEqual([6172839, 12314815]);
  expect(qc(0)).toEqual([0, 0]);
  expect(taxesOn(10000, 'QC').map((t) => t.name)).toEqual([
    ['GST (5%)', 'TPS (5 %)'],
    ['QST (9.975%)', 'TVQ (9,975 %)'],
  ]);
});

rule('the tax sum matches a slow exact calculation for every amount up to 200 dollars', async () => {
  const { taxesOn } = await load();
  for (let cents = 0; cents <= 20000; cents += 1) {
    const [gst, qst] = taxesOn(cents, 'QC').map((tax) => tax.cents);
    const exact = (/** @type {bigint} */ rate) => Number((BigInt(cents) * rate * 2n + 100000n) / 200000n);
    if (gst !== exact(5000n) || qst !== exact(9975n)) throw new Error(`wrong at ${cents}`);
  }
});

rule('other provinces: HST as one tax, GST alone, or no tax at all', async () => {
  const { taxesOn } = await load();
  const cents = (region) => taxesOn(10000, region).map((tax) => tax.cents);
  expect([cents('ON'), cents('NS'), cents('NB'), cents('AB'), cents('none')]).toEqual([
    [1300],
    [1400],
    [1500],
    [500],
    [],
  ]);
});

rule('a time sheet is read in English or French, with what is left out counted', async () => {
  const { parseRecords, readTimesheet } = await load();
  const sheet = readTimesheet(
    parseRecords(
      'Semaine du 2 novembre;;;;;\nDate;Employé;Client;Projet;Heures;Facturable;Description\n' +
        '03/11/2026;Marie;Garage Exemple;Toit;7,5;Oui;Pose\n14/11/2026;Paul;Garage Exemple;Toit;8:00;Non;Garantie\n' +
        '14/11/2026;Paul;;Toit;2;Oui;\n14/11/2026;Paul;Démo;;;Oui;\n;Total;;;17,5;;\n',
    ).records,
  );
  expect(sheet.entries.map((e) => [e.date, e.person, e.customer, e.job, e.minutes, e.task])).toEqual([
    ['2026-11-03', 'Marie', 'Garage Exemple', 'Toit', 450, 'Pose'],
  ]);
  expect([sheet.notBillable, sheet.noCustomer, sheet.unreadable]).toEqual([1, 1, 1]);
});

rule('rates and amounts in the sheet are used; Excel times are turned into hours', async () => {
  const { parseRecords, readTimesheet } = await load();
  const read = (text) => readTimesheet(parseRecords(text).records);
  expect(
    read('Customer,Hours,Rate,Amount\nDemo,2,"$85.50",\nDemo,,,120.00\n').entries.map((e) => [
      e.minutes,
      e.rateCents,
      e.cents,
    ]),
  ).toEqual([
    [120, 8550, null],
    [0, null, 12000],
  ]);
  const excel = read('Customer,Hours\nDemo,0.3125\nDemo,0.166666666666667\n');
  expect(excel.excelTimes).toBe(true);
  expect(excel.entries.map((e) => e.minutes)).toEqual([450, 240]);
  expect(read('Customer,Hours\nDemo,0.25\nDemo,0.5\n').excelTimes).toBe(false);
});

rule('one invoice per customer, one line per person, amounts that multiply', async () => {
  const { buildInvoices } = await load();
  const { invoices, noRate } = buildInvoices(
    [
      entry('Garage Exemple', 'Marie', 7.5),
      entry('Garage Exemple', 'Paul', 8),
      entry('GARAGE EXEMPLE ', 'Marie', 0.25, { date: '2026-11-05' }),
      entry('Démo', 'Paul', 1.3333),
    ],
    SETTINGS,
  );
  expect(noRate).toEqual([]);
  expect(invoices.map((i) => [i.number, i.customer, i.subtotal])).toEqual([
    ['1001', 'Garage Exemple', 137625],
    ['1002', 'Démo', 10640],
  ]);
  const [first, second] = invoices;
  expect(first.lines.map((l) => [l.description, l.quantity, l.rateCents, l.cents])).toEqual([
    ['Marie, 2026-11-03 – 2026-11-05', 775, 9500, 73625],
    ['Paul, 2026-11-03', 800, 8000, 64000],
  ]);
  // 1 h 20 is written 1.33, so 1.33 × 80 is what the invoice says and adds up to.
  expect(second.lines[0]).toMatchObject({ quantity: 133, cents: 10640 });
  expect(first.taxes.map((t) => t.cents)).toEqual([6881, 13728]);
  expect(first.total).toBe(137625 + 6881 + 13728);
  expect([first.date, first.due]).toEqual(['2026-11-30', '2026-12-30']);
});

rule('lines per day or per job, an invoice per job, and materials as they are', async () => {
  const { buildInvoices } = await load();
  const entries = [
    entry('Démo', 'Marie', 2, { job: 'Toit', task: 'Pose' }),
    entry('Démo', 'Marie', 3, { job: 'Toit', date: '2026-11-04' }),
    entry('Démo', 'Paul', 1, { job: 'Mur' }),
    entry('Démo', '', 0, { job: 'Mur', task: 'Vis', cents: 1234 }),
  ];
  const lines = (settings) =>
    buildInvoices(entries, { ...SETTINGS, ...settings }).invoices.map((i) =>
      i.lines.map((l) => l.description),
    );
  expect(lines({ lines: 'day' })).toEqual([
    ['2026-11-03, Marie, Toit, Pose', '2026-11-04, Marie, Toit', '2026-11-03, Paul, Mur', 'Mur, Vis'],
  ]);
  expect(lines({ lines: 'job' })[0]).toEqual([
    'Toit, 2026-11-03 – 2026-11-04',
    'Mur, 2026-11-03',
    'Mur, Vis',
  ]);
  expect(buildInvoices(entries, { ...SETTINGS, perJob: true }).invoices).toHaveLength(2);
});

rule('different rates are never averaged, and people without a rate are named', async () => {
  const { buildInvoices } = await load();
  const mixed = buildInvoices([entry('Démo', 'Marie', 1, { rateCents: 5000 }), entry('Démo', 'Marie', 1)], {
    ...SETTINGS,
    lines: 'job',
  });
  expect(mixed.invoices[0].lines.map((l) => l.rateCents)).toEqual([5000, 9500]);
  const missing = buildInvoices([entry('Démo', 'Paul', 1), entry('Démo', 'Marie', 1)], {
    ...SETTINGS,
    rates: new Map([['Marie', 9500]]),
  });
  expect(missing.noRate).toEqual(['Paul']);
  expect(missing.invoices[0].lines).toHaveLength(1);
});

rule('invoice numbers go on from the first, keeping letters and zeros', async () => {
  const { numberAfter } = await load();
  expect([
    numberAfter('1001', 1),
    numberAfter('F-0099', 1),
    numberAfter('2026-A', 2),
    numberAfter('', 0),
  ]).toEqual(['1002', 'F-0100', '2026-A-3', '1']);
});

rule('QuickBooks file: the 16 columns of its Canadian sample, day first, amounts that add up', async () => {
  const { buildInvoices, quickBooksFiles } = await load();
  const { invoices } = buildInvoices([entry('Démo, inc.', 'Marie', 7.5)], SETTINGS);
  expect(quickBooksFiles(invoices, SETTINGS)).toEqual([
    [
      '\uFEFF*InvoiceNo,*Customer,*InvoiceDate,*DueDate,Terms,Location,Memo,Item(Product/Service),ItemDescription,ItemQuantity,ItemRate,*ItemAmount,*ItemTaxCode,ItemTaxAmount,Currency,Note to customer',
      '1001,"Démo, inc.",30/11/2026,30/12/2026,,,,Main-d’œuvre,"Marie, 2026-11-03",7.50,95.00,712.50,GST/QST QC,,,',
      '',
    ].join('\r\n'),
  ]);
});

rule('QuickBooks limits: 100 invoices and 1,000 rows per file, no invoice cut in two', async () => {
  const { buildInvoices, quickBooksFiles } = await load();
  const many = Array.from({ length: 250 }, (_, i) => entry(`Client ${i}`, 'Marie', 1));
  expect(quickBooksFiles(buildInvoices(many, SETTINGS).invoices, SETTINGS)).toHaveLength(3);
  const long = Array.from({ length: 1600 }, (_, i) =>
    entry(`Client ${i % 4}`, 'Marie', 1, { task: `Task ${i}` }),
  );
  const files = quickBooksFiles(buildInvoices(long, { ...SETTINGS, lines: 'day' }).invoices, SETTINGS);
  expect(files.map((text) => text.trimEnd().split('\r\n').length - 1)).toEqual([800, 800]);
});

rule('Wave file: one row per line, an empty row between invoices, both taxes named', async () => {
  const { buildInvoices, waveFile } = await load();
  const { invoices } = buildInvoices([entry('A', 'Marie', 1), entry('=B', 'Marie', 2)], SETTINGS);
  expect(waveFile(invoices, SETTINGS).split('\r\n')).toEqual([
    '\uFEFFCustomer,Invoice number,Invoice date,Due date,Product,Description,Quantity,Price,Taxes',
    'A,1001,2026-11-30,2026-12-30,Main-d’œuvre,"Marie, 2026-11-03",1.00,95.00,"GST,QST"',
    ',,,,,,,,',
    '\'=B,1002,2026-11-30,2026-12-30,Main-d’œuvre,"Marie, 2026-11-03",2.00,95.00,"GST,QST"',
    '',
  ]);
});

rule('files that are not a time sheet are refused', async () => {
  const { parseRecords, readTimesheet } = await load();
  expect(() => readTimesheet(parseRecords('Name,Phone\nA,5\n').records)).toThrow('no-hours');
  expect(() => readTimesheet(parseRecords('Employee,Hours\nA,5\n').records)).toThrow('no-customer-column');
  expect(() => readTimesheet([])).toThrow('empty');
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

async function save(page, button) {
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  return [download.suggestedFilename(), Buffer.concat(chunks).toString('utf8')];
}

const add = (page, content, name = 'hours.csv') =>
  page.locator('#hours-file').setInputFiles(file(name, content));

test('the example shows invoices with lines, GST, QST and a total that add up', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'See an example' }).click();
  await expect(page.locator('#headline')).toContainText('$3,958.02');
  await expect(page.locator('#totals')).toContainText('$3,442.50');
  await expect(page.locator('#totals')).toContainText('$172.13');
  await expect(page.locator('#totals')).toContainText('$343.39');
  await expect(page.locator('#invoice-list > li')).toHaveCount(3);
  await expect(page.locator('#hours-status')).toContainText('1 marked not billable');
  await expect(page.locator('#invoice-list > li').first()).toContainText('QST (9.975%)');
  await noOverflow(page);
  await page.getByRole('button', { name: 'Français' }).click();
  await expect(page.locator('#invoice-list > li').first()).toContainText('TVQ (9,975 %)');
  await expect(page.locator('#region option:checked')).toHaveText('Québec : TPS 5 % et TVQ 9,975 %');
  await noOverflow(page);
});

test('people without a rate are asked for, and the invoices follow as rates are typed', async ({ page }) => {
  await page.goto(PAGE);
  await add(page, 'Date,Employee,Client,Hours\n2026-11-03,Marie,Démo,2\n2026-11-04,Paul,Démo,1:30\n');
  await expect(page.locator('#warning')).toContainText('Marie, Paul');
  await expect(page.getByRole('button', { name: 'Download for QuickBooks' })).toBeHidden();
  await page.getByLabel('Marie').fill('95');
  await expect(page.locator('#warning')).toContainText('Paul');
  await expect(page.locator('#warning')).not.toContainText('Marie');
  await page.getByLabel('Everyone else').fill('80,50');
  await expect(page.locator('#warning')).toBeHidden();
  await expect(page.locator('#invoice-list > li')).toContainText('$310.75');
  await page.getByLabel('Everyone else').fill('abc');
  await expect(page.locator('#warning')).toContainText('Paul');
  await noOverflow(page);
});

test('settings change the invoices and both files', async ({ page }) => {
  await page.goto(PAGE);
  await add(
    page,
    'Date;Employé;Client;Chantier;Heures;Taux\n03/11/2026;Zoé;Démo;Toit;2;100\n14/11/2026;Zoé;Démo;Mur;1;100\n',
  );
  await page.getByLabel('First invoice number').fill('F-0099');
  await page.getByLabel('Invoice date').fill('2026-11-30');
  await page.getByLabel('Days to pay').fill('15');
  await page.getByLabel('Product or service').fill('Travaux');
  await page.getByLabel('Taxes').selectOption('ON');
  await page.getByText('How the lines are grouped').click();
  await page.getByLabel('A separate invoice for each job').check();
  await expect(page.locator('#invoice-list > li')).toHaveCount(2);
  const [name, text] = await save(page, page.getByRole('button', { name: 'Download for QuickBooks' }));
  expect(name).toBe('quickbooks-invoices.csv');
  expect(text.split('\r\n').slice(1, 3)).toEqual([
    'F-0099,Démo,30/11/2026,15/12/2026,,,Toit,Travaux,"Zoé, 2026-11-03",2.00,100.00,200.00,HST ON,,,',
    'F-0100,Démo,30/11/2026,15/12/2026,,,Mur,Travaux,"Zoé, 2026-11-14",1.00,100.00,100.00,HST ON,,,',
  ]);
  const [wave, waveText] = await save(page, page.getByRole('button', { name: 'Download for Wave' }));
  expect(wave).toBe('wave-invoices.csv');
  expect(waveText).toContain('Démo,F-0099,2026-11-30,2026-12-15,Travaux,"Zoé, 2026-11-03",2.00,100.00,HST');
  await page.getByLabel('Invoice date').fill('');
  await expect(page.locator('#invoice-list > li')).toHaveCount(2);
});

test('an Excel sheet with durations is understood, and says so', async ({ page }) => {
  await page.goto(PAGE);
  const book = xlsx({
    Semaine: [
      ['Date', 'Employee', 'Customer', 'Hours', 'Rate'],
      [{ date: 46329 }, 'Marie', 'Démo', 0.3125, 100],
      [{ date: 46330 }, 'Marie', 'Démo', 0.333333333333333, 100],
    ],
  });
  await add(page, book, 'temps.xlsx');
  await expect(page.locator('#hours-status')).toContainText('Excel times');
  await expect(page.locator('#totals')).toContainText('$1,550.00');
});

test('cells formatted as hours and minutes are read, next to hours written another way', async ({ page }) => {
  await page.goto(PAGE);
  // 6 h, 7 h 30 and 31 h 30 in Excel's three ways to show hours, then 0.25 hour, a number.
  const book = xlsx({
    Semaine: [
      ['Date', 'Employee', 'Customer', 'Hours', 'Rate'],
      [{ date: 46329 }, 'Marie', 'Démo', { time: 0.25 }, 100],
      [{ date: 46330 }, 'Marie', 'Démo', { time: 0.3125, style: 4 }, 100],
      [{ date: 46331 }, 'Marie', 'Démo', { time: 1.3125, style: 3 }, 100],
      [{ date: 46332 }, 'Marie', 'Démo', 0.25, 100],
    ],
  });
  await add(page, book, 'temps.xlsx');
  await expect(page.locator('#hours-status')).toContainText('4 rows to bill');
  await expect(page.locator('#totals')).toContainText('$4,525.00');
  await expect(page.locator('#left-out')).toBeHidden();
});

test('rows left out for unreadable hours are announced above the invoices', async ({ page }) => {
  await page.goto(PAGE);
  await add(page, 'Employee,Client,Hours,Rate\nZoé,Démo,2,10\nZoé,Démo,two,10\nZoé,Démo,,10\n');
  await expect(page.locator('#left-out')).toBeVisible();
  await expect(page.locator('#left-out')).toContainText('2 rows');
});

test('hostile text stays text, and wrong files say what is missing', async ({ page }) => {
  await page.goto(PAGE);
  await add(page, 'Employee,Client,Hours,Rate\n<img src=x onerror=alert(1)>,=1+1,1,10\n');
  await expect(page.locator('#invoice-list')).toContainText('<img src=x onerror=alert(1)>');
  await expect(page.locator('#results img')).toHaveCount(0);
  const [, text] = await save(page, page.getByRole('button', { name: 'Download for QuickBooks' }));
  expect(text).toContain("1001,'=1+1,");
  const status = page.locator('#hours-status');
  await add(page, 'Name,Phone\nA,5\n');
  await expect(status).toContainText('a column with the hours');
  await add(page, 'Employee,Hours\nA,5\n');
  await expect(status).toContainText('which customer to bill');
  await add(page, 'Client,Hours\nA,abc\n');
  await expect(status).toContainText('No row can be billed');
  await expect(page.locator('#results')).toBeHidden();
});
