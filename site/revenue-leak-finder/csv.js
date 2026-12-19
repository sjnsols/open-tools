// Reading and writing CSV files exported by job apps and accounting software.
// Everything here works on bytes the browser already holds; nothing is sent anywhere.

/** Largest file accepted, so a wrong pick (a video, a backup) can't freeze the tab. */
export const MAX_BYTES = 25 * 1024 * 1024;
/** Most data rows read from one file. */
export const MAX_ROWS = 200_000;

/**
 * @typedef {{ headers: string[], rows: string[][], delimiter: string }} Table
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

/**
 * Picks the separator used on the header line: comma, semicolon (French Excel), tab or pipe.
 * @param {string} text
 * @returns {string}
 */
export function detectDelimiter(text) {
  const firstLine = text.split(/\r\n|\n|\r/, 1)[0].replace(/"[^"]*"/g, '');
  let best = ',';
  let bestCount = 0;
  for (const candidate of [',', ';', '\t', '|']) {
    const count = firstLine.split(candidate).length - 1;
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Parses CSV text (RFC 4180 quoting, any line ending). Blank lines are skipped.
 * The first row becomes the headers; blank or repeated header names get a unique name
 * so every column can be picked.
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

  const [headerRow = [], ...rows] = records;
  return { headers: uniqueHeaders(headerRow), rows, delimiter };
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
