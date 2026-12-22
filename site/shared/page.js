// What every tool page needs: bilingual text, amounts, reading a dropped file, tables and downloads.
// Text from files is only ever placed with textContent, never as HTML.
import { MAX_BYTES, decode, toCsv } from '../revenue-leak-finder/table.js';
import { isOldExcel, isZip, readWorkbook } from '../revenue-leak-finder/xlsx.js';
import { parseRecords } from './csv.js';

/** Rows shown on screen; the downloads always have them all. */
export const SHOWN_ROWS = 300;

/**
 * @typedef {'en' | 'fr'} Lang
 * @typedef {readonly [en: string, fr: string]} Text the same words in both languages
 * @typedef {{ label: string | Node, value: string | Node, amount?: boolean }} Cell
 */

/**
 * @template {HTMLElement} T
 * @param {string} id
 * @param {new () => T} type
 * @returns {T}
 */
export function byId(id, type) {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`Missing #${id}`);
  return element;
}

export const isFrench = () => document.documentElement.lang === 'fr';

/**
 * A message in both languages; the stylesheet shows the one that matches the page.
 * @param {string} en
 * @param {string} fr
 * @returns {DocumentFragment}
 */
export function both(en, fr) {
  const fragment = document.createDocumentFragment();
  for (const [lang, text] of [
    ['en', en],
    ['fr', fr],
  ]) {
    const span = document.createElement('span');
    span.lang = lang;
    span.textContent = text;
    fragment.append(span);
  }
  return fragment;
}

/** @param {Lang} lang */
const locale = (lang) => (lang === 'fr' ? 'fr-CA' : 'en-CA');

/** @param {number} n @param {Lang} lang */
export const count = (n, lang) => n.toLocaleString(locale(lang));

/** "$1,285.50" or "1 285,50 $". @param {number} cents @param {Lang} lang */
export const dollars = (cents, lang) =>
  (cents / 100).toLocaleString(locale(lang), {
    style: 'currency',
    currency: 'CAD',
    currencyDisplay: 'narrowSymbol',
  });

/** An amount in both languages. @param {number} cents */
export const amount = (cents) => both(dollars(cents, 'en'), dollars(cents, 'fr'));

/** "1 invoice" or "2 invoices". @param {number} n @param {Lang} lang @param {string} one @param {string} many */
export const plural = (n, lang, one, many) =>
  // Zero is singular in French, plural in English.
  `${count(n, lang)} ${n === 1 || (n === 0 && lang === 'fr') ? one : many}`;

/** @type {Record<string, Text>} */
const PROBLEMS = {
  'too-big': [
    'This file is over 25 MB. Export a shorter period.',
    'Ce fichier dépasse 25 Mo. Exportez une période plus courte.',
  ],
  'too-many-rows': [
    'This file has over 200,000 rows. Export a shorter period.',
    'Ce fichier a plus de 200 000 lignes. Exportez une période plus courte.',
  ],
  'unclosed-quote': [
    'A quotation mark is never closed, so the rows after it would be lost. Check the file in a spreadsheet and export it again.',
    "Un guillemet n'est jamais fermé : les lignes suivantes seraient perdues. Vérifiez le fichier dans un tableur et exportez-le de nouveau.",
  ],
  empty: ['No data rows found in this file.', 'Aucune ligne de données dans ce fichier.'],
  pdf: [
    "This is a PDF, which can't be read here. Download the same list as CSV or Excel.",
    'Ce fichier est un PDF, qui ne peut pas être lu ici. Téléchargez la même liste en CSV ou en Excel.',
  ],
  'old-excel': [
    'This is an older Excel file (.xls) or one with a password. Open it in Excel, save it as .xlsx without a password, and add it again.',
    "C'est un ancien fichier Excel (.xls) ou un fichier avec mot de passe. Ouvrez-le dans Excel, enregistrez-le en .xlsx sans mot de passe et ajoutez-le de nouveau.",
  ],
};
/** @type {Text} */
const UNREADABLE = [
  "This file couldn't be read. Export it as CSV or Excel (.xlsx) and add it again.",
  "Ce fichier n'a pas pu être lu. Exportez-le en CSV ou en Excel (.xlsx) et ajoutez-le de nouveau.",
];

/**
 * @typedef {{
 *   use: (records: string[][], delimiter: string) => Text,
 *   forget: () => void,
 *   changed: () => void,
 *   replacing?: () => void,
 *   problems?: Record<string, Text>,
 * }} SourceOptions
 * `use` reads the rows and returns what to say about them, or throws an Error whose message is a
 * problem code. `forget` drops what `use` kept. `changed` runs after either. `replacing` runs before a
 * person's own file or rows are read, for example to clear an example.
 */

/**
 * Connects one drop area: `#<id>-file`, `#<id>-status`, `#<id>-sheet` and `#<id>-paste`.
 * @param {string} id
 * @param {SourceOptions} options
 */
export function fileSource(id, options) {
  const file = byId(`${id}-file`, HTMLInputElement);
  const status = byId(`${id}-status`, HTMLParagraphElement);
  const sheetField = byId(`${id}-sheet-field`, HTMLDivElement);
  const sheet = byId(`${id}-sheet`, HTMLSelectElement);
  const paste = byId(`${id}-paste`, HTMLTextAreaElement);
  /** @type {import('../revenue-leak-finder/xlsx.js').Sheet[]} */
  let sheets = [];
  let fileName = '';

  /** @param {string[][]} records @param {string} delimiter @param {Text} name */
  const read = (records, delimiter, name) => {
    try {
      const [en, fr] = options.use(records, delimiter);
      status.classList.remove('error');
      status.replaceChildren(both(`${name[0]}: ${en}`, `${name[1]} : ${fr}`));
    } catch (error) {
      fail(error);
      return;
    }
    options.changed();
  };

  /** @param {unknown} error */
  const fail = (error) => {
    const code = error instanceof Error ? error.message : '';
    const [en, fr] = options.problems?.[code] ?? PROBLEMS[code] ?? UNREADABLE;
    options.forget();
    status.classList.add('error');
    status.replaceChildren(both(en, fr));
    options.changed();
  };

  /** @param {File} picked */
  const readFile = async (picked) => {
    options.replacing?.();
    sheetField.hidden = true;
    fileName = picked.name;
    try {
      if (picked.size > MAX_BYTES) throw new Error('too-big');
      const bytes = new Uint8Array(await picked.arrayBuffer());
      if (isOldExcel(bytes)) throw new Error('old-excel');
      if (new TextDecoder().decode(bytes.subarray(0, 5)) === '%PDF-') throw new Error('pdf');
      if (!isZip(bytes)) {
        const { records, delimiter } = parseRecords(decode(bytes));
        read(records, delimiter, [fileName, fileName]);
        return;
      }
      sheets = await readWorkbook(bytes);
      if (sheets.length === 0) throw new Error('empty');
      sheet.replaceChildren(...sheets.map(({ name }, index) => new Option(name, String(index))));
      sheetField.hidden = sheets.length < 2;
      read(sheets[0].records, '', [fileName, fileName]);
    } catch (error) {
      fail(error);
    }
  };

  /** Reads text as if it were a file: pasted rows or an example. @param {string} text @param {Text} name */
  const readText = (text, name) => {
    sheetField.hidden = true;
    try {
      const { records, delimiter } = parseRecords(text);
      read(records, delimiter, name);
    } catch (error) {
      fail(error);
    }
  };

  file.addEventListener('change', () => {
    const picked = file.files?.[0];
    if (picked) void readFile(picked);
  });
  sheet.addEventListener('change', () => read(sheets[Number(sheet.value)].records, '', [fileName, fileName]));
  byId(`${id}-paste-use`, HTMLButtonElement).addEventListener('click', () => {
    const text = paste.value;
    options.replacing?.();
    paste.value = text;
    readText(text, ['Pasted rows', 'Lignes collées']);
  });

  return {
    readText,
    clear() {
      file.value = '';
      paste.value = '';
      sheetField.hidden = true;
      status.classList.remove('error');
      status.replaceChildren();
      options.forget();
    },
  };
}

/**
 * Shows up to SHOWN_ROWS rows as a table.
 * @param {string} id
 * @param {Cell[][]} rows
 */
export function renderTable(id, rows) {
  const holder = byId(id, HTMLDivElement);
  if (rows.length === 0) {
    holder.replaceChildren();
    return;
  }
  const table = document.createElement('table');
  const headRow = table.createTHead().insertRow();
  for (const { label, amount: isAmount } of rows[0]) {
    const th = document.createElement('th');
    th.scope = 'col';
    if (isAmount) th.className = 'num';
    th.append(label);
    headRow.append(th);
  }
  const body = table.createTBody();
  for (const row of rows.slice(0, SHOWN_ROWS)) {
    const tr = body.insertRow();
    for (const { value, amount: isAmount } of row) {
      const td = tr.insertCell();
      if (isAmount) td.className = 'num';
      td.append(value);
    }
  }
  holder.replaceChildren(table, ...moreNote(rows.length));
}

/** Says when only the first rows are on screen. @param {number} total */
export function moreNote(total) {
  if (total <= SHOWN_ROWS) return [];
  const note = document.createElement('p');
  note.className = 'note';
  note.append(
    both(
      `Showing the first ${SHOWN_ROWS} of ${count(total, 'en')}. The download has them all.`,
      `Affichage des ${SHOWN_ROWS} premiers sur ${count(total, 'fr')}. Le téléchargement les contient tous.`,
    ),
  );
  return [note];
}

/**
 * Fills a column picker. Optional pickers start with a blank choice.
 * @param {string} id
 * @param {string[]} headers
 * @param {number} selected
 * @param {boolean} optional
 */
export function fillSelect(id, headers, selected, optional) {
  const select = byId(id, HTMLSelectElement);
  const options = headers.map((name, index) => new Option(name, String(index)));
  if (optional) options.unshift(new Option('—', '-1'));
  select.replaceChildren(...options);
  select.value = String(selected);
}

/** The column chosen in a picker, or -1. @param {string} id */
export const pick = (id) => Number(byId(id, HTMLSelectElement).value || -1);

/**
 * Saves a file made in the page.
 * @param {string} name
 * @param {string | Uint8Array<ArrayBuffer>} content
 * @param {string} type
 */
export function saveFile(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Saves rows for a spreadsheet, with formulas neutralized. A French Excel expects semicolons.
 * @param {string} name
 * @param {string[]} headers
 * @param {string[][]} rows
 */
export function saveCsv(name, headers, rows) {
  saveFile(name, toCsv(headers, rows, isFrench() ? ';' : ','), 'text/csv;charset=utf-8');
}

/** An amount as a spreadsheet in the page's language expects it: 1285.50 or 1285,50. @param {number} cents */
export function csvAmount(cents) {
  const text = (cents / 100).toFixed(2);
  return isFrench() ? text.replace('.', ',') : text;
}
