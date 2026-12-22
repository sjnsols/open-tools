// Page logic: read the two files, let people confirm the columns, show and download the result.
// Text from the files is only ever placed with textContent, never as HTML.
import { MAX_BYTES, decode, parseCsv, toCsv } from './csv.js';
import { findUnbilled, guessColumn, parseCents } from './match.js';
import { SAMPLE_INVOICES, SAMPLE_JOBS } from './samples.js';

/** Rows shown on screen; the download always has them all. */
const SHOWN_ROWS = 300;

/** @typedef {import('./csv.js').Table} Table */

/** @type {{ jobs: Table | null, invoices: Table | null }} */
const loaded = { jobs: null, invoices: null };
/** @type {import('./match.js').Result | null} */
let lastResult = null;

/**
 * @template {HTMLElement} T
 * @param {string} id
 * @param {new () => T} type
 * @returns {T}
 */
function byId(id, type) {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`Missing #${id}`);
  return element;
}

/**
 * A message in both languages; the stylesheet shows the one that matches the page.
 * @param {string} en
 * @param {string} fr
 * @returns {DocumentFragment}
 */
function both(en, fr) {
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

/**
 * @param {number} n
 * @param {'en' | 'fr'} lang
 */
const count = (n, lang) => n.toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-CA');

/**
 * @param {number} cents
 * @param {'en' | 'fr'} lang
 */
const money = (cents, lang) =>
  (cents / 100).toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-CA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/**
 * Reads a picked file and reports problems in plain words instead of failing silently.
 * @param {'jobs' | 'invoices'} which
 * @param {File} file
 */
async function readFile(which, file) {
  const status = byId(`${which}-status`, HTMLParagraphElement);
  loaded[which] = null;
  status.classList.remove('error');
  try {
    if (file.size > MAX_BYTES) {
      throw new Error('too-big');
    }
    const table = parseCsv(decode(new Uint8Array(await file.arrayBuffer())));
    if (table.rows.length === 0) throw new Error('empty');
    loaded[which] = table;
    status.replaceChildren(
      both(
        `${file.name}: ${count(table.rows.length, 'en')} rows, ${table.headers.length} columns`,
        `${file.name} : ${count(table.rows.length, 'fr')} lignes, ${table.headers.length} colonnes`,
      ),
    );
  } catch (error) {
    status.classList.add('error');
    status.replaceChildren(problem(error instanceof Error ? error.message : ''));
  }
  refresh();
}

/**
 * @param {string} code
 * @returns {DocumentFragment}
 */
function problem(code) {
  if (code === 'too-big') {
    return both(
      'This file is over 25 MB. Export a shorter period.',
      'Ce fichier dépasse 25 Mo. Exportez une période plus courte.',
    );
  }
  if (code === 'too-many-rows') {
    return both(
      'This file has over 200,000 rows. Export a shorter period.',
      'Ce fichier a plus de 200 000 lignes. Exportez une période plus courte.',
    );
  }
  if (code === 'unclosed-quote') {
    return both(
      'A quotation mark is never closed, so the rows after it would be lost. Check the file in a spreadsheet and export it again.',
      "Un guillemet n'est jamais fermé : les lignes suivantes seraient perdues. Vérifiez le fichier dans un tableur et exportez-le de nouveau.",
    );
  }
  if (code === 'empty') {
    return both(
      'No data rows found. The file needs a header row and at least one row below it.',
      "Aucune ligne de données. Le fichier doit avoir une ligne d'en-tête et au moins une ligne en dessous.",
    );
  }
  return both("This file couldn't be read as CSV.", "Ce fichier n'a pas pu être lu comme un CSV.");
}

/**
 * Fills a column picker. Optional pickers start with a blank choice.
 * @param {string} id
 * @param {string[]} headers
 * @param {number} selected
 * @param {boolean} optional
 */
function fillSelect(id, headers, selected, optional) {
  const select = byId(id, HTMLSelectElement);
  const options = headers.map((name, index) => new Option(name, String(index)));
  if (optional) options.unshift(new Option('—', '-1'));
  select.replaceChildren(...options);
  select.value = String(selected > -1 ? selected : optional ? -1 : 0);
}

/** @param {string} id */
const pick = (id) => Number(byId(id, HTMLSelectElement).value);

/** Guesses the columns once both files are in, then runs the comparison. */
function refresh() {
  const { jobs, invoices } = loaded;
  const ready = jobs !== null && invoices !== null;
  byId('columns', HTMLElement).hidden = !ready;
  byId('results', HTMLElement).hidden = !ready;
  if (!ready) return;

  const jobRef = guessColumn(jobs.headers, 'jobRef');
  fillSelect('job-ref', jobs.headers, jobRef, false);
  fillSelect('job-customer', jobs.headers, guessColumn(jobs.headers, 'customer', [jobRef]), true);
  fillSelect('job-date', jobs.headers, guessColumn(jobs.headers, 'date', [jobRef]), true);
  fillSelect('job-amount', jobs.headers, guessColumn(jobs.headers, 'amount', [jobRef]), true);

  const invoiceNumber = guessColumn(invoices.headers, 'invoiceNumber');
  const invoiceRef = guessColumn(invoices.headers, 'invoiceRef', [invoiceNumber]);
  fillSelect('invoice-ref', invoices.headers, invoiceRef, false);
  fillSelect('invoice-number', invoices.headers, invoiceNumber, true);
  fillSelect('invoice-amount', invoices.headers, guessColumn(invoices.headers, 'amount', [invoiceRef]), true);
  compare();
}

/** Runs the match with the chosen columns and shows the result. */
function compare() {
  const { jobs, invoices } = loaded;
  if (!jobs || !invoices) return;
  const jobCols = {
    ref: pick('job-ref'),
    customer: pick('job-customer'),
    date: pick('job-date'),
    amount: pick('job-amount'),
  };
  const invoiceCols = {
    ref: pick('invoice-ref'),
    number: pick('invoice-number'),
    amount: pick('invoice-amount'),
    searchText: byId('search-text', HTMLInputElement).checked,
  };
  const result = findUnbilled(jobs.rows, jobCols, invoices.rows, invoiceCols);
  lastResult = result;

  const summary = byId('summary', HTMLParagraphElement);
  const n = result.unbilled.length;
  const total = result.jobCount;
  let en =
    n === 1
      ? `1 of ${count(total, 'en')} jobs has no matching invoice.`
      : `${count(n, 'en')} of ${count(total, 'en')} jobs have no matching invoice.`;
  let fr =
    n === 1
      ? `1 travail sur ${count(total, 'fr')} n'a aucune facture correspondante.`
      : `${count(n, 'fr')} travaux sur ${count(total, 'fr')} n'ont aucune facture correspondante.`;
  if (result.unbilledCents !== null && n > 0) {
    en += ` Their total in the jobs file: ${money(result.unbilledCents, 'en')}.`;
    fr += ` Leur total dans le fichier des travaux : ${money(result.unbilledCents, 'fr')}.`;
  }
  if (result.unreadableAmounts > 0) {
    en += ` ${count(result.unreadableAmounts, 'en')} amounts couldn't be read and are left out of that total.`;
    fr += ` ${count(result.unreadableAmounts, 'fr')} montants illisibles ne sont pas inclus dans ce total.`;
  }
  if (result.jobsWithoutRef > 0) {
    en += ` ${count(result.jobsWithoutRef, 'en')} rows had no job number and were skipped.`;
    fr += ` ${count(result.jobsWithoutRef, 'fr')} lignes sans numéro de travail ont été ignorées.`;
  }
  summary.replaceChildren(both(en, fr));
  // The large figure: the money at stake, or the number of jobs when no amount could be read.
  // A total of zero falls back too: "0.00" would read as "nothing is missing".
  const amount = n > 0 && result.unbilledCents ? result.unbilledCents : null;
  byId('headline', HTMLParagraphElement).replaceChildren(
    amount === null
      ? both(`${count(n, 'en')} / ${count(total, 'en')}`, `${count(n, 'fr')} / ${count(total, 'fr')}`)
      : both(money(amount, 'en'), money(amount, 'fr')),
  );
  const share = byId('share', HTMLProgressElement);
  share.max = Math.max(1, total);
  share.value = n;
  byId('download-unbilled', HTMLButtonElement).hidden = n === 0;

  const jobColumns = [jobCols.ref, jobCols.customer, jobCols.date, jobCols.amount].filter((i) => i > -1);
  renderTable('unbilled-table', jobs.headers, jobColumns, result.unbilled, jobCols.amount);

  const orphans = result.orphanInvoices.length;
  byId('orphan-summary', HTMLParagraphElement).replaceChildren(
    orphans === 1
      ? both(
          '1 invoice mentions no job number from the jobs file. Often this is a parts-only sale or a typo in the job number.',
          "1 facture ne mentionne aucun numéro du fichier des travaux. C'est souvent une vente de pièces ou une erreur de numéro.",
        )
      : both(
          `${count(orphans, 'en')} invoices mention no job number from the jobs file. Often these are parts-only sales or a typo in the job number.`,
          `${count(orphans, 'fr')} factures ne mentionnent aucun numéro du fichier des travaux. Ce sont souvent des ventes de pièces ou une erreur de numéro.`,
        ),
  );
  byId('download-orphans', HTMLButtonElement).hidden = orphans === 0;
  const invoiceColumns = [invoiceCols.number, invoiceCols.ref, invoiceCols.amount].filter(
    (i, index, all) => i > -1 && all.indexOf(i) === index,
  );
  renderTable('orphan-table', invoices.headers, invoiceColumns, result.orphanInvoices, invoiceCols.amount);
}

/**
 * Shows up to SHOWN_ROWS rows of the chosen columns.
 * @param {string} id
 * @param {string[]} headers
 * @param {number[]} columns
 * @param {string[][]} rows
 * @param {number} amountColumn right-aligned
 */
function renderTable(id, headers, columns, rows, amountColumn) {
  const holder = byId(id, HTMLDivElement);
  if (rows.length === 0) {
    holder.replaceChildren();
    return;
  }
  const table = document.createElement('table');
  const headRow = table.createTHead().insertRow();
  for (const column of columns) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = headers[column];
    headRow.append(th);
  }
  const body = table.createTBody();
  for (const row of rows.slice(0, SHOWN_ROWS)) {
    const tr = body.insertRow();
    for (const column of columns) {
      const td = tr.insertCell();
      td.textContent = row[column] ?? '';
      if (column === amountColumn && parseCents(td.textContent) !== null) td.className = 'num';
    }
  }
  /** @type {HTMLElement[]} */
  const parts = [table];
  if (rows.length > SHOWN_ROWS) {
    const more = document.createElement('p');
    more.className = 'note';
    more.append(
      both(
        `Showing the first ${SHOWN_ROWS} of ${count(rows.length, 'en')}. The download has them all.`,
        `Affichage des ${SHOWN_ROWS} premiers sur ${count(rows.length, 'fr')}. Le téléchargement les contient tous.`,
      ),
    );
    parts.push(more);
  }
  holder.replaceChildren(...parts);
}

/**
 * Saves rows as a CSV file, with every column of the original file.
 * @param {string} name
 * @param {string[]} headers
 * @param {string[][]} rows
 * @param {string} delimiter the separator of the source file
 */
function download(name, headers, rows, delimiter) {
  const url = URL.createObjectURL(
    new Blob([toCsv(headers, rows, delimiter)], { type: 'text/csv;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const isFrench = () => document.documentElement.lang === 'fr';

for (const which of /** @type {const} */ (['jobs', 'invoices'])) {
  byId(`${which}-file`, HTMLInputElement).addEventListener('change', (event) => {
    const input = /** @type {HTMLInputElement} */ (event.currentTarget);
    const file = input.files?.[0];
    if (file) readFile(which, file);
  });
}

byId('sample', HTMLButtonElement).addEventListener('click', () => {
  const sampleFile = (/** @type {string} */ text, /** @type {string} */ name) =>
    new File([text], name, { type: 'text/csv' });
  void Promise.all([
    readFile('jobs', sampleFile(SAMPLE_JOBS, 'sample-jobs.csv')),
    readFile('invoices', sampleFile(SAMPLE_INVOICES, 'exemple-factures.csv')),
  ]);
});

for (const id of [
  'job-ref',
  'job-customer',
  'job-date',
  'job-amount',
  'invoice-ref',
  'invoice-number',
  'invoice-amount',
]) {
  byId(id, HTMLSelectElement).addEventListener('change', compare);
}
byId('search-text', HTMLInputElement).addEventListener('change', compare);

byId('download-unbilled', HTMLButtonElement).addEventListener('click', () => {
  if (lastResult && loaded.jobs) {
    download(
      isFrench() ? 'travaux-non-factures.csv' : 'unbilled-jobs.csv',
      loaded.jobs.headers,
      lastResult.unbilled,
      loaded.jobs.delimiter,
    );
  }
});
byId('download-orphans', HTMLButtonElement).addEventListener('click', () => {
  if (lastResult && loaded.invoices) {
    download(
      isFrench() ? 'factures-sans-travail.csv' : 'invoices-without-job.csv',
      loaded.invoices.headers,
      lastResult.orphanInvoices,
      loaded.invoices.delimiter,
    );
  }
});
