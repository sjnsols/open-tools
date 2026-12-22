// Reading the transaction files banks let people download. Each bank has its own layout, and several
// (Desjardins, TD, CIBC) have no header row, so the first line is already a transaction.
import { parseCents } from '../revenue-leak-finder/matching.js';
import { plain } from './text.js';

/**
 * @typedef {'dmy' | 'mdy'} DateOrder
 * @typedef {{
 *   date: string,
 *   description: string,
 *   detail: string,
 *   cents: number,
 *   balance: number | null,
 *   account: string,
 *   currency: string,
 *   card: boolean,
 *   source: string[],
 * }} Transaction
 * `date` is YYYY-MM-DD. `cents` is positive when money comes in. `detail` is the second
 * description some banks give: the other party, or the message of an Interac transfer. `card` is
 * true for a credit card, and `source` holds the cells of the bank's line.
 * @typedef {{
 *   layout: string,
 *   columns: string[] | null,
 *   transactions: Transaction[],
 *   unreadable: number,
 *   dateOrder: DateOrder,
 *   ambiguousDates: boolean,
 * }} BankFile
 * `columns` is the header row, or null when the file has none. `unreadable` counts the lines left out.
 * @typedef {{
 *   date: string,
 *   description: string,
 *   detail?: string,
 *   out?: string,
 *   in?: string,
 *   amount?: string,
 *   type?: string,
 *   balance?: string,
 *   account?: string,
 *   currency?: string,
 *   card?: boolean,
 *   source: string[],
 * }} Line the cells of one line, still as text
 * @typedef {{ layout: string, columns: string[] | null, lines: Line[] }} Reading
 */

/** Rows looked at to find a header: banks can put a few lines of information above it. */
const TOP_ROWS = 15;

/** @param {string[]} row @param {number} index */
const cell = (row, index) => (index > -1 ? (row[index] ?? '').trim() : '');

/**
 * @param {string[][]} records raw rows, blank lines already dropped
 * @param {DateOrder} [order] how to read 03/04/2026 when nothing in the file settles it
 * @returns {BankFile}
 */
export function readBankRecords(records, order) {
  if (records.length === 0) throw new Error('empty');
  const reading = readDesjardins(records) ?? readWithoutHeader(records) ?? readWithHeader(records);
  if (!reading) throw new Error('not-bank');
  if (reading.lines.length === 0) throw new Error('empty');

  const evidence = orderIn(reading.lines.map((line) => line.date));
  const dateOrder = evidence.order ?? order ?? 'mdy';
  /** @type {Transaction[]} */
  const transactions = [];
  let unreadable = 0;
  for (const line of reading.lines) {
    const date = readDate(line.date, dateOrder);
    const cents = readAmount(line);
    if (date === null || cents === null) {
      unreadable += 1;
      continue;
    }
    transactions.push({
      date,
      description: line.description,
      detail: line.detail ?? '',
      cents,
      balance: line.balance ? parseCents(line.balance) : null,
      account: line.account ?? '',
      currency: line.currency ?? '',
      card: line.card ?? false,
      source: line.source,
    });
  }
  if (transactions.length === 0) throw new Error('not-bank');
  return {
    layout: reading.layout,
    columns: reading.columns,
    transactions,
    unreadable,
    dateOrder,
    // RBC always writes the month first. Anywhere else, 03/04 needs another line to settle it.
    ambiguousDates: evidence.numeric && evidence.order === null && reading.layout !== 'rbc',
  };
}

/** Money in one column with a sign, or in two columns. Null when there is none, or two. @param {Line} line */
function readAmount(line) {
  if (line.amount !== undefined) {
    const cents = parseCents(line.amount);
    if (cents === null) return null;
    // Some banks write "Debit" next to an amount without a sign.
    if (/^(debit|dt)$/.test(plain(line.type ?? ''))) return -Math.abs(cents);
    if (/^(credit|ct)$/.test(plain(line.type ?? ''))) return Math.abs(cents);
    return cents;
  }
  const moneyOut = parseCents(line.out ?? '') ?? 0;
  const moneyIn = parseCents(line.in ?? '') ?? 0;
  if ((moneyOut === 0) === (moneyIn === 0)) return null;
  // With only one column, its sign says which way the money went.
  if (line.in === undefined) return -moneyOut;
  return moneyOut === 0 ? Math.abs(moneyIn) : -Math.abs(moneyOut);
}

/**
 * Desjardins (AccèsD): no header, 14 or 16 columns, the date in the fourth. Descriptions aren't
 * quoted, so a comma in a shop's name shifts what follows: the shift is found from the empty and
 * numeric columns after it.
 * @param {string[][]} records
 * @returns {Reading | null}
 */
function readDesjardins(records) {
  const isRow = (/** @type {string[]} */ row) =>
    row.length >= 13 && /^\d{4}[/-]\d\d[/-]\d\d$/.test(cell(row, 3));
  if (!isRow(records[0])) return null;
  const isCard = records[0].length === 13;
  return {
    layout: isCard ? 'desjardins-card' : 'desjardins',
    columns: null,
    lines: records.map((row) => (isCard ? desjardinsCard(row) : desjardinsAccount(row))),
  };
}

/** @param {string[]} row @returns {Line} */
function desjardinsCard(row) {
  const shift = Math.max(0, row.length - 13);
  return {
    date: cell(row, 3),
    description: row
      .slice(5, 6 + shift)
      .join(',')
      .trim(),
    out: cell(row, 11 + shift),
    in: cell(row, 12 + shift),
    account: cell(row, 0),
    card: true,
    source: row,
  };
}

/** @param {string[]} row @returns {Line} */
function desjardinsAccount(row) {
  const isAmount = (/** @type {string} */ text) => text === '' || parseCents(text) !== null;
  let shift = 0;
  // A cheque number is digits. The two amount columns and the four loan columns after it are numbers
  // or empty, with one of the first two filled.
  const fits = (/** @type {number} */ by) =>
    /^\d*$/.test(cell(row, 6 + by)) &&
    [7, 8, 9, 10, 11, 12].every((i) => isAmount(cell(row, i + by))) &&
    [7, 8].filter((i) => cell(row, i + by) !== '').length === 1;
  while (!fits(shift) && row.length - shift > 14) shift += 1;
  if (!fits(shift)) shift = 0;
  return {
    date: cell(row, 3),
    description: row
      .slice(5, 6 + shift)
      .join(',')
      .trim(),
    detail: row
      .slice(15 + shift)
      .join(',')
      .trim(),
    out: cell(row, 7 + shift),
    in: cell(row, 8 + shift),
    balance: cell(row, 13 + shift) || cell(row, 14 + shift),
    account: [cell(row, 1), cell(row, 2)].filter(Boolean).join(' '),
    source: row,
  };
}

/**
 * TD, CIBC and older Scotiabank files: a date first, no header.
 * @param {string[][]} records
 * @returns {Reading | null}
 */
function readWithoutHeader(records) {
  const first = records[0];
  if (first.length < 3 || readDate(cell(first, 0), 'mdy') === null) {
    if (first.length < 3 || readDate(cell(first, 0), 'dmy') === null) return null;
  }
  const has = (/** @type {number} */ index) => (/** @type {string[]} */ row) =>
    cell(row, index) !== '' && parseCents(cell(row, index)) !== null;
  if (records.every(has(1))) {
    // Date, signed amount, an unused column, kind of transaction, description.
    const lines = records.map((row) => ({
      date: cell(row, 0),
      amount: cell(row, 1),
      description: cell(row, 4) || cell(row, 3),
      detail: cell(row, 4) ? cell(row, 3) : '',
      source: row,
    }));
    return { layout: 'no-header', columns: null, lines };
  }
  const width = Math.max(...records.slice(0, TOP_ROWS).map((row) => row.length));
  const both = records.filter((row) => has(2)(row) && has(3)(row)).length;
  if (width === 3 || both > records.length / 2) {
    // Date, description, signed amount, maybe a balance.
    const lines = records.map((row) => ({
      date: cell(row, 0),
      description: cell(row, 1),
      amount: cell(row, 2),
      balance: cell(row, 3),
      source: row,
    }));
    return { layout: 'no-header', columns: null, lines };
  }
  const isTd = /^\d\d\/\d\d\/\d{4}$/.test(cell(first, 0));
  const lines = records.map((row) => ({
    date: cell(row, 0),
    description: cell(row, 1),
    out: cell(row, 2),
    in: cell(row, 3),
    balance: isTd ? cell(row, 4) : '',
    // CIBC puts the number of a credit card there, with stars.
    card: cell(row, 4).includes('*'),
    account: cell(row, 4).includes('*') ? cell(row, 4) : '',
    source: row,
  }));
  return { layout: isTd ? 'td' : 'cibc', columns: null, lines };
}

/** Column names, English and French, without accents. */
const NAMES = {
  date: [/^(transaction date|date posted|date de (la )?transaction|date de l'operation)$/, /^date/, /date/],
  type: [/^(transaction type|type of transaction|type de transaction|type|cr\/dr|dr\/cr)$/],
  out: [
    /^(debits?|withdrawals?|retraits?|money out|paid out|charges?|achats?)\b/,
    /\b(debit|withdrawal|retrait)\b/,
  ],
  in: [/^(credits?|deposits?|depots?|money in|paid in|paiements?)\b/, /\b(credit|deposit|depot)\b/],
  amount: [/^(cad\$?|amount|montant)/, /(amount|montant)/],
  usd: [/^usd\$?$/],
  balance: [/(balance|solde)/],
  detail: [/^(description 2|sub-?description|sous-?description|message|memo|note)/],
  description: [
    /^description/,
    /(description|libelle|details?|payee|beneficiaire|operation|transaction|memo)/,
  ],
  accountType: [/^(account type|type de compte)$/],
  account: [/(account number|numero (de|du) compte|no de compte)/, /^(account|compte|card #)$/],
};

/**
 * Files with a header row: RBC, BMO, Scotiabank, and any export or spreadsheet with a date, a
 * description and amounts.
 * @param {string[][]} records
 * @returns {Reading | null}
 */
function readWithHeader(records) {
  const at = records.slice(0, TOP_ROWS).findIndex((row) => {
    const found = findColumns(row);
    return found.date > -1 && (found.amount > -1 || (found.out > -1 && found.in > -1));
  });
  if (at === -1) return null;
  const columns = records[at].map((name) => name.trim());
  const col = findColumns(columns);
  const names = columns.map(plain);
  const layout = names.includes('cad$')
    ? 'rbc'
    : names.includes('first bank card')
      ? 'bmo'
      : names.includes('sub-description')
        ? 'scotiabank'
        : 'headers';
  // On a card, BMO writes purchases as positive amounts.
  const isBmoCard = names.includes('item #') && names.includes('card #');
  const lines = records.slice(at + 1).map((row) => {
    const inUsd = cell(row, col.amount) === '' && cell(row, col.usd) !== '';
    /** @type {Line} */
    const line = {
      date: cell(row, col.date),
      description: cell(row, col.description),
      detail: cell(row, col.detail),
      balance: cell(row, col.balance),
      account: cell(row, col.account),
      type: cell(row, col.type),
      currency: col.usd > -1 ? (inUsd ? 'USD' : 'CAD') : '',
      card: isBmoCard || /visa|mastercard|credit|carte/.test(plain(cell(row, col.accountType))),
      source: row,
    };
    if (isBmoCard) line.out = cell(row, col.amount);
    else if (col.amount > -1) line.amount = cell(row, inUsd ? col.usd : col.amount);
    else Object.assign(line, { out: cell(row, col.out), in: cell(row, col.in) });
    return line;
  });
  return { layout, columns, lines };
}

/**
 * @param {string[]} header
 * @returns {Record<keyof typeof NAMES, number>} column indexes, -1 when the file has no such column
 */
function findColumns(header) {
  const names = header.map(plain);
  /** @type {Set<number>} */
  const taken = new Set();
  const found = /** @type {Record<keyof typeof NAMES, number>} */ ({});
  for (const [kind, patterns] of Object.entries(NAMES)) {
    let index = -1;
    for (const pattern of patterns) {
      index = names.findIndex((name, i) => !taken.has(i) && pattern.test(name));
      if (index > -1) break;
    }
    if (index > -1) taken.add(index);
    found[/** @type {keyof typeof NAMES} */ (kind)] = index;
  }
  return found;
}

const NUMERIC_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/;

/**
 * Looks for a day above 12, which settles whether the day or the month comes first.
 * @param {string[]} dates
 * @returns {{ numeric: boolean, order: DateOrder | null }}
 */
export function orderIn(dates) {
  let dayFirst = 0;
  let monthFirst = 0;
  let numeric = false;
  for (const text of dates) {
    const parts = NUMERIC_DATE.exec(text);
    if (!parts) continue;
    numeric = true;
    if (Number(parts[1]) > 12) dayFirst += 1;
    if (Number(parts[2]) > 12) monthFirst += 1;
  }
  if (dayFirst === 0 && monthFirst === 0) return { numeric, order: null };
  return { numeric, order: dayFirst >= monthFirst ? 'dmy' : 'mdy' };
}

/** First letters of the months, enough to tell them apart in English and French. */
const MONTHS = [
  'jan',
  'f[eé]?[bv]',
  'mar',
  'a[pv]r',
  'ma[iy]',
  'jui?n',
  'jui?l',
  'ao?u',
  'sep',
  'oct',
  'nov',
  'd[eé]?c',
].map((start) => new RegExp(`^${start}`));

/**
 * @param {string} text
 * @param {DateOrder} order
 * @returns {string | null} YYYY-MM-DD, or null when it isn't a real date
 */
export function readDate(text, order) {
  const value = plain(text);
  const iso = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})\b/.exec(value) ?? /^(\d{4})(\d\d)(\d\d)$/.exec(value);
  if (iso) return makeDate(iso[1], iso[2], iso[3]);
  const numeric = NUMERIC_DATE.exec(value);
  if (numeric) {
    const [day, month] = order === 'dmy' ? [numeric[1], numeric[2]] : [numeric[2], numeric[1]];
    return makeDate(numeric[3], month, day);
  }
  const named =
    /^(?<day>\d{1,2})(?:er|st|nd|rd|th)?[ -](?<month>[a-z]{3,})\.?,?[ -](?<year>\d{4})\b/.exec(value) ??
    /^(?<month>[a-z]{3,})\.? (?<day>\d{1,2}),? (?<year>\d{4})\b/.exec(value);
  if (!named?.groups) return null;
  const { day, month, year } = named.groups;
  const index = MONTHS.findIndex((pattern) => pattern.test(month));
  return index === -1 ? null : makeDate(year, String(index + 1), day);
}

/** @param {string} year @param {string} month @param {string} day */
function makeDate(year, month, day) {
  const full = year.length === 2 ? `20${year}` : year;
  const iso = `${full}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  // February 30 rolls over to March: not a real date.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}
