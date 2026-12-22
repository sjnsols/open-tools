// A trial balance from QuickBooks Online, read to the cent, for the opening journal entry in Wave.
import { parseCents } from '../revenue-leak-finder/matching.js';
import { plain } from '../shared/text.js';
import { cellOf, readReport } from './report.js';

/**
 * @typedef {'account' | 'receivable' | 'payable' | 'tax'} Kind the accounts Wave fills by itself, apart
 * @typedef {{ account: string, debit: number, credit: number, kind: Kind }} Line amounts in cents
 * @typedef {{ lines: Line[], debit: number, credit: number, date: string, cash: boolean }} TrialBalance
 * `date` is written as in the report. `cash` is true when the report says it is on a cash basis.
 */

const NAMES = {
  debit: [/^(debit|debits)$/],
  credit: [/^(credit|credits)$/],
  account: [/^(account|compte|full name|account name|nom du compte)$/],
};

/** @param {string[][]} records @returns {TrialBalance} */
export function readTrialBalance(records) {
  const report = readReport(records, NAMES, (found) => found.debit > -1 && found.credit > -1);
  if (!report) throw new Error('no-balances');
  const { debit, credit } = report.columns;
  // QuickBooks leaves the name of the first column empty.
  const account = report.columns.account > -1 ? report.columns.account : 0;

  /** @type {Line[]} */
  const lines = [];
  for (const row of report.rows) {
    const name = cellOf(row, account);
    if (name === '' || /^total$/i.test(name)) continue;
    // One signed number: a negative debit is a credit.
    const cents = figure(cellOf(row, debit)) - figure(cellOf(row, credit));
    if (cents === 0) continue;
    lines.push({ account: name, debit: Math.max(cents, 0), credit: Math.max(-cents, 0), kind: kindOf(name) });
  }
  if (lines.length === 0) throw new Error('empty');
  const asOf = report.titles.join('\n').match(/(?:as of|as at|en date du|au)\s+(.*\d{4})/i);
  return {
    lines,
    debit: lines.reduce((sum, line) => sum + line.debit, 0),
    credit: lines.reduce((sum, line) => sum + line.credit, 0),
    date: asOf?.[1] ?? '',
    cash: /cash basis|comptabilité de caisse/i.test(report.footer),
  };
}

/** QuickBooks can write "=4010.00". @param {string} text */
const figure = (text) => parseCents(text.replace(/^=/, '')) ?? 0;

/** @param {string} account @returns {Kind} */
function kindOf(account) {
  const name = plain(account);
  if (/accounts receivable|comptes? (clients?|debiteurs?)|\(a\/r\)|\(c\/c\)/.test(name)) return 'receivable';
  if (/accounts payable|comptes? (fournisseurs?|crediteurs?)|\(a\/p\)|\(c\/f\)/.test(name)) return 'payable';
  if (/\b(gst|hst|qst|pst|tps|tvq|tvh)\b|sales tax|taxes? de vente/.test(name)) return 'tax';
  return 'account';
}
