// What the exports of QuickBooks Online have in common: title lines above the column names, and a
// line with the date of the report under the data.
import { findColumns } from '../shared/columns.js';

/** Rows looked at to find the column names. */
const TOP_ROWS = 15;
/** "Thursday, October 15, 2026 09:00 AM GMT-04:00" or "… 01:56 PM GMTZ", with the accounting basis at times. */
const FOOTER = /\d:\d\d.*\bGMT|\b(accrual|cash) basis\b|comptabilité (de caisse|d'exercice)/i;

/**
 * @template {string} Kind
 * @param {string[][]} records raw rows, blank lines already dropped
 * @param {Record<Kind, RegExp[]>} names
 * @param {(found: Record<Kind, number>) => boolean} isHeader
 * @returns {{ columns: Record<Kind, number>, rows: string[][], titles: string[], footer: string } | null}
 */
export function readReport(records, names, isHeader) {
  if (records.length === 0) throw new Error('empty');
  const at = records.slice(0, TOP_ROWS).findIndex((row) => isHeader(findColumns(row, names)));
  if (at === -1) return null;
  const below = records.slice(at + 1);
  // Alone on its line, so a customer or a description with the same words isn't taken for it.
  const isFooter = (/** @type {string[]} */ row) => {
    const filled = row.filter((value) => value.trim() !== '');
    return filled.length === 1 && FOOTER.test(filled[0]);
  };
  return {
    columns: findColumns(records[at], names),
    rows: below.filter((row) => !isFooter(row)),
    titles: records.slice(0, at).map((row) => row.join(' ').trim()),
    footer: below.filter(isFooter).flat().join(' '),
  };
}

/** @param {string[]} row @param {number} index */
export const cellOf = (row, index) => (index > -1 ? (row[index] ?? '').trim() : '');
