const { test, expect } = require('./fixtures');

const PAGE = '/revenue-leak-finder/';

/**
 * @param {string} name
 * @param {string | Buffer} content
 */
const csvFile = (name, content) => ({
  name,
  mimeType: 'text/csv',
  buffer: Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8'),
});

async function noOverflow(page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBe(0);
}

test('sample files list the unbilled jobs and their total, in both languages', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Try it with sample files' }).click();
  await expect(page.locator('#summary')).toContainText('4 of 12 jobs have no matching invoice');
  await expect(page.locator('#summary')).toContainText('2,465.00');
  await expect(page.locator('#headline')).toHaveText(/2,465\.00/);
  await expect(page.locator('#share')).toHaveJSProperty('value', 4);
  const refs = await page.locator('#unbilled-table tbody tr td:first-child').allTextContents();
  expect(refs).toEqual(['1042', '1044', '1046', '1049']);
  await expect(page.locator('#orphan-table tbody tr')).toHaveCount(1);
  await expect(page.locator('#orphan-table')).toContainText('F-2209');
  await expect(page.locator('#orphan-summary')).toContainText('1 invoice mentions');
  await noOverflow(page);

  await page.getByRole('button', { name: 'Français' }).click();
  await expect(page.getByRole('heading', { name: 'Travaux non facturés' })).toBeVisible();
  await expect(page.locator('#summary')).toContainText('4 travaux sur 12');
  await expect(page.locator('#summary')).toContainText('2 465,00');
  await noOverflow(page);
});

test('the guessed columns can be changed and the result follows', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Try it with sample files' }).click();
  await expect(page.locator('#job-ref')).toHaveValue('0');
  await expect(page.locator('#invoice-ref')).toHaveValue('3');
  await page.getByLabel('The number can be inside a sentence').uncheck();
  await expect(page.locator('#summary')).toContainText('7 of 12 jobs');
  await page.getByLabel('The number can be inside a sentence').check();
  await expect(page.locator('#summary')).toContainText('4 of 12 jobs');
});

test('reads a French Windows-1252 export with semicolons and a UTF-8 BOM file with CRLF', async ({
  page,
}) => {
  await page.goto(PAGE);
  const jobs =
    '\uFEFFNo de bon,Client,Montant\r\nBT-0007,Café Exemple,"1,200.00"\r\nBT-0008,Café Exemple,50.00\r\n';
  const invoices = Buffer.from('Facture;Référence;Montant\r\n100;BT-7;1 200,00\r\n', 'latin1');
  await page.locator('#jobs-file').setInputFiles(csvFile('jobs.csv', jobs));
  await page.locator('#invoices-file').setInputFiles(csvFile('factures.csv', invoices));
  await expect(page.locator('#summary')).toContainText('1 of 2 jobs has no matching invoice');
  await expect(page.locator('#unbilled-table')).toContainText('BT-0008');
  await expect(page.locator('#unbilled-table')).toContainText('Café Exemple');
  await expect(page.locator('#invoice-ref option:checked')).toHaveText('Référence');
});

test('empty and header-only files get a clear message', async ({ page }) => {
  await page.goto(PAGE);
  await page.locator('#jobs-file').setInputFiles(csvFile('empty.csv', ''));
  await expect(page.locator('#jobs-status')).toContainText('No data rows found');
  await page.locator('#invoices-file').setInputFiles(csvFile('header.csv', 'Invoice,Job\r\n'));
  await expect(page.locator('#invoices-status')).toContainText('No data rows found');
  await expect(page.locator('#results')).toBeHidden();
});

test('a file with an unclosed quote is refused, and a UTF-16 Excel export is read', async ({ page }) => {
  await page.goto(PAGE);
  await page.locator('#jobs-file').setInputFiles(csvFile('broken.csv', 'Job,Customer\n1,"Café\n2,Garage\n'));
  await expect(page.locator('#jobs-status')).toContainText('quotation mark is never closed');
  const utf16 = Buffer.concat([
    Buffer.from([0xff, 0xfe]),
    Buffer.from('Job\tCustomer\r\n5001\tCafé Exemple\r\n', 'utf16le'),
  ]);
  await page.locator('#jobs-file').setInputFiles(csvFile('excel-unicode.txt', utf16));
  await page.locator('#invoices-file').setInputFiles(csvFile('inv.csv', 'Invoice;Job\nA1;9999\n'));
  await expect(page.locator('#summary')).toContainText('1 of 1 jobs has no matching invoice');
  await expect(page.locator('#unbilled-table')).toContainText('Café Exemple');
});

test('a semicolon file downloads with semicolons, named in French on the French page', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Try it with sample files' }).click();
  await expect(page.locator('#orphan-table tbody tr')).toHaveCount(1);
  await page.getByRole('button', { name: 'Français' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Télécharger ces factures (CSV)' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('factures-sans-travail.csv');
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  expect(Buffer.concat(chunks).toString('utf8')).toBe(
    '\uFEFFNo facture;Client;Date;Description;Montant\r\nF-2209;Garage Exemple;2026-11-28;Pièces seulement;95,00\r\n',
  );
});

test('a file over 25 MB is refused', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'one size check is enough');
  await page.goto(PAGE);
  const big = Buffer.alloc(25 * 1024 * 1024 + 1, 'a');
  await page.locator('#jobs-file').setInputFiles(csvFile('big.csv', big));
  await expect(page.locator('#jobs-status')).toContainText('over 25 MB');
});

test('hostile values are shown as text and neutralized in the download', async ({ page }) => {
  await page.goto(PAGE);
  const jobs = 'Job,Customer\n1,"<img src=x onerror=alert(1)>"\n2,=HYPERLINK("http://example.com")\n3,ok\n';
  await page.locator('#jobs-file').setInputFiles(csvFile('jobs.csv', jobs));
  await page.locator('#invoices-file').setInputFiles(csvFile('inv.csv', 'Invoice,Job\nA1,3\n'));
  await expect(page.locator('#summary')).toContainText('2 of 3 jobs');
  await expect(page.locator('#unbilled-table img')).toHaveCount(0);
  await expect(page.locator('#unbilled-table')).toContainText('<img src=x onerror=alert(1)>');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download the list (CSV)' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('unbilled-jobs.csv');
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8');
  expect(text.startsWith('\uFEFFJob,Customer\r\n')).toBe(true);
  expect(text).toContain(`"'=HYPERLINK(""http://example.com"")"`);
});

test('matching and parsing rules', async ({ page }) => {
  await page.goto(PAGE);
  const out = await page.evaluate(async () => {
    const m = await import('/revenue-leak-finder/match.js');
    const c = await import('/revenue-leak-finder/csv.js');
    const cols = { ref: 0, customer: -1, date: -1, amount: 1 };
    return {
      keys: ['WO-001042', '#1042 ', 'wo 1042', 'Bon é12'].map(m.normalizeKey),
      text: m.keysInText('Bon 1042 - 2 heures, WO-77'),
      cents: ['$1,234.50', '1 234,50 $', '(85.00)', '-12', '1,5', 'abc', '', '1.2.3'].map(m.parseCents),
      strict: m.findUnbilled([['A100'], ['B100']], cols, [['A100']], {
        ref: 0,
        number: -1,
        amount: -1,
        searchText: false,
      }).unbilled,
      otherPrefix: m.findUnbilled([['B100']], cols, [['A100']], {
        ref: 0,
        number: -1,
        amount: -1,
        searchText: false,
      }).unbilled,
      eachCandidate: m.findUnbilled([['1042'], ['1043']], cols, [['1042, WO-1043']], {
        ref: 0,
        number: -1,
        amount: -1,
        searchText: true,
      }).unbilled,
      amountsInMemo: m.findUnbilled(
        [['420'], ['285'], ['2026']],
        cols,
        [['total 420,00 ; 1 285,50 le 2026-11-03']],
        {
          ref: 0,
          number: -1,
          amount: -1,
          searchText: true,
        },
      ).unbilled,
      unreadable: m.findUnbilled(
        [
          ['1', 'n/a'],
          ['2', '10,00'],
        ],
        cols,
        [],
        { ref: 0, number: -1, amount: -1, searchText: false },
      ),
      sepLine: c.parseCsv('sep=;\r\nJob;Client\r\n1;A'),
      unclosed: (() => {
        try {
          c.parseCsv('a,b\n"x,1\n2,3');
          return 'parsed';
        } catch (error) {
          return error instanceof Error ? error.message : 'other';
        }
      })(),
      tooMany: (() => {
        try {
          c.parseCsv('a\n' + '1\n'.repeat(c.MAX_ROWS + 1));
          return 'parsed';
        } catch (error) {
          return error instanceof Error ? error.message : 'other';
        }
      })(),
      atCap: c.parseCsv('a\n' + '1\n'.repeat(c.MAX_ROWS)).rows.length,
      semicolons: c.toCsv(['a', 'b'], [['1;2', '3,5']], ';'),
      loose: m.findUnbilled([['1042', '10']], cols, [['Job WO-1042']], {
        ref: 0,
        number: -1,
        amount: -1,
        searchText: true,
      }).unbilled,
      csv: c.parseCsv('a;b\r\n"x;1";"say ""hi"""\r\n\r\n;\n2;3'),
      utf16: c.decode(new Uint8Array([0xff, 0xfe, 0x41, 0, 0xe9, 0])),
      neutral: ['=1+1', '+1', '-1', '-a', '@x', 'ok', '-12.50'].map(c.neutralize),
    };
  });
  expect(out.keys).toEqual(['WO1042', '1042', 'WO1042', 'BONE12']);
  expect(out.text).toEqual(['1042', 'WO77']);
  expect(out.cents).toEqual([123450, 123450, -8500, -1200, 150, null, null, null]);
  expect(out.strict).toEqual([['B100']]);
  expect(out.loose).toEqual([]);
  expect(out.otherPrefix).toEqual([['B100']]);
  expect(out.eachCandidate).toEqual([]);
  expect(out.amountsInMemo).toEqual([['420'], ['285'], ['2026']]);
  expect(out.unreadable.unreadableAmounts).toBe(1);
  expect(out.unreadable.unbilledCents).toBe(1000);
  expect(out.sepLine).toEqual({ headers: ['Job', 'Client'], rows: [['1', 'A']], delimiter: ';' });
  expect(out.unclosed).toBe('unclosed-quote');
  expect(out.tooMany).toBe('too-many-rows');
  expect(out.atCap).toBe(200000);
  expect(out.semicolons).toBe('\uFEFFa;b\r\n"1;2";3,5\r\n');
  expect(out.csv).toEqual({
    delimiter: ';',
    headers: ['a', 'b'],
    rows: [
      ['x;1', 'say "hi"'],
      ['2', '3'],
    ],
  });
  expect(out.utf16).toBe('Aé');
  expect(out.neutral).toEqual(["'=1+1", "'+1", '-1', "'-a", "'@x", 'ok', '-12.50']);
});

test('unreadable or blank amounts show the job count, never a total of zero', async ({ page }) => {
  await page.goto(PAGE);
  await page
    .locator('#jobs-file')
    .setInputFiles(csvFile('jobs.csv', 'Job,Customer,Amount\n7001,Demo A,\n7002,Demo B,TBD\n'));
  await page.locator('#invoices-file').setInputFiles(csvFile('invoices.csv', 'Invoice,Job\nA1,9999\n'));
  await expect(page.locator('#summary')).toContainText('2 of 2 jobs');
  await expect(page.locator('#headline')).toHaveText(/2 \/ 2/);
});
