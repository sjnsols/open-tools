// Splitting CSV text into raw rows. No row is treated as a header here: bank files often have none.

/** Most data rows read from one file. */
export const MAX_ROWS = 200_000;

/** Lines looked at to find the separator: reports can start with a few title lines. */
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
 * Splits CSV text (RFC 4180 quoting, any line ending). Blank lines are skipped.
 * @param {string} text
 * @returns {{ records: string[][], delimiter: string }}
 */
export function parseRecords(text) {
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
  return { records, delimiter };
}
