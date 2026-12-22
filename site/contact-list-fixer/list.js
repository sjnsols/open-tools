// Cleaning a whole contact list: what one cell can't tell alone (which province a row is in, which rows
// are the same contact).
import { nameKey } from '../shared/names.js';
import { plain } from '../shared/text.js';
import { fixCell, officialCity, postalProvinces, provinceCode } from './fixes.js';

/**
 * @typedef {import('./fixes.js').Kind} Kind
 * @typedef {import('./fixes.js').Problem} Problem
 * @typedef {'email' | 'neq' | 'gst' | 'qst' | 'phone' | 'postal'} Reason
 * @typedef {{ row: number, column: number, before: string, after: string, spaces: boolean }} Change
 *   `row` counts in the cleaned list; `spaces` when only spaces differ
 * @typedef {{ row: number, column: number, value: string, problem: Problem }} Check
 * @typedef {{ rows: number[], reasons: Reason[] }} Duplicate
 * @typedef {Required<import('./fixes.js').Formats> & { dropCopies: boolean }} Options
 * @typedef {{ rows: string[][], changes: Change[], checks: Check[], duplicates: Duplicate[], copies: number }} Result
 */

const ZIP = /^\d{5}(-\d{4})?$/;
const CANADA = /^(canada|can|ca)$/;

/**
 * Rows with another country, or a United States ZIP code: their postal code and state are left alone.
 * @param {string[]} row
 * @param {Kind[]} kinds
 */
function isForeign(row, kinds) {
  return kinds.some((kind, column) => {
    const text = (row[column] ?? '').trim();
    if (kind === 'postal') return ZIP.test(text);
    return kind === 'country' && text !== '' && !CANADA.test(plain(text));
  });
}

/** The first filled cell of a kind. @param {string[]} row @param {Kind[]} kinds @param {Kind} kind */
const cellOf = (row, kinds, kind) =>
  row.find((value, column) => kinds[column] === kind && value !== '') ?? '';

/**
 * @param {string[]} raw
 * @param {Kind[]} kinds
 * @param {Options} options
 * @returns {{ row: string[], problems: (Problem | undefined)[] }}
 */
function fixRow(raw, kinds, options) {
  const foreign = isForeign(raw, kinds);
  /** @type {(Problem | undefined)[]} */
  const problems = [];
  const row = kinds.map((kind, column) => {
    const placeOnly = foreign && (kind === 'postal' || kind === 'province');
    const { value, problem } = fixCell(placeOnly ? 'other' : kind, raw[column] ?? '', options);
    problems[column] = problem;
    return value;
  });
  if (foreign) return { row, problems };

  const province = provinceCode(cellOf(row, kinds, 'province'));
  const possible = postalProvinces(cellOf(row, kinds, 'postal'));
  const inQuebec = province === 'QC' || (province === '' && possible.join() === 'QC');
  kinds.forEach((kind, column) => {
    if (kind === 'city' && inQuebec) row[column] = officialCity(row[column]);
    if (kind === 'postal' && !problems[column] && row[column] !== '' && province !== '') {
      if (!postalProvinces(row[column]).includes(province)) problems[column] = 'postal-province';
    }
  });
  return { row, problems };
}

/**
 * @param {string[][]} raw
 * @param {Kind[]} kinds what each column holds
 * @param {Options} options
 * @returns {Result}
 */
export function fixList(raw, kinds, options) {
  /** @type {Result} */
  const result = { rows: [], changes: [], checks: [], duplicates: [], copies: 0 };
  /** @type {Set<string>} */
  const seen = new Set();
  for (const original of raw) {
    const { row, problems } = fixRow(original, kinds, options);
    const whole = JSON.stringify(row);
    if (options.dropCopies && seen.has(whole)) {
      result.copies += 1;
      continue;
    }
    seen.add(whole);
    const index = result.rows.push(row) - 1;
    row.forEach((after, column) => {
      const before = original[column] ?? '';
      if (after !== before) {
        const spaces = after === before.replace(/\s+/g, ' ').trim();
        result.changes.push({ row: index, column, before, after, spaces });
      }
      const problem = problems[column];
      if (problem) result.checks.push({ row: index, column, value: after, problem });
    });
  }
  result.duplicates = findDuplicates(
    result.rows,
    kinds,
    new Set(result.checks.map((c) => `${c.row}:${c.column}`)),
  );
  return result;
}

/* ---------- possible duplicates ---------- */

/** The person a row names, ready to compare; '' for a company alone. @param {string[]} row @param {Kind[]} kinds */
const personOf = (row, kinds) =>
  nameKey(row.filter((_, column) => ['first', 'last', 'person'].includes(kinds[column])).join(' '));

/**
 * What identifies a row: rows sharing one of these keys may be the same contact.
 * @param {string[]} row
 * @param {Kind[]} kinds
 * @param {string} person
 * @param {(column: number) => boolean} isWrong cells with a problem identify nobody
 * @returns {{ reason: Reason, key: string }[]}
 */
function identities(row, kinds, person, isWrong) {
  /** @type {{ reason: Reason, key: string }[]} */
  const found = [];
  const name = nameKey(cellOf(row, kinds, 'company')) || person;
  row.forEach((value, column) => {
    const kind = kinds[column];
    if (value === '' || isWrong(column)) return;
    if (kind === 'email' || kind === 'neq') found.push({ reason: kind, key: value });
    if (kind === 'gst') found.push({ reason: kind, key: value.slice(0, 9) });
    if (kind === 'qst') found.push({ reason: kind, key: value.slice(0, 10) });
    if (name === '') return;
    if (kind === 'postal') found.push({ reason: kind, key: `${name}|${value}` });
    if (kind === 'phone') found.push({ reason: kind, key: `${name}|${value.replace(/\D/g, '')}` });
  });
  return found;
}

/**
 * Groups rows that share an identity, directly or through another row. Two different people at the same
 * company are not duplicates, unless they share an email.
 * @param {string[][]} rows
 * @param {Kind[]} kinds
 * @param {Set<string>} wrong cells with a problem, as "row:column"
 * @returns {Duplicate[]}
 */
function findDuplicates(rows, kinds, wrong) {
  const parent = rows.map((_, index) => index);
  /** @param {number} index @returns {number} */
  const root = (index) => {
    let top = index;
    while (parent[top] !== top) top = parent[top];
    while (parent[index] !== top) [parent[index], index] = [top, parent[index]];
    return top;
  };
  /** For each key, the first row of each person who has it. @type {Map<string, Map<string, number>>} */
  const holders = new Map();
  /** @type {{ row: number, reason: Reason }[]} */
  const links = [];
  rows.forEach((row, index) => {
    const person = personOf(row, kinds);
    for (const { reason, key } of identities(row, kinds, person, (column) =>
      wrong.has(`${index}:${column}`),
    )) {
      const id = `${reason}|${key}`;
      const people = holders.get(id) ?? new Map();
      holders.set(id, people);
      const anyone = reason === 'email' || person === '';
      const match =
        people.get(person) ?? people.get('') ?? (anyone ? people.values().next().value : undefined);
      if (match !== undefined) {
        parent[root(index)] = root(match);
        links.push({ row: index, reason });
      }
      if (!people.has(person)) people.set(person, index);
    }
  });
  /** @type {Map<number, Duplicate>} */
  const groups = new Map();
  for (const { row, reason } of links) {
    const group = groups.get(root(row)) ?? { rows: [], reasons: [] };
    if (!group.reasons.includes(reason)) group.reasons.push(reason);
    groups.set(root(row), group);
  }
  rows.forEach((_, index) => groups.get(root(index))?.rows.push(index));
  return [...groups.values()].sort((a, b) => a.rows[0] - b.rows[0]);
}
