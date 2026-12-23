// Page logic: read a time sheet, ask for what it doesn't say, and show the invoices it makes.
import { parseCents } from '../revenue-leak-finder/matching.js';
import {
  amount,
  both,
  byId,
  count,
  dollars,
  fileSource,
  isFrench,
  plural,
  saveFile,
} from '../shared/page.js';
import { SAMPLE_HOURS } from './examples.js';
import { quickBooksFiles, waveFile } from './export.js';
import { buildInvoices } from './invoices.js';
import { readTimesheet } from './timesheet.js';

/**
 * @typedef {import('./timesheet.js').Entry} Entry
 * @typedef {import('./invoices.js').Invoice} Invoice
 * @typedef {import('../shared/page.js').Text} Text
 */

/** Invoices and time entries shown on screen; the files have them all. */
const SHOWN_INVOICES = 20;
const SHOWN_ENTRIES = 6;
/** More different people than this and a single rate is easier than a list of boxes. */
const MAX_PEOPLE = 40;

/** @type {import('./timesheet.js').Timesheet | null} */
let sheet = null;
/** Set while the made-up example is on screen. */
let example = false;

const hours = fileSource('hours', {
  use(records) {
    const read = readTimesheet(records);
    if (read.entries.length === 0) throw new Error('nothing-to-bill');
    sheet = read;
    askRates(read.entries);
    return describe(read);
  },
  forget: () => {
    sheet = null;
  },
  changed: refresh,
  replacing: () => {
    if (example) clearAll();
  },
  problems: {
    'no-hours': [
      'No hours found. The sheet needs a column with the hours (or an amount), with a name such as Hours, Duration or Amount.',
      'Aucune heure trouvée. La feuille doit avoir une colonne avec les heures (ou un montant), nommée par exemple Heures, Durée ou Montant.',
    ],
    'no-customer-column': [
      'The sheet has hours but does not say which customer to bill. Add a column called Customer.',
      'La feuille contient des heures, mais ne dit pas quel client facturer. Ajoutez une colonne nommée Client.',
    ],
    'nothing-to-bill': [
      'No row can be billed. Each one needs a customer, and hours or an amount.',
      'Aucune ligne ne peut être facturée. Chacune doit avoir un client, et des heures ou un montant.',
    ],
  },
});

/** @param {import('./timesheet.js').Timesheet} read @returns {Text} */
function describe({ entries, notBillable, noCustomer, unreadable, excelTimes }) {
  let en = `${plural(entries.length, 'en', 'row', 'rows')} to bill`;
  let fr = plural(entries.length, 'fr', 'ligne à facturer', 'lignes à facturer');
  if (notBillable > 0) {
    en += `, ${count(notBillable, 'en')} marked not billable`;
    fr += `, ${plural(notBillable, 'fr', 'marquée non facturable', 'marquées non facturables')}`;
  }
  if (noCustomer > 0) {
    en += `, ${count(noCustomer, 'en')} without a customer left out`;
    fr += `, ${plural(noCustomer, 'fr', 'sans client ignorée', 'sans client ignorées')}`;
  }
  if (unreadable > 0) {
    en += `, ${count(unreadable, 'en')} without readable hours left out`;
    fr += `, ${plural(unreadable, 'fr', 'sans heures lisibles ignorée', 'sans heures lisibles ignorées')}`;
  }
  if (excelTimes) {
    en += '. The hours are Excel times: 0.3125 was read as 7 h 30';
    fr += '. Les heures sont des durées Excel : 0,3125 a été lu comme 7 h 30';
  }
  return [en, fr];
}

/** One box per person whose time has no rate in the sheet, and one for everyone else. @param {Entry[]} entries */
function askRates(entries) {
  const people = [
    ...new Set(
      entries
        .filter(({ cents, rateCents }) => cents === null && rateCents === null)
        .map(({ person }) => person),
    ),
  ];
  byId('rates', HTMLFieldSetElement).hidden = people.length === 0;
  const named = people.filter(Boolean).slice(0, MAX_PEOPLE);
  byId('rate-list', HTMLDivElement).replaceChildren(
    ...named.map((person, index) => rateField(`rate-${index}`, person, person)),
    rateField(
      'rate-others',
      named.length > 0 ? both('Everyone else', 'Tous les autres') : both('Hourly rate', 'Taux horaire'),
      '',
    ),
  );
}

/** @param {string} id @param {string | Node} name @param {string} person */
function rateField(id, name, person) {
  const field = document.createElement('div');
  const label = document.createElement('label');
  label.htmlFor = id;
  label.append(name);
  const input = document.createElement('input');
  input.id = id;
  input.type = 'text';
  input.inputMode = 'decimal';
  input.dataset.person = person;
  input.addEventListener('input', refresh);
  field.append(label, input);
  return field;
}

/** @param {string} id */
const valueOf = (id) => byId(id, HTMLInputElement).value.trim();
/** @param {string} id */
const isChecked = (id) => byId(id, HTMLInputElement).checked;

const today = () => new Date().toLocaleDateString('en-CA');

/** @returns {import('./invoices.js').Settings} */
function settings() {
  /** @type {Map<string, number>} */
  const rates = new Map();
  for (const input of byId('rate-list', HTMLDivElement).querySelectorAll('input')) {
    const cents = parseCents(input.value);
    if (cents !== null && cents > 0) rates.set(input.dataset.person ?? '', cents);
  }
  const days = Number(valueOf('days'));
  return {
    rates,
    perJob: isChecked('per-job'),
    lines: isChecked('lines-day') ? 'day' : isChecked('lines-job') ? 'job' : 'person',
    region: /** @type {import('./taxes.js').Region} */ (byId('region', HTMLSelectElement).value),
    firstNumber: valueOf('first-number'),
    date: valueOf('invoice-date') || today(),
    days: Number.isInteger(days) && days >= 0 && days <= 365 ? days : 30,
    item: valueOf('item') || 'Services',
  };
}

function clearAll() {
  example = false;
  hours.clear();
  refresh();
}

function refresh() {
  byId('example-note', HTMLParagraphElement).hidden = !example;
  byId('results', HTMLElement).hidden = sheet === null;
  if (!sheet) return;
  const { invoices, noRate } = buildInvoices(sheet.entries, settings());

  const { unreadable } = sheet;
  const leftOut = byId('left-out', HTMLParagraphElement);
  leftOut.hidden = unreadable === 0;
  leftOut.replaceChildren(
    both(
      `${plural(unreadable, 'en', 'row has', 'rows have')} no hours this page can read, and no amount: not on the invoices. Check the hours column of your sheet.`,
      `${plural(unreadable, 'fr', "ligne n'a", "lignes n'ont")} ni heures lisibles ni montant : absentes des factures. Vérifiez la colonne des heures de votre feuille.`,
    ),
  );

  const warning = byId('warning', HTMLParagraphElement);
  warning.hidden = noRate.length === 0;
  const names = noRate.filter(Boolean).join(', ');
  warning.replaceChildren(
    names
      ? both(
          `Type an hourly rate for: ${names}. Until then, that time is not on the invoices.`,
          `Entrez un taux horaire pour : ${names}. D'ici là, ces heures ne sont pas sur les factures.`,
        )
      : both(
          'Type an hourly rate. Until then, there is nothing to put on the invoices.',
          "Entrez un taux horaire. D'ici là, il n'y a rien à mettre sur les factures.",
        ),
  );
  byId('made', HTMLDivElement).hidden = noRate.length > 0 && invoices.length === 0;
  // A file with hours missing would be sent out too low: finish the rates first.
  byId('downloads', HTMLParagraphElement).hidden = noRate.length > 0;
  showTotals(invoices);
  showInvoices(invoices);
}

/** @param {Invoice[]} invoices */
function showTotals(invoices) {
  const add = (/** @type {(invoice: Invoice) => number} */ part) =>
    invoices.reduce((sum, invoice) => sum + part(invoice), 0);
  const total = add((invoice) => invoice.total);
  byId('headline', HTMLParagraphElement).replaceChildren(amount(total));
  byId('invoice-count', HTMLElement).replaceChildren(
    both(
      `${plural(invoices.length, 'en', 'invoice', 'invoices')} ready, taxes included`,
      `${plural(invoices.length, 'fr', 'facture prête', 'factures prêtes')}, taxes comprises`,
    ),
  );
  const rows = [
    totalRow(
      both('Before taxes', 'Avant taxes'),
      add((invoice) => invoice.subtotal),
      total,
    ),
    ...(invoices[0]?.taxes ?? []).map(({ name }, index) =>
      totalRow(
        both(...name),
        add((invoice) => invoice.taxes[index].cents),
        total,
      ),
    ),
  ];
  byId('totals', HTMLDListElement).replaceChildren(...rows.flat());
}

/** @param {Node} label @param {number} cents @param {number} total */
function totalRow(label, cents, total) {
  const term = document.createElement('dt');
  term.append(label);
  const value = document.createElement('dd');
  const money = document.createElement('strong');
  money.append(amount(cents));
  const bar = document.createElement('span');
  bar.style.width = `${total > 0 ? (cents / total) * 100 : 0}%`;
  value.append(money, bar);
  return [term, value];
}

/** @param {Invoice[]} invoices */
function showInvoices(invoices) {
  byId('invoice-list', HTMLUListElement).replaceChildren(
    ...invoices.slice(0, SHOWN_INVOICES).map(invoiceItem),
  );
  const more = invoices.length - SHOWN_INVOICES;
  const note = byId('more', HTMLParagraphElement);
  note.hidden = more <= 0;
  note.replaceChildren(
    both(
      `And ${plural(more, 'en', 'more invoice', 'more invoices')} in the file.`,
      `Et ${plural(more, 'fr', 'autre facture', 'autres factures')} dans le fichier.`,
    ),
  );
}

/** The hours as they came, wired to the invoice they make. @param {Invoice} invoice */
function invoiceItem(invoice) {
  const item = document.createElement('li');
  const from = document.createElement('div');
  from.className = 'from raw';
  const shown = invoice.entries.slice(0, SHOWN_ENTRIES);
  from.append(...shown.map(entryLine));
  const more = invoice.entries.length - shown.length;
  if (more > 0)
    from.append(tag('p', both(`and ${count(more, 'en')} more`, `et ${count(more, 'fr')} de plus`)));

  const pays = document.createElement('ul');
  pays.className = 'pays';
  const paper = document.createElement('li');
  paper.className = 'invoice';
  const head = tag('p', tag('strong', invoice.customer));
  head.append(
    tag(
      'span',
      both(
        `Invoice ${invoice.number}, due ${invoice.due}`,
        `Facture ${invoice.number}, échéance ${invoice.due}`,
      ),
    ),
  );
  const list = document.createElement('dl');
  for (const { description, quantity, rateCents, cents } of invoice.lines) {
    const hoursAt = (/** @type {'en' | 'fr'} */ lang) =>
      `${(quantity / 100).toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-CA')} × ${dollars(rateCents, lang)}`;
    // A date never splits at its hyphens.
    const term = tag('dt', description.replace(/(\d)-(?=\d)/g, '$1-\u2060'));
    term.append(tag('small', both(hoursAt('en'), hoursAt('fr'))));
    list.append(term, tag('dd', amount(cents)));
  }
  if (invoice.taxes.length > 0) {
    list.append(tag('dt', both('Subtotal', 'Sous-total')), tag('dd', amount(invoice.subtotal)));
  }
  for (const { name, cents } of invoice.taxes)
    list.append(tag('dt', both(...name)), tag('dd', amount(cents)));
  const [totalName, totalValue] = [tag('dt', 'Total'), tag('dd', amount(invoice.total))];
  for (const element of [totalName, totalValue]) element.className = 'total';
  list.append(totalName, totalValue);
  paper.append(head, list);
  pays.append(paper);
  item.append(from, pays);
  return item;
}

/** @param {Entry} entry */
function entryLine({ date, person, task, minutes, cents }) {
  const line = document.createElement('p');
  line.append([date, person, task].filter(Boolean).join(', '), ' ');
  const worth =
    cents === null ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}` : amount(cents);
  line.append(tag('b', worth));
  return line;
}

/** @param {string} name @param {string | Node} content */
function tag(name, content) {
  const element = document.createElement(name);
  element.append(content);
  return element;
}

/** @param {(invoices: Invoice[], chosen: import('./invoices.js').Settings) => string[]} write @param {string} name */
function download(write, name) {
  if (!sheet) return;
  const chosen = settings();
  const files = write(buildInvoices(sheet.entries, chosen).invoices, chosen);
  files.forEach((text, index) =>
    saveFile(files.length === 1 ? `${name}.csv` : `${name}-${index + 1}.csv`, text, 'text/csv;charset=utf-8'),
  );
}

byId('download-quickbooks', HTMLButtonElement).addEventListener('click', () =>
  download(quickBooksFiles, 'quickbooks-invoices'),
);
byId('download-wave', HTMLButtonElement).addEventListener('click', () =>
  download((invoices, chosen) => [waveFile(invoices, chosen)], 'wave-invoices'),
);
/** The choices of a menu can hold only plain text, so they are written again when the language changes. */
function nameRegions() {
  const lang = isFrench() ? 'fr' : 'en';
  for (const option of byId('region', HTMLSelectElement).options) option.text = option.dataset[lang] ?? '';
}
nameRegions();
new MutationObserver(nameRegions).observe(document.documentElement, { attributeFilter: ['lang'] });

byId('invoice-date', HTMLInputElement).value = today();
byId('settings', HTMLFieldSetElement).addEventListener('input', refresh);
byId('sample', HTMLButtonElement).addEventListener('click', () => {
  clearAll();
  example = true;
  hours.readText(SAMPLE_HOURS, ['example-hours.csv', 'exemple-heures.csv']);
  const results = byId('results', HTMLElement);
  results.focus({ preventScroll: true });
  results.scrollIntoView();
});
byId('clear', HTMLButtonElement).addEventListener('click', () => {
  clearAll();
  byId('start', HTMLHeadingElement).scrollIntoView();
});
