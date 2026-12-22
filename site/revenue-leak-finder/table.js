// Turning exported files (CSV text here, Excel in xlsx.js) into tables, and writing CSV files.
// Everything here works on bytes the browser already holds; nothing is sent anywhere.

/** Largest file accepted, so a wrong pick (a video, a backup) can't freeze the tab. */
export const MAX_BYTES = 25 * 1024 * 1024;
/** Most data rows read from one file. */
export const MAX_ROWS = 200_000;

/**
 * @typedef {{ headers: string[], rows: string[][], skipped: number, delimiter: string }} Table
 */

/**
 * Turns file bytes into text. Excel and older Windows software often save in
 * Windows-1252 or UTF-16 rather than UTF-8, so accents (Québec names) would
 * break if we assumed UTF-8.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Lines looked at to find the separator and the header row: reports can start with a few title lines. */
const TOP_LINES = 15;

/**
 * Picks the separator: comma, semicolon (French Excel), tab or pipe. The right one appears the same
 * number of times on most lines, title lines and commas inside sentences aside.
 * @param {string} text
 * @returns {string}
 */
export function detectDelimiter(text) {
  const lines = text.slice(0, 100_000).split(/\r\n|\n|\r/, TOP_LINES);
  let best = ',';
  let bestLines = 0;
  let bestCount = 0;
  for (const candidate of [',', ';', '\t', '|']) {
    /** @type {Map<number, number>} */
    const seen = new Map();
    for (const line of lines) {
      const count = line.replace(/"[^"]*"/g, '').split(candidate).length - 1;
      if (count > 0) seen.set(count, (seen.get(count) ?? 0) + 1);
    }
    for (const [count, times] of seen) {
      if (times > bestLines || (times === bestLines && count > bestCount)) {
        best = candidate;
        bestLines = times;
        bestCount = count;
      }
    }
  }
  return best;
}

/**
 * Parses CSV text (RFC 4180 quoting, any line ending). Blank lines are skipped.
 * @param {string} text
 * @returns {Table}
 */
export function parseCsv(text) {
  // Excel can write a first line such as "sep=;" that names the separator.
  const sepLine = /^sep=(.)\r?\n/i.exec(text);
  if (sepLine) text = text.slice(sepLine[0].length);
  const delimiter = sepLine ? sepLine[1] : detectDelimiter(text);
  /** @type {string[][]} */
  const records = [];
  /** @type {string[]} */
  let record = [];
  let field = '';
  let quoted = false;
  let i = 0;

  const endRecord = () => {
    record.push(field);
    field = '';
    if (record.some((value) => value.trim() !== '')) {
      if (records.length > MAX_ROWS) throw new RangeError('too-many-rows');
      records.push(record);
    }
    record = [];
  };

  while (i < text.length) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === '') {
      quoted = true;
    } else if (ch === delimiter) {
      record.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      endRecord();
    } else {
      field += ch;
    }
    i += 1;
  }
  if (quoted) throw new SyntaxError('unclosed-quote');
  if (field !== '' || record.length > 0) endRecord();

  return { ...toTable(records), delimiter };
}

/** @param {string[]} record */
const filled = (record) => record.filter((value) => value.trim() !== '');

/** Words found in the column names of job and invoice exports, English and French, without accents. */
const COLUMN_WORDS =
  /\b(jobs?|work orders?|wo|bon|ticket|visit|mandat|intervention|travail|customer|client|company|name|nom|date|completed|status|statut|etat|total|amount|montant|price|prix|balance|solde|invoice|facture|number|numero|num|no|ref|reference|memo|description|note|subject|objet|libelle|title|titre|type|due|echeance|tax|taxes)\b/;

/** How many cells of a row read like column names: short, no digits, a known word. @param {string[]} record */
const headerScore = (record) =>
  filled(record).filter((cell) => {
    const name = cell
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    return name.length <= 40 && !/\d/.test(name) && COLUMN_WORDS.test(name);
  }).length;

/**
 * The header is the row with the most known column names. When no row has two, it is the first one
 * about as wide as the data, which skips the title lines of a report.
 * @param {string[][]} top
 */
function findHeader(top) {
  const scores = top.map(headerScore);
  const best = Math.max(0, ...scores);
  if (best >= 2) return scores.indexOf(best);
  const widest = Math.max(0, ...top.map((record) => filled(record).length));
  return Math.max(
    0,
    top.findIndex((record) => filled(record).length >= Math.max(2, widest / 2)),
  );
}

/**
 * Finds the header row and drops what a report adds around the data: the title lines above it, group
 * headings, totals and the footer. QuickBooks, for one, puts its company name and dates on top.
 * `skipped` counts the lines dropped below the header, so the page can say so.
 * @param {string[][]} records rows with at least one filled cell
 * @returns {{ headers: string[], rows: string[][], skipped: number }}
 */
export function toTable(records) {
  const headerIndex = findHeader(records.slice(0, TOP_LINES));
  const headers = uniqueHeaders(records[headerIndex] ?? []);
  /** @type {Set<string>} */
  const headings = new Set();
  const below = records.slice(headerIndex + 1);
  const rows = below.filter((record) => !isReportLine(record, headers.length, headings));
  return { headers, rows, skipped: below.length - rows.length };
}

/**
 * A line a report adds, never one with data: a customer can be called "Total Comfort", so "Total X"
 * only counts as a total when "X" was a group heading above it.
 * @param {string[]} record
 * @param {number} width
 * @param {Set<string>} headings group headings seen so far
 */
function isReportLine(record, width, headings) {
  const cells = filled(record).map((cell) => cell.trim());
  const [first, ...rest] = cells;
  if (width > 2 && rest.length === 0 && (!/\d/.test(first) || first.length > 25)) {
    headings.add(first.toLowerCase());
    return true;
  }
  if (/^(grand |sub-?|sous-)?total( general| général)?:?$/i.test(first)) {
    return cells.length <= Math.max(2, width / 2);
  }
  const group = /^total (?:for |de |pour )?(.+)$/i.exec(first)?.[1];
  return group !== undefined && headings.has(group.toLowerCase());
}

/**
 * @param {string[]} raw
 * @returns {string[]}
 */
function uniqueHeaders(raw) {
  /** @type {Set<string>} */
  const seen = new Set();
  return raw.map((value, index) => {
    let name = value.trim() || `Column ${index + 1}`;
    let n = 2;
    while (seen.has(name)) {
      name = `${value.trim() || `Column ${index + 1}`} (${n})`;
      n += 1;
    }
    seen.add(name);
    return name;
  });
}

/**
 * Makes a cell safe to open in Excel, Sheets or LibreOffice: text starting with
 * = + - @ or a control character could run as a formula, so it gets a leading
 * apostrophe. Plain numbers (including negatives) are left as they are.
 * @param {string} value
 * @returns {string}
 */
export function neutralize(value) {
  if (/^-?\d+(?:[.,]\d+)?$/.test(value)) return value;
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/**
 * Builds CSV text for download: UTF-8 with a byte-order mark and CRLF line ends,
 * which Excel on Windows and macOS opens with accents intact. Pass the separator of the
 * source file, so a French Excel that expects semicolons opens it in columns.
 * @param {string[]} headers
 * @param {string[][]} rows
 * @param {string} [delimiter]
 * @returns {string}
 */
export function toCsv(headers, rows, delimiter = ',') {
  /** @param {string} value */
  const cell = (value) => {
    const safe = neutralize(value);
    return /["\r\n]/.test(safe) || safe.includes(delimiter) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const lines = [headers, ...rows].map((row) => row.map(cell).join(delimiter));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
