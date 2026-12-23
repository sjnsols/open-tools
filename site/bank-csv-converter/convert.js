// Turning bank transactions into the files QuickBooks Online and Wave accept. Pure functions, no page
// access. The rules come from their help pages; the README links to them.

/**
 * @typedef {import('../shared/bank-file.js').Transaction} Transaction
 * @typedef {{ target: 'quickbooks' | 'wave', columns: 3 | 4, lang: 'en' | 'fr', reverse: boolean }} Options
 * `lang` is the language of the QuickBooks account: French ones ask for French column names.
 * @typedef {{ account: string, currency: string, card: boolean, transactions: Transaction[] }} Account
 */

/** Most lines QuickBooks Online takes in one file. The column names are counted as one, to be safe. */
export const QUICKBOOKS_LINES = 1000;
/** Its largest file: 350 KB. */
export const QUICKBOOKS_BYTES = 350_000;

/**
 * One bank file can hold several accounts (Desjardins, RBC) or currencies. Each needs its own import.
 * @param {Transaction[]} transactions
 * @returns {Account[]}
 */
export function splitAccounts(transactions) {
  /** @type {Map<string, Account>} */
  const accounts = new Map();
  for (const transaction of transactions) {
    const { account, currency, card } = transaction;
    const key = JSON.stringify([account, currency]);
    const found = accounts.get(key) ?? { account, currency, card, transactions: [] };
    found.transactions.push(transaction);
    accounts.set(key, found);
  }
  return [...accounts.values()];
}

/**
 * The text of each file to import: one, or several when QuickBooks would refuse the length.
 * @param {Transaction[]} transactions of one account
 * @param {Options} options
 * @returns {string[]}
 */
export function makeFiles(transactions, options) {
  const inTwoColumns = options.target === 'quickbooks' && options.columns === 4;
  const amount = options.lang === 'fr' && options.target === 'quickbooks' ? 'Montant' : 'Amount';
  const header = toLine(['Date', 'Description', ...(inTwoColumns ? ['Credit', 'Debit'] : [amount])]);
  const limited = options.target === 'quickbooks';

  /** @type {string[][]} */
  const files = [];
  let size = Infinity;
  for (const transaction of transactions) {
    const line = toLine(toCells(transaction, options, inTwoColumns));
    let file = files[files.length - 1];
    if (!file || (limited && (file.length >= QUICKBOOKS_LINES || size + line.length > QUICKBOOKS_BYTES))) {
      file = [header];
      files.push(file);
      size = header.length;
    }
    file.push(line);
    size += line.length;
  }
  return files.map((lines) => lines.join(''));
}

/**
 * The cells of one line, as they are written in the file.
 * @param {Transaction} transaction
 * @param {Options} options
 * @param {boolean} [inTwoColumns]
 * @returns {string[]}
 */
export function toCells(transaction, options, inTwoColumns = false) {
  const { target, lang } = options;
  const cents = signedCents(transaction, options);
  const amounts = inTwoColumns
    ? [cents > 0 ? decimal(cents) : '', cents < 0 ? decimal(-cents) : '']
    : [decimal(cents)];
  const [year, month, day] = transaction.date.split('-');
  const date = target === 'wave' ? transaction.date : `${day}/${month}/${year}`;
  return [date, cleanDescription(transaction, lang), ...amounts];
}

/** @param {Transaction} transaction @param {Options} options */
function signedCents({ cents, card }, { target, reverse }) {
  // On a credit card, Wave wants purchases as positive amounts and payments as negative ones.
  const flip = (target === 'wave' && card) !== reverse;
  return flip ? -cents : cents;
}

/** Cents to "1285.50", without going through fractions. @param {number} cents */
function decimal(cents) {
  const digits = String(Math.abs(cents)).padStart(3, '0');
  return `${cents < 0 ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** Characters without an accent to remove, and what to write instead. @type {Record<string, string>} */
const PLAIN = {
  œ: 'oe',
  Œ: 'OE',
  æ: 'ae',
  Æ: 'AE',
  ø: 'o',
  Ø: 'O',
  ß: 'ss',
  '€': 'EUR',
  º: 'o',
  '°': 'o',
};

/**
 * A description both programs take: plain letters, so nothing turns into odd characters; never empty;
 * never only digits; and never something a spreadsheet would run as a formula.
 * @param {Pick<Transaction, 'description' | 'detail'>} transaction
 * @param {'en' | 'fr'} lang
 */
export function cleanDescription({ description, detail }, lang) {
  const parts = [description, detail].map(toAscii).filter(Boolean);
  if (parts.length === 2 && parts[0].toLowerCase() === parts[1].toLowerCase()) parts.pop();
  const text = parts.join(' - ').replace(/^[=+\-@\s]+/, '');
  if (text === '') return lang === 'fr' ? 'Sans description' : 'No description';
  return /[a-z]/i.test(text) ? text : `No. ${text}`;
}

/** @param {string} text */
function toAscii(text) {
  return (
    text
      .normalize('NFD')
      .replace(/[œŒæÆøØß€º°]/g, (letter) => PLAIN[letter])
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201c\u201d\u00ab\u00bb]/g, '"')
      .replace(/[\u2010-\u2015]/g, '-')
      .replace(/\s+/g, ' ')
      .replace(/[^\x20-\x7e]/g, '')
      // Desjardins writes names between slashes: "Virement Interac de /DEMO /".
      .replace(/ \/(?=\S)/g, ' ')
      .replace(/ ?\/ *$/, '')
      .trim()
  );
}

/** One CSV line. @param {string[]} cells */
const toLine = (cells) =>
  `${cells.map((cell) => (/[",]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)).join(',')}\r\n`;

/**
 * Adds each amount to the balance before it and compares with the balance the bank wrote. Banks sort
 * their files in different ways, so the order that agrees best is the one that counts.
 * @param {Transaction[]} transactions of one account
 * @returns {{ checked: number, wrong: number } | null} null when there are no balances to compare; the first
 * line isn't counted, since nothing comes before it
 */
export function checkBalances(transactions) {
  const lines = transactions.filter(({ balance }) => balance !== null);
  if (lines.length < 2 || lines.length < transactions.length) return null;
  const wrong = [lines, newestOfDayFirst(lines)]
    .flatMap((order) => [order, [...order].reverse()])
    .map(countWrong);
  return { checked: lines.length - 1, wrong: Math.min(...wrong) };
}

/** @param {Transaction[]} lines oldest first */
const countWrong = (lines) =>
  lines.filter(
    ({ balance, cents }, index) => index > 0 && balance !== (lines[index - 1].balance ?? 0) + cents,
  ).length;

/** Turns the lines of each day around, for banks that list days one way and lines the other. @param {Transaction[]} lines */
function newestOfDayFirst(lines) {
  /** @type {Transaction[][]} */
  const days = [];
  for (const line of lines) {
    const day = days[days.length - 1];
    if (day?.[0].date === line.date) day.unshift(line);
    else days.push([line]);
  }
  return days.flat();
}

/** @param {Transaction[]} transactions @param {string} today YYYY-MM-DD */
export const countFuture = (transactions, today) => transactions.filter(({ date }) => date > today).length;
