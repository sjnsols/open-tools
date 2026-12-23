// Writing the invoices in the files QuickBooks Online and Wave Connect take.
import { neutralize } from '../revenue-leak-finder/table.js';
import { QUICKBOOKS_CODES, RATES } from './taxes.js';

/**
 * @typedef {import('./invoices.js').Invoice} Invoice
 * @typedef {import('./invoices.js').Settings} Settings
 */

/** Limits of one import in QuickBooks Online, from its help page. */
const MAX_INVOICES = 100;
const MAX_ROWS = 1000;

/** The headings of the sample file QuickBooks Online gives in Canada. */
const QUICKBOOKS_COLUMNS = [
  '*InvoiceNo',
  '*Customer',
  '*InvoiceDate',
  '*DueDate',
  'Terms',
  'Location',
  'Memo',
  'Item(Product/Service)',
  'ItemDescription',
  'ItemQuantity',
  'ItemRate',
  '*ItemAmount',
  '*ItemTaxCode',
  'ItemTaxAmount',
  'Currency',
  'Note to customer',
];
const WAVE_COLUMNS = [
  'Customer',
  'Invoice number',
  'Invoice date',
  'Due date',
  'Product',
  'Description',
  'Quantity',
  'Price',
  'Taxes',
];

/** Hundredths to "7.50": the same for cents and for hours. @param {number} hundredths */
const decimal = (hundredths) => (hundredths / 100).toFixed(2);

/** @param {string} date YYYY-MM-DD */
const dayFirst = (date) => date.split('-').reverse().join('/');

/**
 * Files of at most 100 invoices and 1,000 rows. An invoice is never cut in two, so one with more
 * than 1,000 lines gives a file QuickBooks refuses: choose fewer lines for it.
 * @param {Invoice[]} invoices
 * @param {Settings} settings
 * @returns {string[]}
 */
export function quickBooksFiles(invoices, { item, region }) {
  /** @type {{ invoices: number, rows: string[][] }[]} */
  const files = [];
  for (const { number, customer, job, date, due, lines } of invoices) {
    let file = files[files.length - 1];
    if (!file || file.invoices === MAX_INVOICES || file.rows.length + lines.length > MAX_ROWS) {
      file = { invoices: 0, rows: [] };
      files.push(file);
    }
    file.invoices += 1;
    for (const { description, quantity, rateCents, cents } of lines) {
      file.rows.push([
        number,
        customer,
        dayFirst(date),
        dayFirst(due),
        '',
        '',
        job,
        item,
        description,
        decimal(quantity),
        decimal(rateCents),
        decimal(cents),
        QUICKBOOKS_CODES[region],
        '',
        '',
        '',
      ]);
    }
  }
  return files.map(({ rows }) => toText([QUICKBOOKS_COLUMNS, ...rows]));
}

/**
 * Wave Connect makes one invoice of the rows that follow each other for a customer, and an empty row
 * starts the next one.
 * @param {Invoice[]} invoices
 * @param {Settings} settings
 */
export function waveFile(invoices, { item, region }) {
  const taxes = RATES[region].map(({ code }) => code).join(',');
  const rows = invoices.flatMap(({ number, customer, date, due, lines }, index) => [
    ...(index > 0 ? [WAVE_COLUMNS.map(() => '')] : []),
    ...lines.map(({ description, quantity, rateCents }) => [
      customer,
      number,
      date,
      due,
      item,
      description,
      decimal(quantity),
      decimal(rateCents),
      taxes,
    ]),
  ]);
  return toText([WAVE_COLUMNS, ...rows]);
}

/**
 * UTF-8 with a byte-order mark, so customer names with accents match. Commas and quotes stay in their
 * cell, and formulas are neutralized.
 * @param {string[][]} rows */
const toText = (rows) =>
  '\uFEFF' +
  rows
    .map((row) =>
      row.map(neutralize).map((cell) => (/[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)),
    )
    .map((row) => `${row.join(',')}\r\n`)
    .join('');
