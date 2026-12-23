// From time entries to invoices: who is billed, for which lines, with which taxes.
import { plain } from '../shared/text.js';
import { taxesOn } from './taxes.js';

/**
 * @typedef {import('./timesheet.js').Entry} Entry
 * @typedef {{
 *   rates: Map<string, number>, perJob: boolean, lines: 'person' | 'job' | 'day',
 *   region: import('./taxes.js').Region, firstNumber: string, date: string, days: number, item: string,
 * }} Settings
 * `rates` holds cents per hour for each person, and under '' for everyone else.
 * @typedef {{ description: string, quantity: number, rateCents: number, cents: number }} Line
 * `quantity` is in hundredths, as the invoice shows it.
 * @typedef {{
 *   number: string, customer: string, job: string, date: string, due: string, lines: Line[],
 *   subtotal: number, taxes: import('./taxes.js').Tax[], total: number, entries: Entry[],
 * }} Invoice
 */

/**
 * @param {Entry[]} entries
 * @param {Settings} settings
 * @returns {{ invoices: Invoice[], noRate: string[] }} `noRate` names the people whose time has no rate;
 * their hours are left out until there is one
 */
export function buildInvoices(entries, settings) {
  const { rates, perJob, region, firstNumber, date, days } = settings;
  /** @type {Set<string>} */
  const noRate = new Set();
  const billed = entries.flatMap((entry) => {
    if (entry.cents !== null) return [{ ...entry, rateCents: entry.cents }];
    const rateCents = entry.rateCents ?? rates.get(entry.person) ?? rates.get('') ?? 0;
    if (rateCents > 0) return [{ ...entry, rateCents }];
    noRate.add(entry.person);
    return [];
  });

  const groups = groupBy(billed, ({ customer, job }) => plain(customer) + (perJob ? `\n${plain(job)}` : ''));
  const invoices = groups.map((group, index) => {
    const lines = makeLines(group, settings);
    const subtotal = lines.reduce((sum, line) => sum + line.cents, 0);
    const taxes = taxesOn(subtotal, region);
    return {
      number: numberAfter(firstNumber, index),
      customer: group[0].customer,
      job: perJob ? group[0].job : '',
      date,
      due: addDays(date, days),
      lines,
      subtotal,
      taxes,
      total: taxes.reduce((sum, tax) => sum + tax.cents, subtotal),
      entries: group,
    };
  });
  return { invoices, noRate: [...noRate] };
}

/**
 * @param {(Entry & { rateCents: number })[]} entries of one invoice
 * @param {Settings} settings
 * @returns {Line[]}
 */
function makeLines(entries, { lines, item }) {
  const time = entries.filter(({ cents }) => cents === null);
  const by = {
    person: (/** @type {Entry} */ entry) => entry.person,
    job: (/** @type {Entry} */ entry) => entry.job,
    day: (/** @type {Entry} */ { date, person, job, task }) => [date, person, job, task].join('\n'),
  }[lines];
  // Time at two rates can't be one line: the rate shown would be wrong for both.
  const groups = groupBy(time, (entry) => `${by(entry)}\n${entry.rateCents}`);
  const timeLines = groups.map((group) => {
    const [{ date, person, job, task, rateCents }] = group;
    const what =
      lines === 'day' ? [date, person, job, task] : [lines === 'person' ? person : job, dateRange(group)];
    const minutes = group.reduce((sum, entry) => sum + entry.minutes, 0);
    // Two decimals, as on the invoice, so that quantity × rate is the amount people can check.
    const quantity = Math.round((minutes * 100) / 60);
    return {
      description: what.filter(Boolean).join(', ') || item,
      quantity,
      rateCents,
      cents: Math.floor((quantity * rateCents + 50) / 100),
    };
  });
  const amounts = entries
    .filter(({ cents }) => cents !== null)
    .map(({ job, task, rateCents }) => ({
      description: [job, task].filter(Boolean).join(', ') || item,
      quantity: 100,
      rateCents,
      cents: rateCents,
    }));
  return [...timeLines, ...amounts];
}

/** "2026-11-03", or "2026-11-03 – 2026-11-07". @param {Entry[]} entries */
function dateRange(entries) {
  const dates = entries
    .map(({ date }) => date)
    .filter(Boolean)
    .sort();
  const [first = '', last = ''] = [dates[0], dates[dates.length - 1]];
  return first === last ? first : `${first} – ${last}`;
}

/**
 * Groups in the order things first appear.
 * @template T
 * @param {T[]} items
 * @param {(item: T) => string} keyOf
 * @returns {T[][]}
 */
function groupBy(items, keyOf) {
  /** @type {Map<string, T[]>} */
  const groups = new Map();
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  return [...groups.values()];
}

/** "F-0099" and 1 → "F-0100". @param {string} first @param {number} count */
export function numberAfter(first, count) {
  const digits = /\d+$/.exec(first.trim())?.[0];
  if (!digits) return [first.trim(), String(count + 1)].filter(Boolean).join('-');
  const next = String(Number(digits) + count).padStart(digits.length, '0');
  return first.trim().slice(0, -digits.length) + next;
}

/** @param {string} date YYYY-MM-DD @param {number} days */
function addDays(date, days) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}
