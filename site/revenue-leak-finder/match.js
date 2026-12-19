// Matching completed jobs to invoices. Pure functions, no page access, so the tests can call them directly.

/**
 * @typedef {{ ref: number, customer: number, date: number, amount: number }} JobColumns
 * Column indexes in the jobs file; -1 means "not in this file". `ref` is required.
 * @typedef {{ ref: number, number: number, amount: number, searchText: boolean }} InvoiceColumns
 * Column indexes in the invoices file. `ref` holds the job number, alone or inside a memo
 * (then `searchText` is true).
 * @typedef {{ row: string[], key: string }} KeyedRow
 * @typedef {{
 *   unbilled: string[][],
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

/**
 * Splits free text (a memo such as "Bon 1042 - entretien") into keys that could be job numbers.
 * Only words with a digit and at least 3 characters count, so a quantity like "2" can't match
 * job 2; amounts and dates are skipped. A comma between digits stays inside the word ("420,00").
 * @param {string} text
 * @returns {string[]}
 */
export function keysInText(text) {
  return text
    .replace(/,(?!\d)|(?<!\d),/g, ' ')
    .split(/[\s;:()[\]{}]+/)
    .filter((word) => word.length >= 3 && /\d/.test(word) && !NOT_A_JOB.test(word))
    .map(normalizeKey)
    .filter(Boolean);
}

/**
 * Reads an amount written the English or the French way: "$1,234.50", "1 234,50 $",
 * "(85.00)" for a credit. Returns cents, or null when the cell isn't an amount.
 * @param {string} value
 * @returns {number | null}
 */
export function parseCents(value) {
  let text = value.replace(/[\s\u00a0\u202f$€£]|CAD|USD/gi, '');
  let sign = 1;
  if (/^\(.*\)$/.test(text)) {
    sign = -1;
    text = text.slice(1, -1);
  }
  if (text.startsWith('-')) {
    sign = -sign;
    text = text.slice(1);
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
    /(memo|description|message|note|detail)/,
  ],
  invoiceNumber: [/(invoice|facture)\s*(#|no|n°|num|number|numero)?$/, /^(no|n°|numero) (de )?facture/],
  customer: [/(customer|client|company|entreprise|compagnie)/, /^(name|nom)$/],
  date: [/(completed|completion|termine|fin|done|finished)/, /date/],
  amount: [/^(total|amount|montant)/, /(total|amount|montant|price|prix|subtotal|sous-total)/],
};

/**
 * Guesses which column holds something, from its header name in English or French.
 * @param {string[]} headers
 * @param {keyof typeof PATTERNS} kind
 * @param {number[]} [taken] columns already used for something else
 * @returns {number} the column index, or -1
 */
export function guessColumn(headers, kind, taken = []) {
  const names = headers.map((h) =>
    h
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[._]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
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

/**
 * Finds completed jobs with no invoice, and invoices that point to no known job.
 * @param {string[][]} jobs data rows of the jobs file
 * @param {JobColumns} jobCols
 * @param {string[][]} invoices data rows of the invoices file
 * @param {InvoiceColumns} invoiceCols
 * @returns {Result}
 */
export function findUnbilled(jobs, jobCols, invoices, invoiceCols) {
  /** @type {KeyedRow[]} */
  const keyedJobs = [];
  let jobsWithoutRef = 0;
  for (const row of jobs) {
    const key = normalizeKey(cellAt(row, jobCols.ref));
    if (key) keyedJobs.push({ row, key });
    else jobsWithoutRef += 1;
  }
  const strictJobKeys = new Set(keyedJobs.map((job) => job.key));
  const looseJobKeys = new Set(keyedJobs.map((job) => looseKey(job.key)));

  // Each candidate is matched exactly first. The number-only fallback applies only when one
  // side has no letter prefix: invoice "1042" finds job "WO1042", invoice "WO1042" finds job
  // "1042", but invoice "A100" never finds job "B100".
  /** @type {Set<string>} */
  const billedStrict = new Set();
  /** @type {Set<string>} */
  const billedLoose = new Set();
  /** @type {string[][]} */
  const orphanInvoices = [];
  for (const row of invoices) {
    const text = cellAt(row, invoiceCols.ref);
    const whole = normalizeKey(text);
    const candidates = (invoiceCols.searchText ? [whole, ...keysInText(text)] : [whole]).filter(Boolean);
    let matched = false;
    for (const key of candidates) {
      const numberOnly = looseKey(key);
      if (strictJobKeys.has(key)) {
        billedStrict.add(key);
      } else if (numberOnly === key && looseJobKeys.has(key)) {
        billedLoose.add(key);
      } else if (numberOnly !== key && strictJobKeys.has(numberOnly)) {
        billedStrict.add(numberOnly);
      } else {
        continue;
      }
      matched = true;
    }
    if (!matched) orphanInvoices.push(row);
  }

  const unbilledJobs = keyedJobs.filter(
    (job) => !billedStrict.has(job.key) && !billedLoose.has(looseKey(job.key)),
  );
  let unbilledCents = null;
  let unreadableAmounts = 0;
  if (jobCols.amount > -1) {
    unbilledCents = 0;
    for (const job of unbilledJobs) {
      const cell = cellAt(job.row, jobCols.amount);
      if (cell.trim() === '') continue;
      const cents = parseCents(cell);
      if (cents === null) unreadableAmounts += 1;
      else unbilledCents += cents;
    }
  }
  return {
    unbilled: unbilledJobs.map((job) => job.row),
    orphanInvoices,
    jobCount: keyedJobs.length,
    jobsWithoutRef,
    unbilledCents,
    unreadableAmounts,
  };
}
