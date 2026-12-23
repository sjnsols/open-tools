// Reading Excel workbooks (.xlsx) with what the browser already has: an .xlsx file is a zip of XML files.
// Only cell values are read. Formulas, macros and links in the file are never run or followed.
import { MAX_ROWS } from './table.js';
import { all, parseXml } from './xml.js';

/** Most unpacked data read from one file, so a tiny file that unpacks to gigabytes can't freeze the tab. */
const MAX_UNPACKED = 80 * 1024 * 1024;
/** Columns read; what is further right is ignored. */
const MAX_COLUMNS = 256;
/** Most cells kept from one sheet, empty ones included, so a crafted file can't fill the memory. */
const MAX_CELLS = 5_000_000;

/**
 * @typedef {import('./xml.js').Node} Node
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
    all(links, 'Relationship').map((link) => [
      link.attributes.get('Id') ?? '',
      link.attributes.get('Target') ?? '',
    ]),
  );
  const strings = all(await xml('xl/sharedStrings.xml'), 'si').map(textOf);
  const styles = findStyles(await xml('xl/styles.xml'));
  const from1904 = all(workbook, 'workbookPr').some((node) =>
    ['1', 'true'].includes(node.attributes.get('date1904') ?? ''),
  );

  /** @type {Sheet[]} */
  const sheets = [];
  for (const node of all(workbook, 'sheet')) {
    if ((node.attributes.get('state') ?? 'visible') !== 'visible') continue;
    const id = node.attributes.get('id') ?? '';
    const target = targets.get(id) ?? '';
    const sheet = await xml(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
    const records = readRows(sheet, strings, styles, from1904);
    if (records.length > 1) sheets.push({ name: node.attributes.get('name') ?? '', records });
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

/** Text of a cell, without the phonetic hints Japanese files carry. @param {Node} node */
const textOf = (node) =>
  all(node, 't')
    .filter((t) => t.parent?.name !== 'rPh')
    .map((t) => t.text)
    .join('');

/**
 * Excel stores a date as a day count and a duration as a part of a day; only the cell's style says so.
 * @typedef {{ dates: Set<number>, times: Set<number> }} Styles the style numbers that show each
 * @param {Node | null} styles
 * @returns {Styles}
 */
function findStyles(styles) {
  // Numbers 14 to 22 and 46 are built into Excel; the others are described in the file.
  const dates = new Set([14, 15, 16, 17, 22]);
  const times = new Set([18, 19, 20, 21, 46]);
  for (const format of all(styles, 'numFmt')) {
    // Brackets hold a colour or a language, except in [h]:mm, where they mean "past 24 hours".
    const code = (format.attributes.get('formatCode') ?? '').replace(
      /"[^"]*"|\[(?!(?:h+|m+|s+)\])[^\]]*\]|\\./gi,
      '',
    );
    const id = Number(format.attributes.get('numFmtId'));
    // "m" is a month, unless hours or seconds next to it make it minutes.
    if (/[yd]/i.test(code) || (/m/i.test(code) && !/[hs]/i.test(code))) dates.add(id);
    else if (/h/i.test(code)) times.add(id);
  }
  /** @type {Styles} */
  const found = { dates: new Set(), times: new Set() };
  all(all(styles, 'cellXfs')[0], 'xf').forEach((style, index) => {
    const format = Number(style.attributes.get('numFmtId'));
    if (dates.has(format)) found.dates.add(index);
    if (times.has(format)) found.times.add(index);
  });
  return found;
}

/**
 * @param {Node | null} sheet
 * @param {string[]} strings
 * @param {Styles} styles
 * @param {boolean} from1904 older Mac workbooks count days from 1904
 * @returns {string[][]} rows with at least one filled cell
 */
function readRows(sheet, strings, styles, from1904) {
  /** @type {string[][]} */
  const records = [];
  let cells = 0;
  for (const row of all(sheet, 'row')) {
    /** @type {string[]} */
    const record = [];
    for (const cell of row.children) {
      const column = columnIndex(cell.attributes.get('r')) ?? record.length;
      if (column >= MAX_COLUMNS) continue;
      while (record.length < column) record.push('');
      record[column] = cellText(cell, strings, styles, from1904);
    }
    if (record.some((value) => value.trim() !== '')) records.push(record);
    cells += record.length;
    if (cells > MAX_CELLS) throw new Error('too-many-rows');
    if (records.length > MAX_ROWS + 1) throw new Error('too-many-rows');
  }
  return records;
}

/** Longest duration read, in days: past it, the number is a moment, not a length of time. */
const MAX_DAYS = 1000;

/** "C7" → 2. @param {string | undefined} reference */
function columnIndex(reference) {
  const letters = /^[A-Z]{1,3}/.exec(reference ?? '')?.[0];
  if (!letters) return null;
  return [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

/**
 * @param {Node} cell
 * @param {string[]} strings
 * @param {Styles} styles
 * @param {boolean} from1904
 */
function cellText(cell, strings, styles, from1904) {
  const type = cell.attributes.get('t');
  if (type === 'inlineStr') return textOf(cell);
  // QuickBooks Online saves each figure of a report as a formula that is only a number, and its result
  // may be missing or 0. Any other formula counts for its saved result.
  const figure = /^=?(-?\d+(?:\.\d+)?)$/.exec(all(cell, 'f')[0]?.text.trim() ?? '')?.[1];
  const value = figure ?? all(cell, 'v')[0]?.text ?? '';
  if (type === 's') return strings[Number(value)] ?? '';
  if ((type !== undefined && type !== 'n') || value === '') return value;
  const number = Number(value);
  if (!Number.isFinite(number)) return value;
  const style = Number(cell.attributes.get('s') ?? 0);
  if (styles.times.has(style) && number >= 0 && number < MAX_DAYS) {
    // Shown the way the sheet shows it: 0.3125 is 7:30, and 1.3125 days are 31:30.
    const minutes = Math.round(number * 1440);
    return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
  }
  if (styles.dates.has(style)) {
    const days = Math.floor(number) - (from1904 ? 24_107 : 25_569);
    const date = new Date(days * 86_400_000);
    return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 10);
  }
  // 15 digits is what Excel shows: 1285.4999999999998 is 1285.5.
  return String(Number(number.toPrecision(15)));
}
