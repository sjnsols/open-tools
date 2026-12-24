// Page logic: read the two lists, compare them, and explain the result.
// Text from the files is only ever placed with textContent, never as HTML.
import { MAX_BYTES, decode, parseCsv, toCsv, toTable } from './table.js';
import { findUnbilled, finishedStatuses, guessColumn, parseCents } from './matching.js';
import { SAMPLE_INVOICES, SAMPLE_JOBS } from './examples.js';
import { isOldExcel, isZip, readWorkbook } from './xlsx.js';

/** Rows shown on screen; the download always has them all. */
const SHOWN_ROWS = 300;

/** More different values than this and the column isn't really a status. */
const MAX_STATUSES = 15;
/** Above this share of unbilled jobs, a wrong column is more likely than that many missed invoices. */
const SUSPICIOUS_SHARE = 0.6;

/**
 * @typedef {import('./table.js').Table} Table
 * @typedef {'jobs' | 'invoices'} Which
 * @typedef {{ label: string | Node, value: string | Node, amount?: boolean }} Cell
 */

/** @type {{ jobs: Table | null, invoices: Table | null }} */
const loaded = { jobs: null, invoices: null };
/** @type {import('./matching.js').Result | null} */
let lastResult = null;
/** @type {Record<Which, import('./xlsx.js').Sheet[]>} */
const sheets = { jobs: [], invoices: [] };
/** Set while the made-up example is on screen. */
let example = false;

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
    style: 'currency',
    currency: 'CAD',
    currencyDisplay: 'narrowSymbol',
  });

/**
 * Shows an amount in each language, or the cell as it is when it isn't an amount.
 * @param {string} value
 */
function amountCell(value) {
  const cents = parseCents(value);
  return cents === null ? value : both(money(cents, 'en'), money(cents, 'fr'));
}

/**
 * Reads a picked file and reports problems in plain words instead of failing silently.
 * @param {Which} which
 * @param {File} file
 */
async function readFile(which, file) {
  leaveExample();
  sheets[which] = [];
  try {
    if (file.size > MAX_BYTES) throw new Error('too-big');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (isOldExcel(bytes)) throw new Error('old-excel');
    if (!isZip(bytes)) {
      useTable(which, parseCsv(decode(bytes)), file.name);
      return;
    }
    sheets[which] = await readWorkbook(bytes);
    if (sheets[which].length === 0) throw new Error('empty');
    useSheet(which, 0, file.name);
  } catch (error) {
    fail(which, error);
  }
}

/**
 * @param {Which} which
 * @param {unknown} error
 */
function fail(which, error) {
  loaded[which] = null;
  sheets[which] = [];
  byId(`${which}-sheet-field`, HTMLDivElement).hidden = true;
  const status = byId(`${which}-status`, HTMLParagraphElement);
  status.classList.add('error');
  status.replaceChildren(problem(error instanceof Error ? error.message : ''));
  refresh();
}

/**
 * Uses one sheet of a workbook, and offers the others when there are several.
 * @param {Which} which
 * @param {number} index
 * @param {string} name
 */
function useSheet(which, index, name) {
  const all = sheets[which];
  const select = byId(`${which}-sheet`, HTMLSelectElement);
  select.replaceChildren(...all.map((sheet, i) => new Option(sheet.name, String(i))));
  select.value = String(index);
  select.dataset.file = name;
  useTable(which, { ...toTable(all[index].records), delimiter: '' }, name);
  byId(`${which}-sheet-field`, HTMLDivElement).hidden = all.length < 2;
}

/**
 * @param {Which} which
 * @param {Table} table
 * @param {string | null} name the file, or null for pasted rows
 */
function useTable(which, table, name) {
  if (table.rows.length === 0) throw new Error('empty');
  loaded[which] = table;
  byId(`${which}-sheet-field`, HTMLDivElement).hidden = true;
  const status = byId(`${which}-status`, HTMLParagraphElement);
  status.classList.remove('error');
  const rows = table.rows.length;
  const { skipped } = table;
  status.replaceChildren(
    both(
      `${name ?? 'Pasted rows'}: ${count(rows, 'en')} ${rows === 1 ? 'row' : 'rows'} read${skipped > 0 ? `, ${count(skipped, 'en')} heading or total ${skipped === 1 ? 'line' : 'lines'} skipped` : ''}`,
      `${name ?? 'Lignes collées'} : ${count(rows, 'fr')} ${rows === 1 ? 'ligne lue' : 'lignes lues'}${skipped > 0 ? `, ${count(skipped, 'fr')} ${skipped === 1 ? 'ligne de titre ou de total ignorée' : 'lignes de titre ou de total ignorées'}` : ''}`,
    ),
  );
  refresh();
}

/** Forgets both lists. */
function clearAll() {
  example = false;
  for (const which of /** @type {const} */ (['jobs', 'invoices'])) {
    loaded[which] = null;
    sheets[which] = [];
    byId(`${which}-file`, HTMLInputElement).value = '';
    byId(`${which}-paste`, HTMLTextAreaElement).value = '';
    byId(`${which}-sheet-field`, HTMLDivElement).hidden = true;
    const status = byId(`${which}-status`, HTMLParagraphElement);
    status.classList.remove('error');
    status.replaceChildren();
  }
  refresh();
}

/** The first real list replaces the whole example, so the two never mix. */
function leaveExample() {
  if (!example) return;
  const files = /** @type {const} */ (['jobs', 'invoices']).map(
    (w) => byId(`${w}-paste`, HTMLTextAreaElement).value,
  );
  clearAll();
  byId('jobs-paste', HTMLTextAreaElement).value = files[0];
  byId('invoices-paste', HTMLTextAreaElement).value = files[1];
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
      'No data rows found. The list needs a row of column names and at least one row below it.',
      'Aucune ligne de données. La liste doit avoir une ligne de noms de colonnes et au moins une ligne en dessous.',
    );
  }
  if (code === 'old-excel') {
    return both(
      'This is an older Excel file (.xls) or one with a password. Open it in Excel, save it as .xlsx without a password, and add it again.',
      "C'est un ancien fichier Excel (.xls) ou un fichier avec mot de passe. Ouvrez-le dans Excel, enregistrez-le en .xlsx sans mot de passe et ajoutez-le de nouveau.",
    );
  }
  return both(
    "This file couldn't be read. Export it as Excel (.xlsx) or CSV and add it again.",
    "Ce fichier n'a pas pu être lu. Exportez-le en Excel (.xlsx) ou en CSV et ajoutez-le de nouveau.",
  );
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

/** What to do now, when only one list is in. */
function nextStep() {
  if (loaded.jobs && !loaded.invoices) {
    return both(
      'Jobs are in. Now add your invoices.',
      'Les travaux sont ajoutés. Ajoutez maintenant vos factures.',
    );
  }
  if (loaded.invoices && !loaded.jobs) {
    return both(
      'Invoices are in. Now add your jobs.',
      'Les factures sont ajoutées. Ajoutez maintenant vos travaux.',
    );
  }
  return document.createDocumentFragment();
}

/** Lists the values of the status column, with the ones that mean "finished" ticked. */
function fillStatuses() {
  const column = pick('job-status');
  const values = [...new Set((loaded.jobs?.rows ?? []).map((row) => (row[column] ?? '').trim()))];
  const usable = column > -1 && values.length > 1 && values.length <= MAX_STATUSES;
  byId('statuses', HTMLDivElement).hidden = !usable;
  const done = finishedStatuses(values);
  byId('status-list', HTMLDivElement).replaceChildren(
    ...(usable ? values : []).map((value) => {
      const label = document.createElement('label');
      label.className = 'check';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.value = value;
      box.checked = done.includes(value);
      label.append(box, value === '' ? both('(blank)', '(vide)') : value);
      return label;
    }),
  );
}

/**
 * The jobs whose status is ticked, or all of them when the file has no usable status.
 * @param {string[][]} rows
 */
function finishedJobs(rows) {
  if (byId('statuses', HTMLDivElement).hidden) return rows;
  const boxes = [...document.querySelectorAll('#status-list input')];
  const ticked = new Set(
    boxes.flatMap((box) => (box instanceof HTMLInputElement && box.checked ? [box.value] : [])),
  );
  const column = pick('job-status');
  return rows.filter((row) => ticked.has((row[column] ?? '').trim()));
}

/** Guesses the columns once both files are in, then runs the comparison. */
function refresh() {
  const { jobs, invoices } = loaded;
  const ready = jobs !== null && invoices !== null;
  byId('results', HTMLElement).hidden = !ready;
  byId('example-note', HTMLParagraphElement).hidden = !example;
  byId('next', HTMLParagraphElement).replaceChildren(nextStep());
  if (!ready) return;

  const jobRef = guessColumn(jobs.headers, 'jobRef');
  fillSelect('job-ref', jobs.headers, jobRef, false);
  fillSelect('job-customer', jobs.headers, guessColumn(jobs.headers, 'customer', [jobRef]), true);
  fillSelect('job-date', jobs.headers, guessColumn(jobs.headers, 'date', [jobRef]), true);
  fillSelect('job-amount', jobs.headers, guessColumn(jobs.headers, 'amount', [jobRef]), true);
  fillSelect('job-status', jobs.headers, guessColumn(jobs.headers, 'status', [jobRef]), true);
  fillStatuses();

  const invoiceNumber = guessColumn(invoices.headers, 'invoiceNumber');
  const invoiceRef = guessColumn(invoices.headers, 'invoiceRef', [invoiceNumber]);
  // Never fall back to the invoice's own number: every job would look unbilled.
  const fallback = invoices.headers.findIndex((_, index) => index !== invoiceNumber);
  fillSelect('invoice-ref', invoices.headers, invoiceRef > -1 ? invoiceRef : fallback, false);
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
  const finished = finishedJobs(jobs.rows);
  const result = findUnbilled(finished, jobCols, invoices.rows, invoiceCols);
  lastResult = result;
  const centsOf = (/** @type {string[]} */ row) => parseCents(row[jobCols.amount] ?? '') ?? 0;
  result.unbilled.sort((a, b) => centsOf(b) - centsOf(a));
  result.shortfalls.sort((a, b) => b.jobCents - b.billedCents - (a.jobCents - a.billedCents));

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
    en += ` ${n === 1 ? 'It is' : 'Together they are'} worth ${money(result.unbilledCents, 'en')} in your jobs list.`;
    fr += ` ${n === 1 ? 'Il vaut' : 'Ensemble, ils valent'} ${money(result.unbilledCents, 'fr')} dans votre liste de travaux.`;
  }
  if (result.unreadableAmounts > 0) {
    en += ` ${count(result.unreadableAmounts, 'en')} amounts couldn't be read and are left out of that total.`;
    fr += ` ${count(result.unreadableAmounts, 'fr')} montants illisibles ne sont pas inclus dans ce total.`;
  }
  if (result.jobsWithoutRef > 0) {
    en += ` ${count(result.jobsWithoutRef, 'en')} rows had no job number and were skipped.`;
    fr += ` ${count(result.jobsWithoutRef, 'fr')} lignes sans numéro de travail ont été ignorées.`;
  }
  const skipped = jobs.rows.length - finished.length;
  if (skipped > 0) {
    en += ` ${count(skipped, 'en')} not finished yet, left out.`;
    fr += ` ${count(skipped, 'fr')} pas encore ${skipped === 1 ? 'terminé, exclu' : 'terminés, exclus'}.`;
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
  explainColumns(jobs.headers[jobCols.ref], invoices.headers[invoiceCols.ref]);
  warnIfUnlikely(n, total);

  byId('unbilled', HTMLElement).hidden = n === 0;
  const jobColumns = [jobCols.ref, jobCols.customer, jobCols.date, jobCols.amount].filter((i) => i > -1);
  const jobCells = (/** @type {string[]} */ row) => cells(jobs.headers, jobColumns, row, jobCols.amount);
  renderTable('unbilled-table', result.unbilled.map(jobCells));

  // No date here: with two more amounts, the row would not fit a phone.
  const shortColumns = jobColumns.filter((i) => i !== jobCols.date);
  byId('short', HTMLElement).hidden = result.shortfalls.length === 0;
  const inBoth = (/** @type {number} */ cents) => both(money(cents, 'en'), money(cents, 'fr'));
  renderTable(
    'short-table',
    result.shortfalls.map(({ row, jobCents, billedCents }) => [
      ...cells(jobs.headers, shortColumns, row, jobCols.amount),
      { label: both('Billed', 'Facturé'), value: inBoth(billedCents), amount: true },
      { label: both('Gap', 'Écart'), value: inBoth(jobCents - billedCents), amount: true },
    ]),
  );

  const orphans = result.orphanInvoices.length;
  byId('orphan-summary', HTMLParagraphElement).replaceChildren(
    orphans === 1
      ? both(
          '1 invoice mentions no job number from your jobs list. Often this is a parts-only sale or a typo in the job number.',
          "1 facture ne mentionne aucun numéro de votre liste de travaux. C'est souvent une vente de pièces ou une erreur de numéro.",
        )
      : both(
          `${count(orphans, 'en')} invoices mention no job number from your jobs list. Often these are parts-only sales or a typo in the job number.`,
          `${count(orphans, 'fr')} factures ne mentionnent aucun numéro de votre liste de travaux. Ce sont souvent des ventes de pièces ou une erreur de numéro.`,
        ),
  );
  byId('orphans', HTMLElement).hidden = orphans === 0;
  const invoiceColumns = [invoiceCols.number, invoiceCols.ref, invoiceCols.amount].filter(
    (i, index, all) => i > -1 && all.indexOf(i) === index,
  );
  renderTable(
    'orphan-table',
    result.orphanInvoices.map((row) => cells(invoices.headers, invoiceColumns, row, invoiceCols.amount)),
  );
}

/**
 * Says which columns were compared, so a wrong guess is easy to spot.
 * @param {string} jobColumn
 * @param {string} invoiceColumn
 */
function explainColumns(jobColumn, invoiceColumn) {
  byId('columns-summary', HTMLSpanElement).replaceChildren(
    both(
      `Compared “${jobColumn}” in your jobs with “${invoiceColumn}” in your invoices.`,
      `« ${jobColumn} » de vos travaux comparé à « ${invoiceColumn} » de vos factures.`,
    ),
  );
}

/**
 * @param {number} unbilled
 * @param {number} total
 */
function warnIfUnlikely(unbilled, total) {
  const warning = byId('warning', HTMLParagraphElement);
  const none = total === 0;
  warning.hidden = !none && unbilled / total <= SUSPICIOUS_SHARE;
  if (warning.hidden) return;
  byId('columns', HTMLDetailsElement).open = true;
  warning.replaceChildren(
    none
      ? both(
          'No finished job with a number was found. Check the job number column and the statuses below.',
          "Aucun travail terminé avec un numéro n'a été trouvé. Vérifiez la colonne du numéro et les statuts ci-dessous.",
        )
      : both(
          "Most of your jobs look unbilled. Usually that means the wrong column was compared, the two lists cover different months, or the job number isn't written on your invoices. Check the columns below first.",
          "La plupart de vos travaux semblent non facturés. En général, la mauvaise colonne a été comparée, les deux listes couvrent des mois différents ou le numéro de travail n'est pas écrit sur vos factures. Vérifiez d'abord les colonnes ci-dessous.",
        ),
  );
}

/**
 * The chosen columns of one row, ready for a table.
 * @param {string[]} headers
 * @param {number[]} columns
 * @param {string[]} row
 * @param {number} amountColumn
 * @returns {Cell[]}
 */
const cells = (headers, columns, row, amountColumn) =>
  columns.map((column) => {
    const text = row[column] ?? '';
    const amount = column === amountColumn;
    return { label: headers[column], value: amount ? amountCell(text) : text, amount };
  });

/**
 * Shows up to SHOWN_ROWS rows.
 * @param {string} id
 * @param {Cell[][]} rows
 */
function renderTable(id, rows) {
  const holder = byId(id, HTMLDivElement);
  if (rows.length === 0) {
    holder.replaceChildren();
    return;
  }
  const table = document.createElement('table');
  const headRow = table.createTHead().insertRow();
  for (const { label, amount } of rows[0]) {
    const th = document.createElement('th');
    th.scope = 'col';
    if (amount) th.className = 'num';
    th.append(label);
    headRow.append(th);
  }
  const body = table.createTBody();
  for (const row of rows.slice(0, SHOWN_ROWS)) {
    const tr = body.insertRow();
    for (const { value, amount } of row) {
      const td = tr.insertCell();
      if (amount) td.className = 'num';
      td.append(value);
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
 * @param {string} delimiter the separator of the source file; '' for Excel, which expects its own
 */
function download(name, headers, rows, delimiter) {
  const separator = delimiter || (isFrench() ? ';' : ',');
  const url = URL.createObjectURL(
    new Blob([toCsv(headers, rows, separator)], { type: 'text/csv;charset=utf-8' }),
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
  const input = byId(`${which}-file`, HTMLInputElement);
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (file) void readFile(which, file);
  });
  const sheet = byId(`${which}-sheet`, HTMLSelectElement);
  sheet.addEventListener('change', () => {
    const name = sheet.dataset.file ?? '';
    try {
      useSheet(which, Number(sheet.value), name);
    } catch (error) {
      fail(which, error);
    }
  });
  byId(`${which}-paste-use`, HTMLButtonElement).addEventListener('click', () => {
    leaveExample();
    try {
      useTable(which, parseCsv(byId(`${which}-paste`, HTMLTextAreaElement).value), null);
    } catch (error) {
      fail(which, error);
    }
  });
}

byId('sample', HTMLButtonElement).addEventListener('click', () => {
  clearAll();
  example = true;
  useTable('jobs', parseCsv(SAMPLE_JOBS), isFrench() ? 'exemple-travaux.csv' : 'example-jobs.csv');
  useTable(
    'invoices',
    parseCsv(SAMPLE_INVOICES),
    isFrench() ? 'exemple-factures.csv' : 'example-invoices.csv',
  );
  const results = byId('results', HTMLElement);
  results.focus({ preventScroll: true });
  results.scrollIntoView();
});

byId('clear', HTMLButtonElement).addEventListener('click', () => {
  clearAll();
  byId('start', HTMLHeadingElement).scrollIntoView();
});

byId('job-status', HTMLSelectElement).addEventListener('change', () => {
  fillStatuses();
  compare();
});
byId('status-list', HTMLDivElement).addEventListener('change', compare);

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
