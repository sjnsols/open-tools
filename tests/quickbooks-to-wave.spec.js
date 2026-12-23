const { test, expect } = require('./fixtures');
const { test: rule } = require('@playwright/test');
const { xlsx } = require('./xlsx-file');

const PAGE = '/quickbooks-to-wave/';

// ---- Rules: pure functions, no browser needed. All names and amounts are made up. ----

async function load() {
  return {
    ...(await import('../site/shared/csv.js')),
    ...(await import('../site/quickbooks-to-wave/address.js')),
    ...(await import('../site/quickbooks-to-wave/customers.js')),
    ...(await import('../site/quickbooks-to-wave/products.js')),
    ...(await import('../site/quickbooks-to-wave/balances.js')),
  };
}

rule('addresses: Canadian and American, on several lines or one', async () => {
  const { readAddress } = await load();
  expect(readAddress('100, rue de la Démo\nBureau 200\nLaval QC H7X 1A1')).toEqual({
    line1: '100, rue de la Démo',
    line2: 'Bureau 200',
    city: 'Laval',
    province: 'Quebec',
    postal: 'H7X 1A1',
    country: 'Canada',
    sure: true,
  });
  expect(readAddress('100 rue Démo, Trois-Rivières (Québec) g8t1a1')).toMatchObject({
    line1: '100 rue Démo',
    city: 'Trois-Rivières',
    province: 'Quebec',
    postal: 'G8T 1A1',
    country: 'Canada',
  });
  expect(readAddress('12 Oak St\nSpringfield, IL 62701\nUSA')).toMatchObject({
    line1: '12 Oak St',
    city: 'Springfield',
    province: 'Illinois',
    postal: '62701',
    country: 'United States',
  });
  expect(readAddress('5 Main St\nOttawa, Ontario\nCanada')).toMatchObject({
    city: 'Ottawa',
    province: 'Ontario',
    postal: '',
    country: 'Canada',
  });
});

rule('an address that cannot be taken apart is kept whole and marked', async () => {
  const { readAddress } = await load();
  expect(readAddress('Derrière la grange')).toMatchObject({
    line1: 'Derrière la grange',
    city: '',
    sure: false,
  });
  expect(readAddress('10 Downing Street\nLondon SW1A 2AA\nUnited Kingdom')).toMatchObject({
    line1: '10 Downing Street',
    line2: 'London SW1A 2AA, United Kingdom',
    sure: false,
  });
  // Nothing says where the street ends: a street in the city column would be wrong without a sign of it.
  expect(readAddress('1 rue des Pins Laval QC H7X 1A1')).toMatchObject({
    line1: '1 rue des Pins Laval',
    city: '',
    province: 'Quebec',
    postal: 'H7X 1A1',
    sure: false,
  });
  expect(readAddress('Laval QC H7X 1A1')).toMatchObject({ line1: '', city: 'Laval', sure: true });
  expect(readAddress('  ')).toMatchObject({ line1: '', sure: true });
});

rule('phones: several in one cell, in English or French, with an extension', async () => {
  const { readPhones } = await load();
  expect(readPhones('Phone: (450) 555-0100 x12 Mobile: (514) 555-0101 Fax: 450-555-0102')).toEqual({
    phone: '(450) 555-0100 x12',
    mobile: '(514) 555-0101',
    fax: '450-555-0102',
  });
  expect(readPhones('Téléphone : 450 555-0100, Cellulaire : 514 555-0101')).toEqual({
    phone: '450 555-0100',
    mobile: '514 555-0101',
    fax: '',
  });
  expect(readPhones('Mobile: (555) 010-2001')).toEqual({ phone: '', mobile: '(555) 010-2001', fax: '' });
  expect(readPhones('450-555-0100')).toEqual({ phone: '450-555-0100', mobile: '', fax: '' });
});

rule("a Customer Contact List becomes Wave's customer file, column by column", async () => {
  const { parseRecords, readCustomers, toWaveCustomers, WAVE_CUSTOMER_COLUMNS } = await load();
  const text =
    ',Entreprise Exemple,,,,,\n,Customer Contact List,,,,,\n' +
    ',Customer,Phone Numbers,Email,Full Name,Billing Address,Shipping Address\n' +
    ',Garage Exemple inc.,Phone: 450-555-0100,"a@example.com, b@example.com",Mme Marie-Ève Test,"1 rue Démo\nLaval QC H7X 1A1","9 rue Autre\nLaval QC H7X 1A2"\n' +
    ',Café Démo,,,,,\n' +
    ',Café Démo,,,,,\n' +
    ',"Thursday, October 15, 2026 09:00 AM GMT-04:00",,,,,\n';
  const list = readCustomers(parseRecords(text).records);
  expect(list.customers).toHaveLength(2);
  expect(list.duplicates).toEqual(['Café Démo']);
  expect(list.shipping).toEqual(['Garage Exemple inc.']);
  const [row, plain] = toWaveCustomers(list.customers);
  const cells = Object.fromEntries(WAVE_CUSTOMER_COLUMNS.map((name, i) => [name, row[i]]));
  expect(WAVE_CUSTOMER_COLUMNS).toHaveLength(27);
  expect(cells).toMatchObject({
    customer_name: 'Garage Exemple inc.',
    email: 'a@example.com',
    contact_first_name: 'Marie-Ève',
    contact_last_name: 'Test',
    phone: '450-555-0100',
    country: 'Canada',
    'province/state': 'Quebec',
    address_line_1: '1 rue Démo',
    city: 'Laval',
    'postal_code/zip_code': 'H7X 1A1',
    shipping_address: 'False',
  });
  expect(plain).toHaveLength(27);
});

rule('separate address columns, French headers, and the Customers page export', async () => {
  const { parseRecords, readCustomers } = await load();
  const read = (text) => readCustomers(parseRecords(text).records).customers;
  expect(
    read(
      'Nom;Entreprise;Rue;Ville;Province;Code postal;Pays;Courriel\nDémo;Démo inc.;1 rue A;Laval;QC;H7X1A1;;x@example.com\n',
    )[0],
  ).toMatchObject({
    name: 'Démo',
    email: 'x@example.com',
    address: { line1: '1 rue A', city: 'Laval', province: 'Quebec', postal: 'H7X 1A1', country: 'Canada' },
  });
  expect(read('Name,Company,Address,Phone,Email,Open Balance\nDemo,,1 rue A,,,5.00\n')).toHaveLength(1);
});

rule('products: categories left out, prices as numbers, the income account kept', async () => {
  const { parseRecords, readProducts } = await load();
  const text =
    'Product/Service Name,Type,Sales Description,SKU,Sales Price / Rate,Income Account\n' +
    'Entretien,Category,,,,\n' +
    'Entretien:Visite,Service,Visite annuelle,V-1,"1,150.00",Services\n' +
    'Bannière,Non-inventory,,,,Ventes\n';
  expect(readProducts(parseRecords(text).records)).toEqual({
    products: [
      { name: 'Visite', description: 'Visite annuelle', price: '1150.00', account: 'Services', sku: 'V-1' },
      { name: 'Bannière', description: '', price: '', account: 'Ventes', sku: '' },
    ],
    categories: 1,
  });
});

const TRIAL_BALANCE =
  'Entreprise Exemple,,\nTrial Balance,,\n"As of December 31, 2026",,\n,,\n,Debit,Credit\n' +
  'RBC Chequing,=4010.10,\nAccounts Receivable (A/R),250.00,\nAccounts Payable (A/P),,120.05\n' +
  'GST/HST Payable,,"1,000.05"\nServices,,3140.00\nTOTAL,=B6+B7,=C8+C9\n' +
  '"Thursday, October 15, 2026 09:00 AM GMT-04:00 - Accrual Basis",,\n';

rule('a trial balance is read to the cent and must balance', async () => {
  const { parseRecords, readTrialBalance } = await load();
  const balance = readTrialBalance(parseRecords(TRIAL_BALANCE).records);
  expect(balance.lines.map((l) => [l.account, l.debit, l.credit, l.kind])).toEqual([
    ['RBC Chequing', 401010, 0, 'account'],
    ['Accounts Receivable (A/R)', 25000, 0, 'receivable'],
    ['Accounts Payable (A/P)', 0, 12005, 'payable'],
    ['GST/HST Payable', 0, 100005, 'tax'],
    ['Services', 0, 314000, 'account'],
  ]);
  expect([balance.debit, balance.credit, balance.date]).toEqual([426010, 426010, 'December 31, 2026']);
  expect(balance.cash).toBe(false);
  const off = readTrialBalance(parseRecords('Account,Debit,Credit\nA,0.1,\nB,0.2,\nC,,0.31\n').records);
  expect([off.debit, off.credit]).toEqual([30, 31]);
});

rule('French trial balance, cash basis, negative amounts on the other side', async () => {
  const { parseRecords, readTrialBalance } = await load();
  const balance = readTrialBalance(
    parseRecords(
      'Compte;Débit;Crédit\nComptes clients (C/C);10,00;\nEncaisse;-5,00;\nVentes;;5,00\nTOTAL;5,00;5,00\n"15 octobre 2026 - Comptabilité de caisse";;\n',
    ).records,
  );
  expect(balance.lines.map((l) => [l.kind, l.debit, l.credit])).toEqual([
    ['receivable', 1000, 0],
    ['account', 0, 500],
    ['account', 0, 500],
  ]);
  expect(balance.cash).toBe(true);
});

rule('each reader refuses another file with its own reason', async () => {
  const { parseRecords, readCustomers, readProducts, readTrialBalance } = await load();
  const rows = parseRecords('Date,Phone\n1,2\n').records;
  expect(() => readCustomers(rows)).toThrow('no-customers');
  expect(() => readProducts(rows)).toThrow('no-products');
  expect(() => readTrialBalance(rows)).toThrow('no-balances');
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

const add = (page, id, content, name = 'export.csv') =>
  page.locator(`#${id}-file`).setInputFiles(file(name, content));

test('the example shows the three lists, what to check, and balances that agree', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'See an example' }).click();
  await expect(page.locator('#headline')).toContainText('16');
  await expect(page.locator('#totals')).toContainText('$24,740.55');
  await expect(page.locator('#verdict')).toContainText('Debits and credits are equal, to the cent.');
  await expect(page.locator('#customers-result')).toContainText('5 customers');
  await expect(page.locator('#customer-list > li')).toHaveCount(2);
  const clinic = page.locator('#customer-list > li').first();
  await expect(clinic.locator('.from')).toContainText('Fax: (514) 555-0103');
  await expect(clinic.locator('.pays')).toContainText('Anne Modèle');
  await expect(clinic.locator('.pays')).not.toContainText('Dre');
  await expect(page.locator('#to-check li')).toHaveCount(3);
  await expect(page.locator('#products-table tbody tr')).toHaveCount(4);
  await expect(page.locator('#balances-table tbody tr')).toHaveCount(7);
  await expect(page.locator('#warning')).toBeHidden();
  await noOverflow(page);
  await page.getByRole('button', { name: 'Français' }).click();
  await expect(page.locator('#verdict')).toContainText('au cent près');
  await noOverflow(page);
});

test('the customer file has the 27 columns of Wave, plain commas and accents', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Français' }).click();
  await add(
    page,
    'customers',
    'Client;Numéros de téléphone;Courriel;Nom complet;Adresse de facturation\nCafé Démo;450-555-0100;;=1+1;"1 rue A\nLaval QC H7X 1A1"\n',
  );
  const [name, text] = await save(page, page.getByRole('button', { name: 'Télécharger les clients' }));
  expect(name).toBe('wave-customers.csv');
  const [header, row] = text.replace('\uFEFF', '').split('\r\n');
  expect(header.split(',')).toHaveLength(27);
  expect(header.startsWith('customer_name,email,contact_first_name')).toBe(true);
  expect(row).toContain("Café Démo,,'=1+1,");
  expect(row).toContain('Canada,Quebec,1 rue A,,Laval,H7X 1A1,False');
});

test('an Excel trial balance with unpaid invoices explains what Wave asks to do first', async ({ page }) => {
  await page.goto(PAGE);
  const report = xlsx({
    'Trial Balance': [
      ['Demo'],
      ['Trial Balance'],
      ['As of December 31, 2026'],
      [null, 'Debit', 'Credit'],
      ['Chequing', 900.1],
      ['Accounts Receivable (A/R)', 100],
      ['Sales', null, 1000.05],
      ['TOTAL', 1000.1, 1000.05],
    ],
  });
  await add(page, 'balances', report, 'tb.xlsx');
  await expect(page.locator('#warning')).toContainText('Debits and credits differ by $0.05');
  await expect(page.locator('#warning')).toContainText('$100.00 of unpaid invoices');
  await expect(page.locator('#verdict')).toBeHidden();
  await expect(page.locator('#customers-result')).toBeHidden();
  const [name, text] = await save(page, page.getByRole('button', { name: 'Download the opening balances' }));
  expect(name).toBe('wave-opening-balances.csv');
  expect(text).toBe(
    '\uFEFFAccount,Debit,Credit\r\nChequing,900.10,\r\nAccounts Receivable (A/R),100.00,\r\nSales,,1000.05\r\n',
  );
});

test('hostile text stays text; wrong files say which export to use', async ({ page }) => {
  await page.goto(PAGE);
  await add(page, 'products', 'Product/Service Name,Sales Price / Rate\n<img src=x onerror=alert(1)>,5\n');
  await expect(page.locator('#products-table')).toContainText('<img src=x onerror=alert(1)>');
  await expect(page.locator('#results img')).toHaveCount(0);
  await add(page, 'products', 'Date,Phone\n1,2\n');
  await expect(page.locator('#products-status')).toContainText('Product/Service Name');
  await add(page, 'customers', 'Date,Amount\n1,2\n');
  await expect(page.locator('#customers-status')).toContainText('Customer Contact List');
  await add(page, 'balances', '');
  await expect(page.locator('#balances-status')).toContainText('No data rows');
  await expect(page.locator('#results')).toBeHidden();
  await noOverflow(page);
});

test('a real file replaces the whole example', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'See an example' }).click();
  await add(page, 'products', 'Name,Price\nDemo,5\n');
  await expect(page.locator('#headline')).toContainText('1');
  await expect(page.locator('#customers-result')).toBeHidden();
  await expect(page.locator('#example-note')).toBeHidden();
});
