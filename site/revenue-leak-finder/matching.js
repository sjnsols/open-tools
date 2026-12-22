// Matching completed jobs to invoices. Pure functions, no page access, so the tests can call them directly.

/**
 * @typedef {{ ref: number, customer: number, date: number, amount: number }} JobColumns
 * Column indexes in the jobs file; -1 means "not in this file". `ref` is required.
 * @typedef {{ ref: number, number: number, amount: number, searchText: boolean }} InvoiceColumns
 * Column indexes in the invoices file. `ref` holds the job number, alone or inside a memo
 * (then `searchText` is true).
 * @typedef {{ row: string[], jobCents: number, billedCents: number }} Shortfall
 * @typedef {{
 *   unbilled: string[][],
 *   shortfalls: Shortfall[],
 *   orphanInvoices: string[][],
 *   jobCount: number,
 *   jobsWithoutRef: number,
 *   unbilledCents: number | null,
 *   unreadableAmounts: number,
 * }} Result
 */

/**
 * Reduces a job or work order number to a comparable key: "WO-001042", "#1042 " and
 * "wo 1042" all become "WO1042" or "1042" consistently. Accents and case are ignored,
 * and leading zeros of the number part are dropped.
 * @param {string} value
 * @returns {string}
 */
export function normalizeKey(value) {
  const plain = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  return plain.replace(/(^|[A-Z])0+(?=\d)/g, '$1');
}

/**
 * The number part of a key with a letter prefix ("WO1042" → "1042"), so a job listed as
 * "1042" matches an invoice memo saying "WO-1042", and the other way around.
 * @param {string} key
 * @returns {string}
 */
export function looseKey(key) {
  return key.replace(/^[A-Z]+(?=\d+$)/, '');
}

/** Words in a memo that are amounts or dates, not job numbers: "420,00", "1285.50", "2026-11-03", "03/11/2026". */
const NOT_A_JOB = /^(?:\$?\d+[.,]\d{2}\$?|\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4})$/;

/** A 1- or 2-digit job number counts only right after a word such as "job", and not as a quantity. */
const SHORT_JOB =
  /\b(?:jobs?|wo|work order|bon|ticket|travail)\s*(?:#|no\.?|n°)?\s*(\d{1,2})\b(?![.,/-]\d)(?!\s*(?:h|hrs?|hours?|heures?|x)\b)/gi;

/**
 * Splits free text (a memo such as "Bon 1042 - entretien") into keys that could be job numbers.
 * Only words with a digit and at least 3 characters count, so a quantity like "2" can't match
 * job 2; amounts and dates are skipped. A comma between digits stays inside the word ("420,00").
 * Each word gives its whole key, then the numbers inside it ("1042/1043", "1044-repair"), to try
 * only when the whole word is not a known job.
 * @param {string} text
 * @returns {{ whole: string, parts: string[] }[]}
 */
export function keysInText(text) {
  const words = text
    .replace(/,(?!\d)|(?<!\d),/g, ' ')
    .split(/[\s;:()[\]{}]+/)
    .filter((word) => word.length >= 3 && /\d/.test(word) && !NOT_A_JOB.test(word))
    .map((word) => ({ whole: normalizeKey(word), parts: numbersInside(word) }));
  const short = [...text.matchAll(SHORT_JOB)].map((match) => ({ whole: normalizeKey(match[1]), parts: [] }));
  return [...words, ...short].filter((word) => word.whole !== '');
}

/**
 * "1042/1043" → 1042 and 1043; "1044-repair" → 1044. "A-100" stays whole: its number alone could be
 * another job's.
 * @param {string} word
 */
function numbersInside(word) {
  return word
    .split(/[/&+,|]/)
    .map((piece) => piece.replace(/(\d)[-_.]?[a-z\u00c0-\u024f][^\d]*$/i, '$1'))
    .filter((piece) => piece !== word && piece.length >= 3 && /\d/.test(piece))
    .map(normalizeKey);
}

/**
 * Reads an amount written the English or the French way: "$1,234.50", "1 234,50 $",
 * "(85.00)" for a credit. Returns cents, or null when the cell isn't an amount.
 * @param {string} value
 * @returns {number | null}
 */
export function parseCents(value) {
  let text = value.replace(/[\s\u00a0\u202f$€£]|CAD?|USD?/gi, '');
  let sign = 1;
  if (/^\(.*\)$/.test(text)) {
    sign = -1;
    text = text.slice(1, -1);
  }
  if (text.startsWith('-') || text.endsWith('-')) {
    sign = -sign;
    text = text.replace(/^-|-$/, '');
  }
  if (!/^[\d.,]+$/.test(text) || !/\d/.test(text)) return null;
  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  let normalized;
  if (lastComma > -1 && lastDot > -1) {
    const decimal = lastComma > lastDot ? ',' : '.';
    const thousands = decimal === ',' ? '.' : ',';
    normalized = text.split(thousands).join('').replace(decimal, '.');
  } else if (lastComma > -1) {
    normalized = /^\d{1,3}(,\d{3})+$/.test(text) ? text.replace(/,/g, '') : text.replace(',', '.');
  } else {
    normalized = /^\d{1,3}(\.\d{3}){2,}$/.test(text) ? text.replace(/\./g, '') : text;
  }
  if (!/^\d*\.?\d*$/.test(normalized)) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) ? sign * Math.round(amount * 100) : null;
}

/** Header names to look for, English and French, most specific first. */
const PATTERNS = {
  jobRef: [
    /^(job|work order|wo|bon de travail|bon|ticket|intervention|mandat|visit)\s*(#|no|n°|num|number|numero|id)?$/,
    /(job|work order|bon de travail|\bbon\b|ticket|intervention)/,
    /^(#|no|n°|num|number|numero|id|ref|reference)$/,
  ],
  invoiceRef: [
    /(job|work order|bon de travail|ticket|intervention|mandat)/,
    /^(ref|reference|po|p\.o\.)/,
    /(memo|description|message|note|detail|subject|objet|libelle|title|titre)/,
  ],
  invoiceNumber: [/(invoice|facture)\s*(#|no|n°|num|number|numero)?$/, /^(no|n°|numero) (de )?facture/],
  status: [/^(job |work order )?(status|statut|etat|stage)/, /(status|statut)$/],
  customer: [/(customer|client|company|entreprise|compagnie)/, /^(name|nom)$/],
  date: [/(completed|completion|termine|fin|done|finished)/, /date/],
  amount: [/^(total|amount|montant)/, /(total|amount|montant|price|prix|subtotal|sous-total)/],
};

/** Lower case, without accents. @param {string} value */
const plain = (value) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const DONE =
  /(complete|termine|done|finish|fini|closed|ferme|livre|delivered|invoic|factur|paid|paye|archive)/;
const NOT_DONE =
  /(incomplet|inacheve|\bun(finish|complet)|not |non |pas |in progress|en cours|partial|partiel)/;

/**
 * Which values of a status column mean the work is finished. When none is recognized, all of them:
 * better to show too many jobs than to hide some.
 * @param {string[]} values
 * @returns {string[]}
 */
export function finishedStatuses(values) {
  const done = values.filter((value) => DONE.test(plain(value)) && !NOT_DONE.test(plain(value)));
  return done.length > 0 ? done : values;
}

/**
 * Guesses which column holds something, from its header name in English or French.
 * @param {string[]} headers
 * @param {keyof typeof PATTERNS} kind
 * @param {number[]} [taken] columns already used for something else
 * @returns {number} the column index, or -1
 */
export function guessColumn(headers, kind, taken = []) {
  const names = headers.map((h) => plain(h).replace(/[._]/g, ' ').replace(/\s+/g, ' ').trim());
  for (const pattern of PATTERNS[kind]) {
    const index = names.findIndex((name, i) => !taken.includes(i) && pattern.test(name));
    if (index > -1) return index;
  }
  return -1;
}

/**
 * @param {string[]} row
 * @param {number} index
 * @returns {string}
 */
function cellAt(row, index) {
  return index > -1 ? (row[index] ?? '') : '';
}

/** A gap smaller than this is rounding, not missing money. */
const SMALLEST_GAP_CENTS = 100;

/**
 * Finds finished jobs with no invoice, jobs invoiced for less than their amount, and invoices that
 * point to no known job.
 * @param {string[][]} jobs data rows of the jobs file
 * @param {JobColumns} jobCols
 * @param {string[][]} invoices data rows of the invoices file
 * @param {InvoiceColumns} invoiceCols
 * @returns {Result}
 */
export function findUnbilled(jobs, jobCols, invoices, invoiceCols) {
  const keyedJobs = jobs
    .map((row) => ({ row, key: normalizeKey(cellAt(row, jobCols.ref)) }))
    .filter((job) => job.key !== '');
  const jobKeys = new Set(keyedJobs.map((job) => job.key));
  const bills = groupInvoices(jobKeys, invoices, invoiceCols);

  /** @type {Set<string>} */
  const billed = new Set();
  /** @type {string[][]} */
  const orphanInvoices = [];
  for (const bill of bills) {
    for (const key of bill.jobs) billed.add(key);
    if (bill.jobs.size === 0) orphanInvoices.push(...bill.rows);
  }

  const unbilled = keyedJobs.filter((job) => !billed.has(job.key)).map((job) => job.row);
  return {
    unbilled,
    shortfalls:
      jobCols.amount > -1 && invoiceCols.amount > -1 ? findShortfalls(keyedJobs, jobCols.amount, bills) : [],
    orphanInvoices,
    jobCount: keyedJobs.length,
    jobsWithoutRef: jobs.length - keyedJobs.length,
    ...addUp(unbilled, jobCols.amount),
  };
}

/**
 * @typedef {{ jobs: Set<string>, rows: string[][], cents: number | null }} Bill
 * One invoice: the known jobs it mentions, its rows, and its total (null when an amount can't be read).
 */

/**
 * Puts together the rows of each invoice (some exports have one row per line item) and finds the
 * jobs it mentions.
 * @param {Set<string>} jobKeys
 * @param {string[][]} invoices
 * @param {InvoiceColumns} cols
 * @returns {Bill[]}
 */
function groupInvoices(jobKeys, invoices, cols) {
  /** @type {Map<string, string[]>} */
  const byNumber = new Map();
  for (const key of jobKeys) {
    const number = looseKey(key);
    byNumber.set(number, [...(byNumber.get(number) ?? []), key]);
  }
  // An exact match comes first. The number-only fallback applies only when one side has no letter
  // prefix: invoice "1042" finds job "WO1042", invoice "WO1042" finds job "1042", but invoice
  // "A100" never finds job "B100".
  const jobsFor = (/** @type {string} */ key) => {
    if (jobKeys.has(key)) return [key];
    const number = looseKey(key);
    if (number === key) return byNumber.get(key) ?? [];
    return jobKeys.has(number) ? [number] : [];
  };

  /** @type {Map<string, Bill>} */
  const bills = new Map();
  // A row without an invoice number continues the invoice above it: some exports write it once.
  let above = '';
  invoices.forEach((row, index) => {
    above = cellAt(row, cols.number).trim() || above;
    const id = above || `row ${index}`;
    const bill = bills.get(id) ?? { jobs: new Set(), rows: [], cents: 0 };
    bills.set(id, bill);
    bill.rows.push(row);
    const cell = cellAt(row, cols.amount);
    const cents = cell.trim() === '' ? 0 : parseCents(cell);
    bill.cents = bill.cents === null || cents === null ? null : bill.cents + cents;
    const text = cellAt(row, cols.ref);
    const whole = normalizeKey(text);
    /** @type {{ whole: string, parts: string[] }[]} */
    const words = [{ whole, parts: [] }, ...(cols.searchText ? keysInText(text) : [])];
    for (const word of words) {
      const exact = word.whole ? jobsFor(word.whole) : [];
      const found = exact.length > 0 ? exact : word.parts.flatMap(jobsFor);
      for (const key of found) bill.jobs.add(key);
    }
  });
  return [...bills.values()];
}

/**
 * Jobs whose invoices add up to less than the job's amount. A job that shares an invoice with
 * another job, or has an amount that can't be read, is left out: there is no fair comparison.
 * @param {{ row: string[], key: string }[]} jobs
 * @param {number} amountColumn
 * @param {Bill[]} bills
 * @returns {Shortfall[]}
 */
function findShortfalls(jobs, amountColumn, bills) {
  /** @type {Map<string, number | null>} */
  const billedCents = new Map();
  for (const bill of bills) {
    for (const key of bill.jobs) {
      const before = billedCents.get(key);
      const comparable = bill.jobs.size === 1 && bill.cents !== null && before !== null;
      billedCents.set(key, comparable ? (before ?? 0) + (bill.cents ?? 0) : null);
    }
  }
  /** @type {Map<string, { row: string[], cents: number | null }>} */
  const byKey = new Map();
  for (const { row, key } of jobs) {
    const cents = parseCents(cellAt(row, amountColumn));
    const seen = byKey.get(key);
    if (!seen) byKey.set(key, { row, cents });
    else seen.cents = seen.cents === null || cents === null ? null : seen.cents + cents;
  }
  /** @type {Shortfall[]} */
  const found = [];
  for (const [key, job] of byKey) {
    const billed = billedCents.get(key);
    if (billed === undefined || billed === null || job.cents === null) continue;
    if (job.cents - billed >= SMALLEST_GAP_CENTS) {
      found.push({ row: job.row, jobCents: job.cents, billedCents: billed });
    }
  }
  return found;
}

/**
 * @param {string[][]} rows
 * @param {number} column -1 when the file has no amounts
 * @returns {{ unbilledCents: number | null, unreadableAmounts: number }}
 */
function addUp(rows, column) {
  if (column === -1) return { unbilledCents: null, unreadableAmounts: 0 };
  let unbilledCents = 0;
  let unreadableAmounts = 0;
  for (const row of rows) {
    const cell = cellAt(row, column);
    if (cell.trim() === '') continue;
    const cents = parseCents(cell);
    if (cents === null) unreadableAmounts += 1;
    else unbilledCents += cents;
  }
  return { unbilledCents, unreadableAmounts };
}
