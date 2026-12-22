const { test, expect } = require('./fixtures');
const { xlsx } = require('./xlsx-file');

const PAGE = '/contact-list-fixer/';

/** @param {string | Buffer} content */
const csvFile = (content, name = 'contacts.csv') => ({
  name,
  mimeType: 'text/csv',
  buffer: Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8'),
});

async function noOverflow(page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBe(0);
}

async function downloadText(page, button) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: button }).click(),
  ]);
  const chunks = await (await download.createReadStream()).toArray();
  return { name: download.suggestedFilename(), text: Buffer.concat(chunks).toString('utf8') };
}

test('one click shows a finished example, labelled as one, in both languages', async ({ page }) => {
  await page.goto(PAGE);
  await expect(page.locator('#results')).toBeHidden();
  await page.getByRole('button', { name: 'See an example' }).click();
  await expect(page.locator('#example-note')).toBeVisible();
  await expect(page.locator('#headline [lang="en"]')).toHaveText(/^\d+ cells$/);
  await expect(page.locator('#summary')).toContainText('1 exact copy removed');
  await expect(page.locator('#changes-table')).toContainText('Montréal');
  await expect(page.locator('#checks-table')).toContainText('A digit is wrong');
  await expect(page.locator('#duplicates-list > li')).toHaveCount(2);
  await noOverflow(page);
  await page.getByRole('button', { name: 'Français' }).click();
  await expect(
    page.getByRole('heading', { name: 'Nettoyez une liste de contacts canadienne' }),
  ).toBeVisible();
  await expect(page.locator('#headline [lang="fr"]')).toHaveText(/^\d+ cellules$/);
  await expect(page.locator('#checks-table')).toContainText('Un chiffre est faux');
  await noOverflow(page);
  await page.getByRole('button', { name: "L'effacer et utiliser ma liste" }).click();
  await expect(page.locator('#results')).toBeHidden();
});

test('the cleaned list keeps every column and says what to check and which rows look alike', async ({
  page,
}) => {
  await page.goto(PAGE);
  await page
    .locator('#list-file')
    .setInputFiles(
      csvFile(
        [
          'Company,Phone,Postal code,Internal note',
          'Café Démo,(514)5550123,h2x1y4,=1+1',
          'CAFE DEMO inc.,514-555-0123,H2X 1Y,keep me',
        ].join('\n'),
      ),
    );
  const { name, text } = await downloadText(page, 'Download the cleaned list');
  expect(name).toBe('contacts-cleaned.csv');
  expect(text).toBe(
    '\uFEFFCompany,Phone,Postal code,Internal note,To check,Possible duplicate\r\n' +
      "Café Démo,514-555-0123,H2X 1Y4,'=1+1,,Row 3 (same name and phone)\r\n" +
      'CAFE DEMO inc.,514-555-0123,H2X 1Y,keep me,Postal code: Not a complete Canadian postal code.,Row 2 (same name and phone)\r\n',
  );
});

test('the list of changes downloads too, so nothing is changed in silence', async ({ page }) => {
  await page.goto(PAGE);
  await page.locator('#list-file').setInputFiles(csvFile('Name,Province\nDémo,Que.\nTest,ON\n'));
  const { text } = await downloadText(page, 'Download the changes');
  expect(text).toBe('\uFEFFRow,Column,Before,After\r\n2,Province,Que.,QC\r\n');
});

test('formats can be changed and the result follows', async ({ page }) => {
  await page.goto(PAGE);
  await page
    .locator('#list-file')
    .setInputFiles(csvFile('Client,Téléphone,Province\nDémo,5145550123,qc\nDémo,5145550123,qc\n'));
  await expect(page.locator('#changes-table')).toContainText('514-555-0123');
  await page.getByLabel('Phone numbers').selectOption('(514) 555-0123');
  await expect(page.locator('#changes-table')).toContainText('(514) 555-0123');
  await page.getByLabel('Provinces').selectOption('fr');
  await expect(page.locator('#changes-table')).toContainText('Québec');
  await expect(page.locator('#summary')).toContainText('1 exact copy removed');
  await page.getByLabel('Remove rows that are exact copies').uncheck();
  await expect(page.locator('#summary')).not.toContainText('removed');
});

test('a wrongly guessed column can be corrected', async ({ page }) => {
  await page.goto(PAGE);
  await page.locator('#list-file').setInputFiles(csvFile('Client,Code\nDémo,h2x1y4\nTest,abc\nEssai,def\n'));
  await expect(page.locator('#headline [lang="en"]')).toHaveText('0 cells');
  await page.locator('#columns summary').click();
  await page.getByLabel('Code', { exact: true }).selectOption('postal');
  await expect(page.locator('#headline [lang="en"]')).toHaveText('1 cell');
  await expect(page.locator('#checks-table tbody tr')).toHaveCount(2);
  // Most of the column fails, so the page asks whether it is the right one.
  await expect(page.locator('#warning')).toContainText('“Code”');
});

test('reads a French Windows-1252 file, an Excel file and pasted rows', async ({ page }) => {
  await page.goto(PAGE);
  await page
    .locator('#list-file')
    .setInputFiles(csvFile(Buffer.from('Entreprise;Ville;Prov.\r\nÉpicerie Démo;Quebec;Qué.\r\n', 'latin1')));
  await expect(page.locator('#changes-table')).toContainText('Québec');
  await page.locator('#list-file').setInputFiles({
    name: 'clients.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: xlsx({
      Clients: [
        ['Client', 'NEQ', 'Cell'],
        ['Démo', 1100000009, 5145550123],
      ],
    }),
  });
  await expect(page.locator('#list-status')).toContainText('clients.xlsx: 1 contact');
  await expect(page.locator('#changes-table')).toContainText('514-555-0123');
  await expect(page.locator('#checks')).toBeHidden();
  await page.getByText('Or paste the rows from a spreadsheet').click();
  await page.locator('#list-paste').fill('Nom\tCode postal\nDémo\tG1R4P5');
  await page.getByRole('button', { name: 'Use these rows' }).click();
  await expect(page.locator('#changes-table')).toContainText('G1R 4P5');
});

test('a clean list says so, and an empty file gets a clear message', async ({ page }) => {
  await page.goto(PAGE);
  await page.locator('#list-file').setInputFiles(csvFile('Company,Postal code\nDémo,H2X 1Y4\n'));
  await expect(page.locator('#summary')).toContainText('Nothing to fix');
  for (const id of ['#changes', '#checks', '#duplicates']) await expect(page.locator(id)).toBeHidden();
  await page.locator('#list-file').setInputFiles(csvFile(''));
  await expect(page.locator('#list-status')).toContainText('No data rows found');
  await expect(page.locator('#results')).toBeHidden();
  await page.locator('#list-file').setInputFiles(csvFile('Company,Postal code\n'));
  await expect(page.locator('#list-status')).toContainText('No data rows found');
});

test('the column pickers follow the language and keep the choices made', async ({ page }) => {
  await page.goto(PAGE);
  await page.locator('#list-file').setInputFiles(csvFile('Client,Code\nDémo,h2x1y4\n'));
  await page.locator('#columns summary').click();
  const picker = page.getByLabel('Code', { exact: true });
  await expect(picker.locator('option:checked')).toHaveText('Postal code');
  await picker.selectOption('city');
  await expect(picker.locator('option:checked')).toHaveText('City');
  await page.getByRole('button', { name: 'Français' }).click();
  await expect(picker.locator('option:checked')).toHaveText('Ville');
  await expect(picker).toHaveValue('city');
});

test('a list with no column the page knows asks which is which', async ({ page }) => {
  await page.goto(PAGE);
  await page.locator('#list-file').setInputFiles(csvFile('Alpha,Beta\n1,2\n3,4\n'));
  await expect(page.locator('#warning')).toContainText('no column');
  await expect(page.locator('#columns')).toHaveAttribute('open', '');
});

test('hostile cells stay text, and a very long one does not freeze the page', async ({ page }) => {
  await page.goto(PAGE);
  const evil = '<img src=x onerror=alert(1)>';
  const long = `"${';'.repeat(60000)}a"`;
  await page
    .locator('#list-file')
    .setInputFiles(csvFile(`${evil},Email,Phone\n${evil}  x,${long},${long}\n`));
  await expect(page.locator('#results')).toBeVisible();
  expect(await page.locator('[onerror]').count()).toBe(0);
  await noOverflow(page);
});

test('20,000 contacts are cleaned in a few seconds', async ({ page }) => {
  await page.goto(PAGE);
  const rows = Array.from(
    { length: 20000 },
    (_, i) =>
      `Client ${i},client${i}@example.com,(514) 555-0${String(i % 1000).padStart(3, '0')},h2x1y4,Montreal,Que`,
  );
  const start = Date.now();
  await page
    .locator('#list-file')
    .setInputFiles(csvFile(['Company,Email,Phone,Postal code,City,Province', ...rows].join('\n')));
  await expect(page.locator('#headline [lang="en"]')).toHaveText('80,000 cells', { timeout: 15000 });
  expect(Date.now() - start).toBeLessThan(15000);
  await expect(page.locator('#changes-table tbody tr')).toHaveCount(300);
});
