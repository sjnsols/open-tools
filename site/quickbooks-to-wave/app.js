// Page logic: three independent exports, each turned into what Wave takes.
import { toCsv } from '../revenue-leak-finder/table.js';
import {
  amount,
  both,
  byId,
  count,
  dollars,
  fileSource,
  plural,
  renderTable,
  saveFile,
} from '../shared/page.js';
import { readTrialBalance } from './balances.js';
import { WAVE_CUSTOMER_COLUMNS, hasMoreContacts, readCustomers, toWaveCustomers } from './customers.js';
import { SAMPLE_BALANCES, SAMPLE_CUSTOMERS, SAMPLE_PRODUCTS } from './examples.js';
import { readProducts } from './products.js';

/**
 * @typedef {import('./customers.js').Customer} Customer
 * @typedef {import('./balances.js').Line} Line
 * @typedef {import('../shared/page.js').Text} Text
 */

/** Customers shown as "before and after". */
const PREVIEW_CUSTOMERS = 2;
/** Names listed in a note before "and 4 more". */
const NAMES_SHOWN = 5;

/** @type {{ customers: import('./customers.js').CustomerList | null, products: ReturnType<typeof readProducts> | null, balances: import('./balances.js').TrialBalance | null }} */
const loaded = { customers: null, products: null, balances: null };
/** Set while the made-up example is on screen. */
let example = false;

const shared = {
  changed: refresh,
  replacing: () => {
    if (example) clearAll();
  },
};

const sources = {
  customers: fileSource('customers', {
    ...shared,
    use(records) {
      loaded.customers = readCustomers(records);
      const total = loaded.customers.customers.length;
      const en = `${plural(total, 'en', 'customer', 'customers')} read`;
      const fr = plural(total, 'fr', 'client lu', 'clients lus');
      if (!loaded.customers.noAddress) return [en, fr];
      return [
        `${en}. No address in this file: add its columns in QuickBooks before you export`,
        `${fr}. Aucune adresse dans ce fichier : ajoutez ses colonnes dans QuickBooks avant d'exporter`,
      ];
    },
    forget: () => {
      loaded.customers = null;
    },
    problems: {
      'no-customers': [
        'No customer list recognized. Export the report called Customer Contact List, with the customer, phone, email and billing address.',
        "Aucune liste de clients reconnue. Exportez le rapport des coordonnées des clients (Customer Contact List), avec le client, le téléphone, le courriel et l'adresse de facturation.",
      ],
    },
  }),
  products: fileSource('products', {
    ...shared,
    use(records) {
      loaded.products = readProducts(records);
      const { products, categories, noPrice } = loaded.products;
      const en = `${plural(products.length, 'en', 'product or service', 'products and services')} read`;
      const fr = plural(products.length, 'fr', 'produit ou service lu', 'produits et services lus');
      if (noPrice) {
        return [
          `${en}. No price in this file: add its column in QuickBooks before you export`,
          `${fr}. Aucun prix dans ce fichier : ajoutez sa colonne dans QuickBooks avant d'exporter`,
        ];
      }
      if (categories === 0) return [en, fr];
      return [
        `${en}, ${plural(categories, 'en', 'category', 'categories')} left out`,
        `${fr}, ${plural(categories, 'fr', 'catégorie ignorée', 'catégories ignorées')}`,
      ];
    },
    forget: () => {
      loaded.products = null;
    },
    problems: {
      'no-products': [
        'No product list recognized. It needs a column called Product/Service Name and a price or an income account.',
        'Aucune liste de produits reconnue. Elle doit avoir une colonne Nom du produit/service (Product/Service Name) et un prix ou un compte de revenus.',
      ],
    },
  }),
  balances: fileSource('balances', {
    ...shared,
    use(records) {
      loaded.balances = readTrialBalance(records);
      const { lines, date } = loaded.balances;
      const en = `${plural(lines.length, 'en', 'account', 'accounts')} with a balance`;
      const fr = plural(lines.length, 'fr', 'compte avec un solde', 'comptes avec un solde');
      return date ? [`${en}, as of ${date}`, `${fr}, en date du ${date}`] : [en, fr];
    },
    forget: () => {
      loaded.balances = null;
    },
    problems: {
      'no-balances': [
        'No trial balance recognized. It needs one row per account with a Debit and a Credit column.',
        'Aucune balance de vérification reconnue. Elle doit avoir une ligne par compte, avec une colonne Débit et une colonne Crédit.',
      ],
    },
  }),
};

function clearAll() {
  example = false;
  for (const source of Object.values(sources)) source.clear();
  refresh();
}

function refresh() {
  const { customers, products, balances } = loaded;
  byId('example-note', HTMLParagraphElement).hidden = !example;
  byId('results', HTMLElement).hidden = !(customers || products || balances);
  for (const [name, value] of Object.entries(loaded))
    byId(`${name}-result`, HTMLElement).hidden = value === null;

  const total =
    (customers?.customers.length ?? 0) + (products?.products.length ?? 0) + (balances?.lines.length ?? 0);
  byId('headline', HTMLParagraphElement).replaceChildren(both(count(total, 'en'), count(total, 'fr')));
  showBalanced(balances);
  showWarnings(balances);
  if (customers) showCustomers(customers);
  if (products) showProducts(products.products);
  if (balances) showBalances(balances.lines);
}

/** Debits and credits as two bars on one scale: equal bars are what everyone wants to see. @param {typeof loaded.balances} balances */
function showBalanced(balances) {
  const totals = byId('totals', HTMLDListElement);
  const verdict = byId('verdict', HTMLParagraphElement);
  totals.hidden = balances === null;
  verdict.hidden = balances === null || balances.debit !== balances.credit;
  if (!balances) return;
  const largest = Math.max(balances.debit, balances.credit);
  totals.replaceChildren(
    ...totalRow(both('Debits', 'Débits'), balances.debit, largest),
    ...totalRow(both('Credits', 'Crédits'), balances.credit, largest),
  );
}

/** @param {Node} label @param {number} cents @param {number} largest */
function totalRow(label, cents, largest) {
  const term = document.createElement('dt');
  term.append(label);
  const value = document.createElement('dd');
  const money = document.createElement('strong');
  money.append(amount(cents));
  const bar = document.createElement('span');
  bar.style.width = `${(cents / largest) * 100}%`;
  value.append(money, bar);
  return [term, value];
}

/** What to settle before the opening balances go in. @param {typeof loaded.balances} balances */
function showWarnings(balances) {
  /** @type {Text[]} */
  const warnings = [];
  if (balances) {
    const { lines, debit, credit, cash } = balances;
    const gap = Math.abs(debit - credit);
    const owed = (/** @type {Line['kind']} */ kind) =>
      Math.abs(
        lines.filter((line) => line.kind === kind).reduce((sum, line) => sum + line.debit - line.credit, 0),
      );
    if (gap > 0) {
      warnings.push([
        `Debits and credits differ by ${dollars(gap, 'en')}. Wave won't accept that entry. Export the report again and check that no line is missing.`,
        `Les débits et les crédits diffèrent de ${dollars(gap, 'fr')}. Wave refusera cette écriture. Exportez de nouveau le rapport et vérifiez qu'aucune ligne ne manque.`,
      ]);
    }
    if (owed('receivable') > 0) {
      warnings.push([
        `This balance still holds ${dollars(owed('receivable'), 'en')} of unpaid invoices. Wave asks you to create those invoices in Wave, and to use a trial balance without them; otherwise they count twice.`,
        `Cette balance contient encore ${dollars(owed('receivable'), 'fr')} de factures impayées. Wave demande de créer ces factures dans Wave et d'utiliser une balance de vérification sans elles; sinon, elles comptent en double.`,
      ]);
    }
    if (owed('payable') > 0) {
      warnings.push([
        `It also holds ${dollars(owed('payable'), 'en')} of unpaid bills: the same applies.`,
        `Elle contient aussi ${dollars(owed('payable'), 'fr')} de factures fournisseurs impayées : même chose.`,
      ]);
    }
    if (cash) {
      warnings.push([
        'This report is on a cash basis. Ask your accountant which basis to start from.',
        'Ce rapport est en comptabilité de caisse. Demandez à votre comptable sur quelle base commencer.',
      ]);
    }
  }
  const warning = byId('warning', HTMLDivElement);
  warning.hidden = warnings.length === 0;
  warning.replaceChildren(
    ...warnings.map(([en, fr]) => {
      const line = document.createElement('p');
      line.append(both(en, fr));
      return line;
    }),
  );
}

/** @param {import('./customers.js').CustomerList} list */
function showCustomers({ customers, duplicates, shipping }) {
  const total = customers.length;
  byId('customers-count', HTMLElement).replaceChildren(
    both(plural(total, 'en', 'customer', 'customers'), plural(total, 'fr', 'client', 'clients')),
  );
  // The most telling lines first: those where the most was taken apart.
  const parts = (/** @type {Customer} */ { address, phones, firstName }) =>
    [...Object.values(address), ...Object.values(phones), firstName].filter(
      (value) => value && value !== true,
    ).length;
  const shown = [...customers].sort((a, b) => parts(b) - parts(a)).slice(0, PREVIEW_CUSTOMERS);
  byId('customer-list', HTMLUListElement).replaceChildren(...shown.map(customerItem));

  /** @type {[Text, string[]][]} */
  const checks = [
    [
      [
        'Province to choose in Wave after the import, which has no column for it',
        "Province à choisir dans Wave après l'importation, qui n'a pas de colonne pour elle",
      ],
      customers.filter(({ address }) => address.province !== '').map(({ name }) => name),
    ],
    [
      ['Address to finish by hand', 'Adresse à compléter à la main'],
      customers.filter(({ address }) => !address.sure).map(({ name }) => name),
    ],
    [
      [
        'Has a second phone, a fax or a website, to add in Wave by hand',
        'A un deuxième téléphone, un télécopieur ou un site web, à ajouter à la main dans Wave',
      ],
      customers.filter(hasMoreContacts).map(({ name }) => name),
    ],
    [
      [
        'Has other email addresses; only the first is moved',
        "A d'autres adresses courriel; seule la première est transférée",
      ],
      customers.filter(({ otherEmails }) => otherEmails.length > 0).map(({ name }) => name),
    ],
    [
      [
        'Has another shipping address, to add in Wave by hand',
        'A une autre adresse de livraison, à ajouter à la main dans Wave',
      ],
      shipping,
    ],
    [['In the list twice, kept once', 'Deux fois dans la liste, conservé une fois'], duplicates],
  ];
  const found = checks.filter(([, names]) => names.length > 0);
  byId('to-check', HTMLElement).hidden = found.length === 0;
  byId('to-check-list', HTMLUListElement).replaceChildren(
    ...found.map(([[en, fr], names]) => {
      const item = document.createElement('li');
      const more = names.length - NAMES_SHOWN;
      const listed = names.slice(0, NAMES_SHOWN).join(', ');
      const label = document.createElement('strong');
      label.append(both(`${en}: `, `${fr} : `));
      item.append(
        label,
        more > 0
          ? both(`${listed} and ${count(more, 'en')} more`, `${listed} et ${count(more, 'fr')} de plus`)
          : listed,
      );
      return item;
    }),
  );
}

/** One customer: the cells of QuickBooks, wired to the columns of Wave. @param {Customer} customer */
function customerItem(customer) {
  const { name, address, phones, firstName, lastName, source } = customer;
  const item = document.createElement('li');
  const from = document.createElement('div');
  from.className = 'from raw';
  const title = document.createElement('strong');
  title.textContent = name;
  const cells = document.createElement('span');
  cells.textContent = source.join('\n');
  from.append(title, cells);
  const pays = document.createElement('ul');
  pays.className = 'pays';
  /** @type {[Text, string][]} */
  const rows = [
    [['Contact', 'Contact'], [firstName, lastName].filter(Boolean).join(' ')],
    [['Phone', 'Téléphone'], [phones.phone, phones.mobile].filter(Boolean).join(', ')],
    [['Street', 'Rue'], [address.line1, address.line2].filter(Boolean).join(', ')],
    [['City', 'Ville'], [address.city, address.province, address.postal].filter(Boolean).join(', ')],
  ];
  for (const [[en, fr], value] of rows) {
    if (value === '') continue;
    const line = document.createElement('li');
    const label = document.createElement('span');
    label.append(both(en, fr));
    const text = document.createElement('strong');
    text.textContent = value;
    line.append(label, text);
    pays.append(line);
  }
  item.append(from, pays);
  return item;
}

/** @param {import('./products.js').Product[]} products */
function showProducts(products) {
  const total = products.length;
  byId('products-count', HTMLElement).replaceChildren(
    both(
      plural(total, 'en', 'product or service', 'products and services'),
      plural(total, 'fr', 'produit ou service', 'produits et services'),
    ),
  );
  renderTable(
    'products-table',
    products.map(({ name, description, price }) => [
      { label: both('Name', 'Nom'), value: name },
      { label: 'Description', value: description },
      {
        label: both('Price', 'Prix'),
        value: price === '' ? '' : amount(Math.round(Number(price) * 100)),
        amount: true,
      },
    ]),
  );
}

/** @param {Line[]} lines */
function showBalances(lines) {
  renderTable(
    'balances-table',
    lines.map(({ account, debit, credit }) => [
      { label: both('Account', 'Compte'), value: account },
      { label: both('Debit', 'Débit'), value: debit > 0 ? amount(debit) : '', amount: true },
      { label: both('Credit', 'Crédit'), value: credit > 0 ? amount(credit) : '', amount: true },
    ]),
  );
}

/** @param {string} name @param {string} csv */
const saveForWave = (name, csv) => saveFile(`wave-${name}.csv`, csv, 'text/csv;charset=utf-8');
/** Wave reads commas and decimal points, whatever the language of this page. @param {string[]} headers @param {string[][]} rows */
const waveCsv = (headers, rows) => toCsv(headers, rows, ',');

/** @param {number} cents */
const decimal = (cents) => (cents === 0 ? '' : (cents / 100).toFixed(2));

byId('download-customers', HTMLButtonElement).addEventListener('click', () => {
  if (!loaded.customers) return;
  const csv = waveCsv(WAVE_CUSTOMER_COLUMNS, toWaveCustomers(loaded.customers.customers));
  // This file goes straight to Wave. With the byte-order mark Excel likes, Wave takes the line of
  // column names for a customer.
  saveForWave('customers', csv.replace('\uFEFF', ''));
});
byId('download-products', HTMLButtonElement).addEventListener('click', () => {
  const rows = loaded.products?.products ?? [];
  saveForWave(
    'products',
    waveCsv(
      ['Name', 'Description', 'Price', 'Income account', 'SKU'],
      rows.map(({ name, description, price, account, sku }) => [name, description, price, account, sku]),
    ),
  );
});
byId('download-balances', HTMLButtonElement).addEventListener('click', () => {
  const lines = loaded.balances?.lines ?? [];
  saveForWave(
    'opening-balances',
    waveCsv(
      ['Account', 'Debit', 'Credit'],
      lines.map(({ account, debit, credit }) => [account, decimal(debit), decimal(credit)]),
    ),
  );
});
byId('sample', HTMLButtonElement).addEventListener('click', () => {
  clearAll();
  example = true;
  sources.customers.readText(SAMPLE_CUSTOMERS, ['example-customers.csv', 'exemple-clients.csv']);
  sources.products.readText(SAMPLE_PRODUCTS, ['example-products.csv', 'exemple-produits.csv']);
  sources.balances.readText(SAMPLE_BALANCES, ['example-trial-balance.csv', 'exemple-balance.csv']);
  const results = byId('results', HTMLElement);
  results.focus({ preventScroll: true });
  results.scrollIntoView();
});
byId('clear', HTMLButtonElement).addEventListener('click', () => {
  clearAll();
  byId('start', HTMLHeadingElement).scrollIntoView();
});
