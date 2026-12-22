// Reading a time sheet: one row per day, person or task, with whom to bill.
import { parseCents } from '../revenue-leak-finder/matching.js';
import { orderIn, readDate } from '../shared/bank-file.js';
import { findColumns } from '../shared/columns.js';
import { plain } from '../shared/text.js';
import { areExcelTimes, readMinutes } from './hours.js';

/**
 * @typedef {{
 *   date: string, customer: string, person: string, job: string, task: string,
 *   minutes: number, rateCents: number | null, cents: number | null,
 * }} Entry
 * `date` is YYYY-MM-DD or ''. `rateCents` is the rate written in the sheet, if any. `cents` is a fixed
 * amount, such as materials, billed as it is.
 * @typedef {{ entries: Entry[], notBillable: number, noCustomer: number, unreadable: number, excelTimes: boolean }} Timesheet
 */

/** Rows looked at to find the column names. */
const TOP_ROWS = 15;

const NAMES = {
  billable: [/^(billable|facturable)/],
  rate: [/(hourly rate|taux horaire|^rate|^taux)/],
  hours: [
    /^(billable )?(hours?|heures?|hrs?)\b/,
    /(hours|heures|duration|duree)/,
    /^(time|temps|quantity|quantite|qty|qte)$/,
  ],
  amount: [/^(amount|montant|cost|cout|price|prix)/],
  customer: [/(customer|client)/, /^(company|entreprise|compagnie|bill to|facturer a)$/],
  person: [
    /^(employee|employe|worker|technician|technicien|person|personne|staff|member|user|nom de l'employe)/,
    /^(name|nom)$/,
  ],
  job: [/^(job|project|projet|chantier|site|work order|bon de travail|mandat|travail)/],
  task: [/^(description|task|tache|notes?|details?|service|activity|activite|item|article)/],
  date: [/^(date|day|jour)/, /date/],
};

/** @param {string[][]} records raw rows, blank lines already dropped @returns {Timesheet} */
export function readTimesheet(records) {
  if (records.length === 0) throw new Error('empty');
  const headers = records.slice(0, TOP_ROWS).map((row) => findColumns(row, NAMES));
  const hasTime = (/** @type {typeof headers[0]} */ found) => found.hours > -1 || found.amount > -1;
  const at = headers.findIndex((found) => hasTime(found) && found.customer > -1);
  if (at === -1) throw new Error(headers.some(hasTime) ? 'no-customer-column' : 'no-hours');

  const columns = headers[at];
  const rows = records.slice(at + 1).filter((row) => !isTotal(row));
  const text = (/** @type {string[]} */ row, /** @type {keyof typeof NAMES} */ kind) =>
    columns[kind] > -1 ? (row[columns[kind]] ?? '').trim() : '';
  const excelTimes = areExcelTimes(rows.map((row) => text(row, 'hours')).filter(Boolean));
  const order = orderIn(rows.map((row) => text(row, 'date'))).order ?? 'mdy';

  /** @type {Timesheet} */
  const sheet = { entries: [], notBillable: 0, noCustomer: 0, unreadable: 0, excelTimes };
  for (const row of rows) {
    const cell = (/** @type {keyof typeof NAMES} */ kind) => text(row, kind);
    if (/^(no?|non|false|faux|0)$/.test(plain(cell('billable')))) sheet.notBillable += 1;
    else if (cell('customer') === '') sheet.noCustomer += 1;
    else {
      const worth = readWorth(cell('hours'), cell('rate'), cell('amount'), excelTimes);
      if (!worth) sheet.unreadable += 1;
      else {
        sheet.entries.push({
          date: readDate(cell('date'), order) ?? '',
          customer: cell('customer'),
          person: cell('person'),
          job: cell('job'),
          task: cell('task'),
          ...worth,
        });
      }
    }
  }
  if (rows.length === 0) throw new Error('empty');
  return sheet;
}

/**
 * What a row is worth: time at a rate, time at a rate to be chosen, or a fixed amount.
 * @param {string} hours
 * @param {string} rate
 * @param {string} amount
 * @param {boolean} excelTimes
 * @returns {Pick<Entry, 'minutes' | 'rateCents' | 'cents'> | null}
 */
function readWorth(hours, rate, amount, excelTimes) {
  const minutes = excelTimes ? Math.round(Number(hours) * 24 * 60) : readMinutes(hours);
  const rateCents = positive(parseCents(rate));
  const cents = positive(parseCents(amount));
  if (!minutes) return hours === '' && cents ? { minutes: 0, rateCents: null, cents } : null;
  if (rateCents || !cents) return { minutes, rateCents, cents: null };
  // Hours and an amount without a rate: keep the amount the person wrote.
  const found = Math.round((cents * 60) / minutes);
  return found * minutes === cents * 60
    ? { minutes, rateCents: found, cents: null }
    : { minutes: 0, rateCents: null, cents };
}

/** @param {number | null} cents */
const positive = (cents) => (cents !== null && cents > 0 ? cents : null);

/** @param {string[]} row */
const isTotal = (row) =>
  /^(grand |sous-|sub-?)?total\b/.test(plain(row.find((value) => value.trim() !== '') ?? ''));
