// Reading bank files. The layouts below are the ones public parsers and bank help pages document;
// every name, account and amount is made up. These are pure functions, so no browser is needed.
const { test, expect } = require('@playwright/test');

/** @param {string} text @param {'dmy' | 'mdy'} [order] */
async function read(text, order) {
  const { parseRecords } = await import('../site/shared/csv.js');
  const { readBankRecords } = await import('../site/shared/bank-file.js');
  return readBankRecords(parseRecords(text).records, order);
}

/** Date, description, detail and cents: what most checks look at. */
const short = (file) => file.transactions.map((t) => [t.date, t.description, t.detail, t.cents]);

test('Desjardins: no header, separate withdrawal and deposit, Interac message in the last column', async () => {
  const file = await read(
    [
      'Caisse Exemple,012345,EOP,2026/11/03,00001,Virement Interac de /MARIE EXEMPLE /,,,460.50,,,,,,1460.50,Facture 1042',
      'Caisse Exemple,012345,EOP,2026/11/04,00002,Achat /QUINCAILLERIE DEMO,,85.20,,,,,,,1375.30,',
    ].join('\r\n'),
  );
  expect(file.layout).toBe('desjardins');
  expect(short(file)).toEqual([
    ['2026-11-03', 'Virement Interac de /MARIE EXEMPLE /', 'Facture 1042', 46050],
    ['2026-11-04', 'Achat /QUINCAILLERIE DEMO', '', -8520],
  ]);
  expect(file.transactions.map((t) => t.balance)).toEqual([146050, 137530]);
  expect(file.transactions[0].account).toBe('012345 EOP');
});

test('Desjardins: the older 14-column file, French decimals, and a comma inside a description', async () => {
  const file = await read(
    [
      'Compte,1234567890,,2025/09/15,,Virement Interac de: DEMO EXEMPLE,,,"150,00",,,,,"1 650,00"',
      'Compte,1234567890,,2025/09/16,,Achat /DEMO, PIECES ET SERVICE,,"40,00",,,,,,"1 610,00"',
    ].join('\n'),
  );
  expect(file.layout).toBe('desjardins');
  expect(short(file)).toEqual([
    ['2025-09-15', 'Virement Interac de: DEMO EXEMPLE', '', 15000],
    ['2025-09-16', 'Achat /DEMO, PIECES ET SERVICE', '', -4000],
  ]);
});

test('RBC: the name sits in a second description column, dates are month first', async () => {
  const file = await read(
    '"Account Type","Account Number","Transaction Date","Cheque Number","Description 1","Description 2","CAD$","USD$"\n' +
      'Chequing,01234-5000123,9/5/2026,,"Online Banking payment - 4821","HYDRO EXEMPLE",-86.40,\n' +
      'Chequing,01234-5000123,10/14/2026,,"e-Transfer received","JANE EXAMPLE",75.00,\n' +
      'Chequing,01234-5000999,10/15/2026,,"Deposit","",,20.00\n',
  );
  expect(file.layout).toBe('rbc');
  expect(short(file)).toEqual([
    ['2026-09-05', 'Online Banking payment - 4821', 'HYDRO EXEMPLE', -8640],
    ['2026-10-14', 'e-Transfer received', 'JANE EXAMPLE', 7500],
    ['2026-10-15', 'Deposit', '', 2000],
  ]);
  expect(file.transactions.map((t) => t.currency)).toEqual(['CAD', 'CAD', 'USD']);
});

test('TD and CIBC: no header, the first line is a transaction and is kept', async () => {
  const td = await read(
    '10/02/2026,TFR-TO 6123456,500.00,,3126.05\n10/14/2026,E-TFR JANE EXAMPLE,,75.00,3201.05\n',
  );
  expect(td.layout).toBe('td');
  expect(short(td)).toEqual([
    ['2026-10-02', 'TFR-TO 6123456', '', -50000],
    ['2026-10-14', 'E-TFR JANE EXAMPLE', '', 7500],
  ]);
  const cibc = await read(
    '2026-10-20,"INTERNET TRANSFER, 0001",,500.00\n2026-10-14,"GROCERY MART #12 TORONTO, ON",63.27,\n',
  );
  expect(cibc.layout).toBe('cibc');
  expect(short(cibc)).toEqual([
    ['2026-10-20', 'INTERNET TRANSFER, 0001', '', 50000],
    ['2026-10-14', 'GROCERY MART #12 TORONTO, ON', '', -6327],
  ]);
});

test('Scotiabank and BMO: extra description column, preamble lines, compact dates', async () => {
  const scotia = await read(
    'Filter,Date,Description,Sub-description,Type of Transaction,Amount,Balance\n' +
      '2026-09-25 to 2026-10-22,2026-10-15,Deposit,INTERAC E-TRANSFER JANE EXAMPLE,Credit,75.00,3405.43\n' +
      ',2026-10-08,POS purchase,GROCERY MART #12,Debit,63.27,3330.43\n',
  );
  expect(short(scotia)).toEqual([
    ['2026-10-15', 'Deposit', 'INTERAC E-TRANSFER JANE EXAMPLE', 7500],
    ['2026-10-08', 'POS purchase', 'GROCERY MART #12', -6327],
  ]);
  const bmo = await read(
    'Following data is valid as of 20261101120000\n\n\n' +
      'First Bank Card,Transaction Type,Date Posted, Transaction Amount,Description\n\n\n' +
      "'5191830112345678',DEBIT,20260701,-42.50,[SO]DEMO SHOP\n'5191830112345678',CREDIT,20260703,2500.00,[DN]DEMO PAY\n",
  );
  expect(bmo.layout).toBe('bmo');
  expect(short(bmo)).toEqual([
    ['2026-07-01', '[SO]DEMO SHOP', '', -4250],
    ['2026-07-03', '[DN]DEMO PAY', '', 250000],
  ]);
});

test('any file with French headers: accents, semicolons, debit and credit written with zeros', async () => {
  const file = await read(
    'Relevé du compte;;;;\nDate;Description;Débit;Crédit;Solde\n' +
      '13/11/2026;Virement Interac de GARAGE EXEMPLE;0,00;1 285,50;2 285,50\n' +
      '14/11/2026;Frais mensuels;4,95;0,00;2 280,55\n;Total;4,95;1 285,50;\n',
  );
  expect(file.layout).toBe('headers');
  expect(short(file)).toEqual([
    ['2026-11-13', 'Virement Interac de GARAGE EXEMPLE', '', 128550],
    ['2026-11-14', 'Frais mensuels', '', -495],
  ]);
  expect(file.unreadable).toBe(1);
  expect(file.columns).toEqual(['Date', 'Description', 'Débit', 'Crédit', 'Solde']);
});

test('dates that could be read two ways are flagged, and the choice is respected', async () => {
  const text = 'Date,Description,Amount\n03/04/2026,A,10\n05/06/2026,B,-20\n';
  const guess = await read(text);
  expect(guess.dateOrder).toBe('mdy');
  expect(guess.ambiguousDates).toBe(true);
  expect(short(await read(text, 'dmy')).map((t) => t[0])).toEqual(['2026-04-03', '2026-06-05']);
  const clear = await read('Date,Description,Amount\n03/04/2026,A,10\n25/06/2026,B,-20\n');
  expect([clear.dateOrder, clear.ambiguousDates]).toEqual(['dmy', false]);
  const mixed = await read('Date,Description,Amount\n25/06/2026,A,10\n06/25/2026,B,-20\n');
  expect(mixed.unreadable).toBe(1);
  // A choice can't turn 25/06 into a month-first date.
  expect((await read('Date,Description,Amount\n25/06/2026,A,10\n', 'mdy')).dateOrder).toBe('dmy');
});

test('dates with month names and impossible dates', async () => {
  const { readDate } = await import('../site/shared/bank-file.js');
  expect(
    ['4 déc. 2026', 'Dec 4, 2026', '2026-02-30', '31/02/2026', '20/11/2018 TUE', '2026-11-03 08:15', ''].map(
      (d) => readDate(d, 'dmy'),
    ),
  ).toEqual(['2026-12-04', '2026-12-04', null, null, '2018-11-20', '2026-11-03', null]);
});

test('files that are not a list of bank transactions are refused', async () => {
  await expect(read('')).rejects.toThrow('empty');
  await expect(read('Name,Phone\nDemo,555\n')).rejects.toThrow('not-bank');
  await expect(read('Date,Description,Amount\n')).rejects.toThrow('empty');
});

test('a line with money in both columns, or none, is counted and never guessed', async () => {
  const file = await read(
    'Date,Description,Debit,Credit\n2026-11-01,Both,5.00,7.00\n2026-11-01,None,,\n2026-11-02,Fine,,1.00\n',
  );
  expect(short(file)).toEqual([['2026-11-02', 'Fine', '', 100]]);
  expect(file.unreadable).toBe(2);
});

test('credit cards are told apart, and purchases always count as money out', async () => {
  const cards = async (text) => (await read(text)).transactions.map((t) => [t.card, t.cents]);
  // BMO writes purchases on a card as positive amounts.
  expect(
    await cards(
      'Item #,Card #,Transaction Date,Posting Date,Transaction Amount,Description\n' +
        "1,'5191',20260701,20260702,42.50,DEMO SHOP\n2,'5191',20260703,20260704,-100.00,PAYMENT\n",
    ),
  ).toEqual([
    [true, -4250],
    [true, 10000],
  ]);
  expect(
    await cards(
      'Account Type,Account Number,Transaction Date,Cheque Number,Description 1,Description 2,CAD$,USD$\n' +
        'Visa,4510,10/8/2026,,DEMO SHOP,,-63.27,\nChequing,0123,10/9/2026,,DEPOSIT,,5.00,\n',
    ),
  ).toEqual([
    [true, -6327],
    [false, 500],
  ]);
  expect(await cards('2026-10-14,"DEMO SHOP",63.27,,4500********0123\n')).toEqual([[true, -6327]]);
  const desjardins = 'Visa Exemple **** 1234,,,2026/11/03,001,DEMO SHOP LAVAL QC,,,,,,12.00,\n';
  expect(await cards(desjardins)).toEqual([[true, -1200]]);
});

test('each transaction keeps the bank line it came from', async () => {
  const file = await read('Date,Description,Amount\n2026-11-01, Demo ,5\n');
  expect(file.transactions[0].source).toEqual(['2026-11-01', ' Demo ', '5']);
});
