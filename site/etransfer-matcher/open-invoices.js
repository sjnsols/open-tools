// Reading the list of unpaid invoices: an aging or open invoices report, or any list with an
// invoice number, a customer and the amount still owed.
import { parseCents } from '../revenue-leak-finder/matching.js';
import { orderIn, readDate } from '../shared/bank-file.js';
import { plain } from '../shared/text.js';

/**
 * @typedef {{ number: string, customer: string, cents: number, date: string }} Invoice
 * `cents` is what is still owed. `date` is YYYY-MM-DD, or '' when the list has none.
 * @typedef {{ number: number, customer: number, owed: number, date: number, type: number, status: number }} Columns
 * Column indexes, -1 when the list has no such column.
 * @typedef {{
 *   headers: string[],
 *   columns: Columns,
 *   invoices: Invoice[],
 *   paid: number,
 *   notInvoices: number,
 *   unreadable: number,
 * }} InvoiceList
 * `notInvoices` counts payments, credits and drafts, which nobody can pay.
 */

/** Rows looked at to find the column names, below the titles of a report. */
const TOP_ROWS = 15;

/** Column names, most specific first, English and French, without accents. */
const NAMES = {
  owed: [
    /(open balance|balance due|amount due|solde impaye|solde du|solde ouvert|montant du|a recevoir|unpaid|outstanding)/,
    /(balance|solde)/,
    /^(total|amount|montant)/,
    /(total|amount|montant)/,
  ],
  type: [/^(transaction type|type( de transaction| d'operation)?)$/],
  status: [/^(status|statut|etat)$/],
  customer: [/(customer|client)/, /^(name|nom|company|entreprise)$/],
  number: [
    /^(invoice|facture)( ?(#|no|n°|num|number|numero))?\.?$/,
    /(invoice|facture).*(#|no|num)/,
    /(no|n°|numero).*facture/,
    /^(num|no|n°|number|numero|#|doc.*)\.?$/,
  ],
  date: [/^(invoice date|date de facturation|date de (la )?facture|date)$/, /date/],
};

/** @param {string[]} row */
const filled = (row) => row.map((value) => value.trim()).filter(Boolean);

/**
 * @param {string[][]} records raw rows, blank lines already dropped
 * @param {Partial<Columns>} [chosen] columns picked by the person instead of the guess
 * @returns {InvoiceList}
 */
export function readOpenInvoices(records, chosen = {}) {
  const at = records.slice(0, TOP_ROWS).findIndex((row) => {
    const found = findColumns(row);
    return found.owed > -1 && found.number > -1;
  });
  if (at === -1) throw new Error('no-invoice-columns');
  const headers = records[at].map((name, index) => name.trim() || `(${index + 1})`);
  const columns = { ...findColumns(records[at]), ...chosen };
  const rows = records.slice(at + 1);
  if (rows.length === 0) throw new Error('empty');

  const list = {
    headers,
    columns,
    invoices: /** @type {Invoice[]} */ ([]),
    paid: 0,
    notInvoices: 0,
    unreadable: 0,
  };
  const order = orderIn(rows.map((row) => (row[columns.date] ?? '').trim())).order ?? 'mdy';
  /** @type {Set<string>} */
  const headings = new Set();
  let group = '';
  for (const row of rows) {
    const cells = filled(row);
    if (cells.length === 1 && headers.length > 2) {
      group = cells[0];
      headings.add(plain(group));
      continue;
    }
    if (isTotal(cells[0], headings)) continue;
    addInvoice(list, row, group, order);
  }
  // Without a customer column, the customers must be the group headings of the report.
  if (columns.customer === -1 && list.invoices.every((invoice) => invoice.customer === '')) {
    throw new Error('no-invoice-columns');
  }
  return list;
}

/**
 * @param {InvoiceList} list
 * @param {string[]} row
 * @param {string} group the heading above the row
 * @param {import('../shared/bank-file.js').DateOrder} order
 */
function addInvoice(list, row, group, order) {
  const { columns } = list;
  const cell = (/** @type {number} */ index) => (index > -1 ? (row[index] ?? '').trim() : '');
  const type = plain(cell(columns.type));
  const status = plain(cell(columns.status));
  if ((type !== '' && !/invoice|facture/.test(type)) || /draft|brouillon|void|annul/.test(status)) {
    list.notInvoices += 1;
    return;
  }
  const cents = parseCents(cell(columns.owed));
  if (cents === null) list.unreadable += 1;
  else if (cents === 0 || /^(paid|payee?)$/.test(status)) list.paid += 1;
  else if (cents < 0) list.notInvoices += 1;
  else {
    list.invoices.push({
      number: cell(columns.number),
      customer: columns.customer > -1 ? cell(columns.customer) : group,
      cents,
      date: readDate(cell(columns.date), order) ?? '',
    });
  }
}

/**
 * "TOTAL", or "Total for X" when X was a heading above: a customer can be called "Total Comfort".
 * @param {string} first
 * @param {Set<string>} headings
 */
function isTotal(first, headings) {
  const text = plain(first);
  if (/^(grand )?total( general)?:?$/.test(text)) return true;
  const group = /^total (?:for |de |des |pour )?(.+)$/.exec(text)?.[1];
  return group !== undefined && headings.has(group);
}

/** @param {string[]} header @returns {Columns} */
function findColumns(header) {
  const names = header.map((name) => plain(name).replace(/[._]/g, ' ').trim());
  /** @type {Set<number>} */
  const taken = new Set();
  const found = /** @type {Columns} */ ({});
  for (const [kind, patterns] of Object.entries(NAMES)) {
    let index = -1;
    for (const pattern of patterns) {
      index = names.findIndex((name, i) => !taken.has(i) && pattern.test(name));
      if (index > -1) break;
    }
    if (index > -1) taken.add(index);
    found[/** @type {keyof Columns} */ (kind)] = index;
  }
  return found;
}
