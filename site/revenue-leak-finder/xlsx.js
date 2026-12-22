// Reading Excel workbooks (.xlsx) with what the browser already has: an .xlsx file is a zip of XML files.
// Only cell values are read. Formulas, macros and links in the file are never run or followed.
import { MAX_ROWS } from './table.js';

/** Most unpacked data read from one file, so a tiny file that unpacks to gigabytes can't freeze the tab. */
const MAX_UNPACKED = 80 * 1024 * 1024;
/** Excel's own column limit. */
const MAX_COLUMNS = 16_384;

/**
 * @typedef {{ method: number, start: number, size: number }} Entry a file inside the zip
 * @typedef {{ name: string, records: string[][] }} Sheet
 */

/** @param {Uint8Array} bytes */
export const isZip = (bytes) => bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;

/** The older .xls format, which is also how Excel saves a workbook with a password. @param {Uint8Array} bytes */
export const isOldExcel = (bytes) =>
  bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;

/**
 * Reads every visible sheet that has at least two rows.
 * @param {Uint8Array} bytes
 * @returns {Promise<Sheet[]>}
 */
export async function readWorkbook(bytes) {
  const entries = listEntries(bytes);
  let budget = MAX_UNPACKED;
  /** @param {string} path */
  const xml = async (path) => {
    const entry = entries.get(path);
    if (!entry) return null;
    const data = await unpack(bytes, entry, budget);
    budget -= data.length;
    return parseXml(new TextDecoder().decode(data));
  };

  const workbook = await xml('xl/workbook.xml');
  if (!workbook) throw new Error('not-excel');
  const links = await xml('xl/_rels/workbook.xml.rels');
  const targets = new Map(
    all(links, 'Relationship').map((link) => [link.getAttribute('Id'), link.getAttribute('Target') ?? '']),
  );
  const strings = all(await xml('xl/sharedStrings.xml'), 'si').map(textOf);
  const dateStyles = findDateStyles(await xml('xl/styles.xml'));
  const from1904 = all(workbook, 'workbookPr').some((node) =>
    ['1', 'true'].includes(node.getAttribute('date1904') ?? ''),
  );

  /** @type {Sheet[]} */
  const sheets = [];
  for (const node of all(workbook, 'sheet')) {
    if ((node.getAttribute('state') ?? 'visible') !== 'visible') continue;
    const id = [...node.attributes].find((attribute) => attribute.localName === 'id')?.value ?? '';
    const target = targets.get(id) ?? '';
    const sheet = await xml(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
    const records = readRows(sheet, strings, dateStyles, from1904);
    if (records.length > 1) sheets.push({ name: node.getAttribute('name') ?? '', records });
  }
  return sheets;
}

/**
 * Lists the files in the zip from the directory at its end.
 * @param {Uint8Array} bytes
 * @returns {Map<string, Entry>}
 */
function listEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  const earliest = Math.max(0, end - 65_535);
  while (end >= earliest && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < earliest) throw new Error('not-excel');
  /** @type {Map<string, Entry>} */
  const entries = new Map();
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left -= 1) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw new Error('not-excel');
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    entries.set(name, {
      method: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      start: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return entries;
}

/**
 * @param {Uint8Array} bytes
 * @param {Entry} entry
 * @param {number} budget most bytes to unpack
 * @returns {Promise<Uint8Array>}
 */
async function unpack(bytes, entry, budget) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (entry.start + 30 > bytes.length) throw new Error('not-excel');
  const from =
    entry.start + 30 + view.getUint16(entry.start + 26, true) + view.getUint16(entry.start + 28, true);
  const packed = bytes.slice(from, from + entry.size);
  if (entry.method === 0) {
    if (packed.length > budget) throw new Error('too-big');
    return packed;
  }
  if (entry.method !== 8) throw new Error('not-excel');
  const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  /** @type {Uint8Array[]} */
  const chunks = [];
  let size = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.length;
    if (size > budget) {
      await reader.cancel();
      throw new Error('too-big');
    }
    chunks.push(part.value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/** @param {string} text */
function parseXml(text) {
  // Excel never writes a DOCTYPE; one could define entities that grow without end.
  if (text.includes('<!DOCTYPE')) throw new Error('not-excel');
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) throw new Error('not-excel');
  return doc;
}

/**
 * Elements by name, whatever prefix the program that wrote the file used.
 * @param {Document | Element | null} node
 * @param {string} name
 * @returns {Element[]}
 */
const all = (node, name) => (node ? [...node.getElementsByTagNameNS('*', name)] : []);

/** Text of a cell, without the phonetic hints Japanese files carry. @param {Element} node */
const textOf = (node) =>
  all(node, 't')
    .filter((t) => t.parentElement?.localName !== 'rPh')
    .map((t) => t.textContent ?? '')
    .join('');

/**
 * Excel stores a date as a day count; only the cell's style says it is a date.
 * @param {Document | null} styles
 * @returns {Set<number>} the style numbers that show a date
 */
function findDateStyles(styles) {
  const custom = new Set(
    all(styles, 'numFmt')
      .filter((format) =>
        /[ymd]/i.test((format.getAttribute('formatCode') ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')),
      )
      .map((format) => Number(format.getAttribute('numFmtId'))),
  );
  /** @type {Set<number>} */
  const found = new Set();
  all(all(styles, 'cellXfs')[0] ?? null, 'xf').forEach((style, index) => {
    const format = Number(style.getAttribute('numFmtId'));
    if ((format >= 14 && format <= 17) || format === 22 || custom.has(format)) found.add(index);
  });
  return found;
}

/**
 * @param {Document | null} sheet
 * @param {string[]} strings
 * @param {Set<number>} dateStyles
 * @param {boolean} from1904 older Mac workbooks count days from 1904
 * @returns {string[][]} rows with at least one filled cell
 */
function readRows(sheet, strings, dateStyles, from1904) {
  /** @type {string[][]} */
  const records = [];
  for (const row of all(sheet, 'row')) {
    /** @type {string[]} */
    const record = [];
    for (const cell of row.children) {
      const column = columnIndex(cell.getAttribute('r')) ?? record.length;
      if (column >= MAX_COLUMNS) throw new Error('not-excel');
      while (record.length < column) record.push('');
      record[column] = cellText(cell, strings, dateStyles, from1904);
    }
    if (record.some((value) => value.trim() !== '')) records.push(record);
    if (records.length > MAX_ROWS + 1) throw new Error('too-many-rows');
  }
  return records;
}

/** "C7" → 2. @param {string | null} reference */
function columnIndex(reference) {
  const letters = /^[A-Z]{1,3}/.exec(reference ?? '')?.[0];
  if (!letters) return null;
  return [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

/**
 * @param {Element} cell
 * @param {string[]} strings
 * @param {Set<number>} dateStyles
 * @param {boolean} from1904
 */
function cellText(cell, strings, dateStyles, from1904) {
  const type = cell.getAttribute('t');
  if (type === 'inlineStr') return textOf(cell);
  const value = all(cell, 'v')[0]?.textContent ?? '';
  if (type === 's') return strings[Number(value)] ?? '';
  if ((type !== null && type !== 'n') || value === '') return value;
  const number = Number(value);
  if (!Number.isFinite(number)) return value;
  if (dateStyles.has(Number(cell.getAttribute('s') ?? 0))) {
    const days = Math.floor(number) - (from1904 ? 24_107 : 25_569);
    const date = new Date(days * 86_400_000);
    return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 10);
  }
  // 15 digits is what Excel shows: 1285.4999999999998 is 1285.5.
  return String(Number(number.toPrecision(15)));
}
