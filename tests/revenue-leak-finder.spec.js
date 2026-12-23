const { test, expect } = require('./fixtures');
const { xlsx, zip } = require('./xlsx-file');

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
  await page.getByRole('button', { name: 'See an example' }).click();
  await expect(page.locator('#summary')).toContainText('4 of 12 jobs have no matching invoice');
  await expect(page.locator('#summary')).toContainText('2,465.00');
  await expect(page.locator('#headline')).toHaveText(/2,465\.00/);
  await expect(page.locator('#share')).toHaveJSProperty('value', 4);
  const refs = await page.locator('#unbilled-table tbody tr td:first-child').allTextContents();
  expect(refs).toEqual(['1046', '1049', '1042', '1044']);
  await expect(page.locator('#summary')).toContainText('1 not finished yet, left out');
  await expect(page.locator('#short-table tbody tr')).toHaveCount(1);
  await expect(page.locator('#short-table tbody tr')).toContainText('75.00');
  await expect(page.locator('#example-note')).toBeVisible();
  await expect(page.locator('#columns-summary')).toContainText(
    'Compared “Job #” in your jobs with “Description”',
  );
  await expect(page.locator('#warning')).toBeHidden();
  await expect(page.locator('#orphan-table tbody tr')).toHaveCount(1);
  await expect(page.locator('#orphan-table')).toContainText('F-2209');
  await expect(page.locator('#orphan-summary')).toContainText('1 invoice mentions');
  await noOverflow(page);

  await page.getByRole('button', { name: 'Français' }).click();
  await expect(
    page.getByRole('heading', { name: 'Trouvez les travaux terminés jamais facturés' }),
  ).toBeVisible();
  await expect(page.locator('#summary')).toContainText('4 travaux sur 12');
  await expect(page.locator('#summary')).toContainText('2 465,00');
  await noOverflow(page);
});

test('the guessed columns can be changed and the result follows', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'See an example' }).click();
  await expect(page.locator('#job-ref')).toHaveValue('0');
  await expect(page.locator('#invoice-ref')).toHaveValue('3');
  await page.getByText('Change', { exact: true }).click();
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
  await page.getByRole('button', { name: 'See an example' }).click();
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
    const m = await import('/revenue-leak-finder/matching.js');
    const c = await import('/revenue-leak-finder/table.js');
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
  expect(out.text).toEqual([
    { whole: '1042', parts: [] },
    { whole: 'WO77', parts: [] },
  ]);
  expect(out.cents).toEqual([123450, 123450, -8500, -1200, 150, null, null, null]);
  expect(out.strict).toEqual([['B100']]);
  expect(out.loose).toEqual([]);
  expect(out.otherPrefix).toEqual([['B100']]);
  expect(out.eachCandidate).toEqual([]);
  expect(out.amountsInMemo).toEqual([['420'], ['285'], ['2026']]);
  expect(out.unreadable.unreadableAmounts).toBe(1);
  expect(out.unreadable.unbilledCents).toBe(1000);
  expect(out.sepLine).toEqual({ headers: ['Job', 'Client'], rows: [['1', 'A']], skipped: 0, delimiter: ';' });
  expect(out.unclosed).toBe('unclosed-quote');
  expect(out.tooMany).toBe('too-many-rows');
  expect(out.atCap).toBe(200000);
  expect(out.semicolons).toBe('\uFEFFa;b\r\n"1;2";3,5\r\n');
  expect(out.csv).toEqual({
    delimiter: ';',
    skipped: 0,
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

/** @param {string} name @param {Buffer} buffer */
const excelFile = (name, buffer) => ({ name, mimeType: 'application/octet-stream', buffer });

test('Excel files are read: dates, a QuickBooks-style report with titles and totals, several sheets', async ({
  page,
}) => {
  await page.goto(PAGE);
  const jobs = xlsx({
    November: [
      ['Job', 'Customer', 'Date', 'Amount'],
      [501, 'Café Exemple', { date: 46327 }, 1285.4999999999998],
      [502, 'Garage Exemple', { date: 46328 }, 90],
    ],
    December: [
      ['Job', 'Customer', 'Date', 'Amount'],
      [601, 'Demo', { date: 46357 }, 10],
    ],
  });
  const invoices = xlsx({
    Sheet1: [
      ['Demo Company'],
      ['Invoice List'],
      ['November 2026'],
      [null, 'Date', 'Num', 'Memo/Description', 'Amount'],
      ['Garage Exemple'],
      [null, '11/04/2026', 'A-1', 'Job 502 tune-up', 90],
      ['Total for Garage Exemple', null, null, null, 90],
      ['TOTAL', null, null, null, 90],
      ['Tuesday, December 22, 2026 12:00 PM GMT - Accrual Basis'],
    ],
  });
  await page.locator('#jobs-file').setInputFiles(excelFile('jobs.xlsx', jobs));
  await expect(page.locator('#next')).toContainText('Now add your invoices');
  await page.locator('#invoices-file').setInputFiles(excelFile('invoices.xlsx', invoices));
  await expect(page.locator('#invoices-status')).toContainText(
    '1 row read, 4 heading or total lines skipped',
  );
  await expect(page.locator('#summary')).toContainText('1 of 2 jobs has no matching invoice');
  await expect(page.locator('#unbilled-table tbody tr')).toHaveText(
    '501Café Exemple2026-11-01$1,285.501 285,50 $',
  );
  await expect(page.locator('#orphans')).toBeHidden();
  await page.locator('#jobs-sheet').selectOption('December');
  await expect(page.locator('#summary')).toContainText('1 of 1 jobs');
  await noOverflow(page);
});

test('amounts QuickBooks saves as formulas are read, with or without a saved result', async ({ page }) => {
  await page.goto(PAGE);
  const sheet = (/** @type {string} */ rows) =>
    zip({
      'xl/workbook.xml': '<workbook><sheets><sheet name="S" id="r1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="r1" Target="s.xml"/></Relationships>',
      'xl/s.xml': `<worksheet><sheetData>${rows}</sheetData></worksheet>`,
    });
  const cell = (/** @type {string} */ text) => `<c t="inlineStr"><is><t>${text}</t></is></c>`;
  const jobs = sheet(
    `<row>${cell('Job')}${cell('Amount')}</row>` +
      '<row><c><v>7101</v></c><c><f>1285.50</f></c></row>' +
      '<row><c><v>7102</v></c><c><f>=100.25</f><v>0</v></c></row>' +
      '<row><c><v>7103</v></c><c><f>SUM(B2:B3)</f><v>4.5</v></c></row>',
  );
  await page.locator('#jobs-file').setInputFiles(excelFile('jobs.xlsx', jobs));
  await page.locator('#invoices-file').setInputFiles(csvFile('invoices.csv', 'Invoice,Job\nA1,9999\n'));
  await expect(page.locator('#headline')).toHaveText(/1,390\.25/);
});

test('files that only look like Excel get a clear message', async ({ page }) => {
  await page.goto(PAGE);
  const status = page.locator('#jobs-status');
  const add = (/** @type {Buffer} */ buffer) =>
    page.locator('#jobs-file').setInputFiles(excelFile('jobs.xlsx', buffer));
  await add(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1]));
  await expect(status).toContainText('save it as .xlsx without a password');
  await add(zip({ 'word/document.xml': '<w/>' }));
  await expect(status).toContainText("couldn't be read");
  await add(xlsx({ Sheet1: [['Job', 'Customer']] }));
  await expect(status).toContainText('No data rows found');
  await add(zip({ 'xl/workbook.xml': '<!DOCTYPE x [<!ENTITY a "b">]><workbook>&a;</workbook>' }));
  await expect(status).toContainText("couldn't be read");
  await add(xlsx({ Sheet1: [['Job'], [1]] }).subarray(0, 200));
  await expect(status).toContainText("couldn't be read");
});

test('a small file that unpacks to a huge one is refused', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'one size check is enough');
  await page.goto(PAGE);
  const bomb = zip({ 'xl/workbook.xml': Buffer.alloc(90 * 1024 * 1024, ' ') });
  await page.locator('#jobs-file').setInputFiles(excelFile('jobs.xlsx', bomb));
  await expect(page.locator('#jobs-status')).toContainText('over 25 MB');
});

test('rows can be pasted, and real lists replace the example', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'See an example' }).click();
  await expect(page.locator('#results')).toBeVisible();
  const jobs = page.locator('.source').first();
  await jobs.getByText('Or paste the rows').click();
  await jobs.getByRole('textbox').fill('Job\tAmount\n81\t10\n82\t20');
  await jobs.getByRole('button', { name: 'Use these rows' }).click();
  await expect(page.locator('#jobs-status')).toContainText('Pasted rows: 2 rows read');
  await expect(page.locator('#invoices-status')).toBeEmpty();
  await expect(page.locator('#results')).toBeHidden();
});

test('most jobs unbilled brings a warning and opens the columns; statuses can be changed', async ({
  page,
}) => {
  await page.goto(PAGE);
  const jobs = 'Job,Statut,Montant\n901,Terminé,10\n902,En cours,20\n903,Terminé,30\n';
  await page.locator('#jobs-file').setInputFiles(csvFile('jobs.csv', jobs));
  await page.locator('#invoices-file').setInputFiles(csvFile('inv.csv', 'Invoice,Job\nA1,555\n'));
  await expect(page.locator('#warning')).toContainText('Most of your jobs look unbilled');
  await expect(page.locator('#summary')).toContainText('2 of 2 jobs');
  await page.getByLabel('En cours').check();
  await expect(page.locator('#summary')).toContainText('3 of 3 jobs');
});

test('billed-for-less rules', async ({ page }) => {
  await page.goto(PAGE);
  const out = await page.evaluate(async () => {
    const m = await import('/revenue-leak-finder/matching.js');
    const cols = { ref: 0, customer: -1, date: -1, amount: 1 };
    const inv = { ref: 1, number: 0, amount: 2, searchText: true };
    const gaps = (/** @type {string[][]} */ jobs, /** @type {string[][]} */ invoices) =>
      m.findUnbilled(jobs, cols, invoices, inv).shortfalls.map((s) => [s.row[0], s.billedCents]);
    return {
      partial: gaps([['101', '100']], [['A', 'Job 101', '60']]),
      twoInvoices: gaps(
        [['101', '100']],
        [
          ['A', 'Job 101', '60'],
          ['B', '101', '40'],
        ],
      ),
      lineItems: gaps(
        [['101', '100']],
        [
          ['A', 'Job 101', '60'],
          ['A', 'parts', '40'],
        ],
      ),
      shared: gaps(
        [
          ['101', '100'],
          ['102', '50'],
        ],
        [['A', 'Jobs 101 and 102', '60']],
      ),
      unreadable: gaps([['101', '100']], [['A', '101', 'TBD']]),
      rounding: gaps([['101', '100']], [['A', '101', '99.50']]),
      statuses: m.finishedStatuses(['Terminé', 'Not completed', 'En cours', 'Closed', 'Incomplete']),
      unknownStatuses: m.finishedStatuses(['X', 'Y']),
    };
  });
  expect(out).toEqual({
    partial: [['101', 6000]],
    twoInvoices: [],
    lineItems: [],
    shared: [],
    unreadable: [],
    rounding: [],
    statuses: ['Terminé', 'Closed'],
    unknownStatuses: ['X', 'Y'],
  });
});

test('the XML reader handles prefixes, entities and quotes, and refuses broken files', async ({ page }) => {
  await page.goto(PAGE);
  const out = await page.evaluate(async () => {
    const { all, parseXml } = await import('/revenue-leak-finder/xml.js');
    const doc = parseXml(
      `<?xml version="1.0"?><!-- <x> --><x:a><x:b n="1 > 0" r:id='q&quot;'>caf&#233; &amp;lt; &#x41;</x:b><b/><![CDATA[<raw>]]></x:a>`,
    );
    const refused = (/** @type {string} */ text) => {
      try {
        parseXml(text);
        return false;
      } catch {
        return true;
      }
    };
    return {
      b: all(doc, 'b').map((node) => [node.text, ...node.attributes.entries()]),
      cdata: all(doc, 'a')[0].text,
      refused: ['', 'text', '<a>', '</a>', '<a', '<a b="1>', '<a b=1/>', '<!DOCTYPE a><a/>', '<!-- '].map(
        refused,
      ),
    };
  });
  expect(out.b).toEqual([['café &lt; A', ['n', '1 > 0'], ['id', 'q"']], ['']]);
  expect(out.cdata).toBe('<raw>');
  expect(out.refused).toEqual(Array(9).fill(true));
});

test('awkward but real lists never hide a paid job or invent an unpaid one', async ({ page }) => {
  await page.goto(PAGE);
  const out = await page.evaluate(async () => {
    const m = await import('/revenue-leak-finder/matching.js');
    const t = await import('/revenue-leak-finder/table.js');
    /** Job numbers left without an invoice, from CSV text, with the same guesses as the page. */
    const run = (/** @type {string} */ jobsText, /** @type {string} */ invoicesText) => {
      const jobs = t.parseCsv(jobsText);
      const inv = t.parseCsv(invoicesText);
      const ref = m.guessColumn(jobs.headers, 'jobRef');
      const number = m.guessColumn(inv.headers, 'invoiceNumber');
      const result = m.findUnbilled(
        jobs.rows,
        { ref, customer: -1, date: -1, amount: m.guessColumn(jobs.headers, 'amount') },
        inv.rows,
        {
          ref: m.guessColumn(inv.headers, 'invoiceRef', [number]),
          number,
          amount: m.guessColumn(inv.headers, 'amount'),
          searchText: true,
        },
      );
      return { unbilled: result.unbilled.map((row) => row[ref]), gaps: result.shortfalls.length };
    };
    const jobs = (/** @type {string[]} */ ...numbers) =>
      'Job,Total\n' + numbers.map((n) => `${n},100`).join('\n');
    const memo = (/** @type {string[]} */ ...memos) =>
      'Invoice,Memo\n' + memos.map((text, i) => `F${i},"${text}"`).join('\n');
    return {
      totalCustomerInvoices: run(
        'Job,Customer,Total\n1042,Total Comfort,900\n1043,Demo,10',
        'Customer,Invoice,Memo,Amount\nTotal Comfort,F1,Job 1042,900\nDemo,F2,Job 1043,10',
      ),
      totalCustomerJobs: t.parseCsv('Customer,Job,Total\nTotal,1042,900\nTotal Comfort,1043,5\nTOTAL,,905')
        .rows,
      oldQuickBooksTotals: t.parseCsv('Num,Memo,Amount\nDemo Garage,,\nF1,Job 5,90\nTotal Demo Garage,,90')
        .rows,
      slashes: run(
        jobs('1042', '1043', '1044', '1048', '1049', '1050'),
        memo('Jobs 1042/1043', '1044-repair', '1048&1049'),
      ),
      prefixesStayApart: run(jobs('B100'), memo('A-100', 'A100/A200')),
      years: run(jobs('2026-101', '2026-102'), memo('Ref 2026-101')),
      short: run(jobs('12', '2', '7'), memo('Job 12 repair', 'Travail 2 heures', 'Bon no 7')),
      continued: run('Job,Total\n1042,500', 'Invoice,Memo,Amount\nF1,Job 1042,200\n,Labour,300'),
      titleCells: t.parseCsv('Acme Inc,Jobs report,,\nJob #,Customer,Status,Total\n1,A,Done,5').headers,
      titleDates: t.parseCsv('From,2026-01-01,To,2026-12-31\nJob,Customer,Status,Total\n1,A,Done,5').headers,
      subject: m.guessColumn(['Invoice #', 'Client', 'Subject', 'Total'], 'invoiceRef', [0]),
      statuses: m.finishedStatuses(['Finished', 'Unfinished', 'Uncompleted', 'Inachevé']),
      cents: ['5,00 $ CA', '1,234.50-', 'US$ 7.00'].map(m.parseCents),
    };
  });
  expect(out).toEqual({
    totalCustomerInvoices: { unbilled: [], gaps: 0 },
    totalCustomerJobs: [
      ['Total', '1042', '900'],
      ['Total Comfort', '1043', '5'],
    ],
    oldQuickBooksTotals: [['F1', 'Job 5', '90']],
    slashes: { unbilled: ['1050'], gaps: 0 },
    prefixesStayApart: { unbilled: ['B100'], gaps: 0 },
    years: { unbilled: ['2026-102'], gaps: 0 },
    short: { unbilled: ['2'], gaps: 0 },
    continued: { unbilled: [], gaps: 0 },
    titleCells: ['Job #', 'Customer', 'Status', 'Total'],
    titleDates: ['Job', 'Customer', 'Status', 'Total'],
    subject: 2,
    statuses: ['Finished'],
    cents: [500, -123450, 700],
  });
});

test('a workbook with cells far to the right is read without filling the memory', async ({ page }) => {
  await page.goto(PAGE);
  const rows = Array.from(
    { length: 3000 },
    (_, i) => `<row><c r="A${i + 1}"><v>${i}</v></c><c r="XFD${i + 1}"><v>1</v></c></row>`,
  );
  const book = zip({
    'xl/workbook.xml': '<workbook><sheets><sheet name="S" id="r1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="r1" Target="s.xml"/></Relationships>',
    'xl/s.xml': `<worksheet><sheetData>${rows.join('')}</sheetData></worksheet>`,
  });
  await page.locator('#jobs-file').setInputFiles(excelFile('wide.xlsx', book));
  await expect(page.locator('#jobs-status')).toContainText('rows read');
});
