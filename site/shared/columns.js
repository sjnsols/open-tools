// Finding columns by their names, so a file works whatever its column order or language.
import { plain } from './text.js';

/**
 * @template {string} Kind
 * @param {string[]} header
 * @param {Record<Kind, RegExp[]>} names for each kind of column, patterns from the most to the least
 * specific, compared with the name in lower case and without accents. A column is used once, so list
 * the kinds that must win first.
 * @returns {Record<Kind, number>} column indexes, -1 when the file has no such column
 */
export function findColumns(header, names) {
  const found = /** @type {Record<Kind, number>} */ ({});
  const plainHeader = header.map((name) => plain(name).replace(/[._]/g, ' ').trim());
  /** @type {Set<number>} */
  const taken = new Set();
  for (const kind of /** @type {Kind[]} */ (Object.keys(names))) {
    let index = -1;
    for (const pattern of names[kind]) {
      index = plainHeader.findIndex((name, i) => !taken.has(i) && pattern.test(name));
      if (index > -1) break;
    }
    if (index > -1) taken.add(index);
    found[kind] = index;
  }
  return found;
}
