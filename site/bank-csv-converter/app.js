// Page logic: read one bank file, show what was found, and offer a file per account.
import { readBankRecords } from '../shared/bank-file.js';
import { amount, both, byId, count, fileSource, isFrench, plural, saveFile } from '../shared/page.js';
import { checkBalances, countFuture, makeFiles, splitAccounts, toCells } from './convert.js';
import { SAMPLE_BANK } from './examples.js';

/**
 * @typedef {import('../shared/bank-file.js').BankFile} BankFile
 * @typedef {import('./convert.js').Account} Account
 * @typedef {import('../shared/page.js').Text} Text
 */

/** Lines shown as "before and after". */
const PREVIEW_LINES = 4;

/** The raw rows, kept to read them again when the person says how dates are written. @type {string[][] | null} */
let rows = null;
/** @type {BankFile | null} */
let file = null;
/** Set while the made-up example is on screen. */
let example = false;

/** What to call each bank layout. @type {Record<string, string>} */
const BANKS = {
  desjardins: 'Desjardins',
  'desjardins-card': 'Desjardins',
  rbc: 'RBC',
  td: 'TD',
  cibc: 'CIBC',
  bmo: 'BMO',
  scotiabank: 'Scotiabank / Banque Scotia',
};

const bank = fileSource('bank', {
  use(records) {
    file = readBankRecords(records);
    rows = records;
    return describe(file);
  },
  forget: () => {
    rows = null;
    file = null;
  },
  changed: refresh,
  replacing: () => {
    if (example) clearAll();
  },
  problems: {
    'not-bank': [
      'No transactions recognized. The file needs a date, a description and an amount on each line. If it has no column names, add them: Date, Description, Amount.',
      "Aucune transaction reconnue. Le fichier doit avoir une date, une description et un montant sur chaque ligne. S'il n'a pas de noms de colonnes, ajoutez-les : Date, Description, Montant.",
    ],
  },
});

/** Lines of 0.00 change nothing, and QuickBooks asks to remove zeros. @param {BankFile} read */
const withMoney = (read) => read.transactions.filter(({ cents }) => cents !== 0);

/** @param {BankFile} read @returns {Text} */
function describe(read) {
  const kept = withMoney(read).length;
  const left = read.unreadable + read.transactions.length - kept;
  let en = `${plural(kept, 'en', 'transaction', 'transactions')} read`;
  let fr = plural(kept, 'fr', 'transaction lue', 'transactions lues');
  if (left > 0) {
    en += `, ${plural(left, 'en', 'line', 'lines')} without a date or an amount left out`;
    fr += `, ${plural(left, 'fr', 'ligne sans date ou sans montant ignorée', 'lignes sans date ou sans montant ignorées')}`;
  }
  const name = BANKS[read.layout];
  return name ? [`${en} (${name} layout)`, `${fr} (format ${name})`] : [en, fr];
}

/** @param {string} id */
const isChecked = (id) => byId(id, HTMLInputElement).checked;

/** @returns {import('./convert.js').Options} */
const options = () => ({
  target: isChecked('target-wave') ? 'wave' : 'quickbooks',
  columns: isChecked('columns-4') ? 4 : 3,
  lang: isFrench() ? 'fr' : 'en',
  reverse: isChecked('reverse'),
});

function clearAll() {
  example = false;
  bank.clear();
  byId('reverse', HTMLInputElement).checked = false;
  refresh();
}

function refresh() {
  byId('example-note', HTMLParagraphElement).hidden = !example;
  const { target } = options();
  byId('quickbooks-options', HTMLDetailsElement).hidden = target !== 'quickbooks';
  for (const name of ['quickbooks', 'wave']) byId(`next-${name}`, HTMLOListElement).hidden = name !== target;
  byId('results', HTMLElement).hidden = !file;
  if (!file) return;

  const accounts = splitAccounts(withMoney(file));
  showDateQuestion(file);
  showTotals(accounts);
  showChecks(accounts);
  byId('files-list', HTMLUListElement).replaceChildren(
    ...accounts.map((account) => accountItem(account, accounts.length > 1)),
  );
  showPreview(accounts);
}

/** Asks how dates are written, with a date from the file that can be read both ways. @param {BankFile} read */
function showDateQuestion({ ambiguousDates, dateOrder, transactions }) {
  byId('date-question', HTMLFieldSetElement).hidden = !ambiguousDates;
  byId(`order-${dateOrder}`, HTMLInputElement).checked = true;
  const written =
    transactions[0].source.find((cell) => /^\s*\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/.test(cell)) ?? '';
  byId('date-sample', HTMLElement).textContent = written.trim();
}

/** Money in and money out, as two bars on the same scale. @param {Account[]} accounts */
function showTotals(accounts) {
  const { reverse } = options();
  const all = accounts.flatMap(({ transactions }) =>
    transactions.map(({ cents }) => (reverse ? -cents : cents)),
  );
  const moneyIn = all.reduce((sum, cents) => sum + Math.max(cents, 0), 0);
  const moneyOut = all.reduce((sum, cents) => sum - Math.min(cents, 0), 0);
  byId('headline', HTMLParagraphElement).replaceChildren(
    both(count(all.length, 'en'), count(all.length, 'fr')),
  );
  const largest = Math.max(moneyIn, moneyOut, 1);
  byId('totals', HTMLDListElement).replaceChildren(
    ...totalRow(both('Money in', "Entrées d'argent"), moneyIn, largest, 'in'),
    ...totalRow(both('Money out', "Sorties d'argent"), moneyOut, largest, 'out'),
  );
}

/** @param {Node} label @param {number} cents @param {number} largest @param {string} name */
function totalRow(label, cents, largest, name) {
  const term = document.createElement('dt');
  term.append(label);
  const value = document.createElement('dd');
  const bar = document.createElement('span');
  bar.className = `bar-${name}`;
  bar.style.width = `${(cents / largest) * 100}%`;
  const money = document.createElement('strong');
  money.append(amount(cents));
  value.append(money, bar);
  return [term, value];
}

/** Says whether the bank's own balances prove the amounts, and what Wave would refuse. @param {Account[]} accounts */
function showChecks(accounts) {
  const checks = accounts.map(({ transactions }) => checkBalances(transactions));
  const checked = checks.reduce((sum, check) => sum + (check?.checked ?? 0), 0);
  const wrong = checks.reduce((sum, check) => sum + (check?.wrong ?? 0), 0);
  const balance = byId('balance', HTMLParagraphElement);
  balance.hidden = wrong > 0;
  balance.replaceChildren(
    checked === 0
      ? both(
          'This file has no balance column to check against. Compare these two totals with your statement before you import.',
          "Ce fichier n'a pas de colonne de solde pour vérifier. Comparez ces deux totaux avec votre relevé avant d'importer.",
        )
      : both(
          `${plural(checked, 'en', 'amount', 'amounts')} checked against the balances your bank wrote: ${checked === 1 ? 'it agrees' : 'all agree'}.`,
          `${plural(checked, 'fr', 'montant vérifié', 'montants vérifiés')} avec les soldes inscrits par votre banque : ${checked === 1 ? 'il concorde' : 'tous concordent'}.`,
        ),
  );

  /** @type {Text[]} */
  const warnings = [];
  if (wrong > 0) {
    warnings.push([
      `The balances don't follow in ${plural(wrong, 'en', 'place', 'places')}: a line may be missing, or an amount was read wrong. Download the file from your bank again, without a filter, and compare the totals with your statement.`,
      `Les soldes ne se suivent pas à ${plural(wrong, 'fr', 'endroit', 'endroits')} : il manque peut-être une ligne, ou un montant a été mal lu. Téléchargez de nouveau le fichier de votre banque, sans filtre, et comparez les totaux avec votre relevé.`,
    ]);
  }
  const future = countFuture(
    accounts.flatMap(({ transactions }) => transactions),
    new Date().toLocaleDateString('en-CA'),
  );
  if (future > 0) {
    warnings.push([
      `${plural(future, 'en', 'date is', 'dates are')} in the future. Check how your bank writes dates; Wave refuses future dates.`,
      `${plural(future, 'fr', 'date est', 'dates sont')} dans le futur. Vérifiez comment votre banque écrit les dates; Wave refuse les dates futures.`,
    ]);
  }
  const warning = byId('warning', HTMLParagraphElement);
  warning.hidden = warnings.length === 0;
  warning.replaceChildren(...warnings.flatMap(([en, fr]) => [both(en, fr), ' ']));
}

/**
 * One account: what it holds, and a button for each file.
 * @param {Account} account
 * @param {boolean} oneOfSeveral
 */
function accountItem(account, oneOfSeveral) {
  const { transactions, card } = account;
  const item = document.createElement('li');
  const about = document.createElement('div');
  const title = document.createElement('strong');
  const name = [account.account, account.currency].filter(Boolean).join(', ');
  title.append(
    name && oneOfSeveral
      ? both(`${card ? 'Card' : 'Account'} ${name}`, `${card ? 'Carte' : 'Compte'} ${name}`)
      : both('Your file', 'Votre fichier'),
  );
  const dates = transactions.map(({ date }) => date).sort();
  const [first, last] = [dates[0], dates[dates.length - 1]];
  const facts = document.createElement('p');
  facts.append(
    both(
      `${plural(transactions.length, 'en', 'transaction', 'transactions')}, ${first} to ${last}`,
      `${plural(transactions.length, 'fr', 'transaction', 'transactions')}, du ${first} au ${last}`,
    ),
  );
  about.append(title, facts);

  const chosen = options();
  const parts = makeFiles(transactions, chosen).length;
  const buttons = document.createElement('p');
  buttons.className = 'buttons';
  for (let part = 1; part <= parts; part += 1) {
    const button = document.createElement('button');
    button.type = 'button';
    button.append(
      parts === 1
        ? both('Download', 'Télécharger')
        : both(`Download part ${part}`, `Télécharger la partie ${part}`),
    );
    button.addEventListener('click', () => {
      // Read the options again: the language of the column names can change after the page is drawn.
      const text = makeFiles(transactions, options())[part - 1];
      saveFile(fileName(account, oneOfSeveral, part, parts), text, 'text/csv');
    });
    buttons.append(button);
  }
  item.append(about, buttons);
  return item;
}

/** Short names: Wave refuses long ones. @param {Account} account @param {boolean} oneOfSeveral @param {number} part @param {number} parts */
function fileName(account, oneOfSeveral, part, parts) {
  const label = [account.account.slice(-12), account.currency]
    .join('-')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '');
  const pieces = [
    options().target,
    oneOfSeveral ? label : '',
    parts > 1 ? `${isFrench() ? 'partie' : 'part'}-${part}` : '',
  ];
  return `${pieces.filter(Boolean).join('-')}.csv`;
}

/** The first lines, as the bank wrote them and as they will be imported. @param {Account[]} accounts */
function showPreview(accounts) {
  const lines = accounts[0].transactions.slice(0, PREVIEW_LINES);
  byId('preview-list', HTMLUListElement).replaceChildren(
    ...lines.map((transaction) => {
      const item = document.createElement('li');
      const before = document.createElement('div');
      before.className = 'from raw';
      before.textContent = transaction.source.join(', ');
      const after = document.createElement('ul');
      after.className = 'pays';
      const clean = document.createElement('li');
      const [date, description, money] = toCells(transaction, options());
      clean.append(tag('strong', date), tag('span', description), tag('b', money));
      after.append(clean);
      item.append(before, after);
      return item;
    }),
  );
}

/** @param {string} name @param {string} text */
function tag(name, text) {
  const element = document.createElement(name);
  element.textContent = text;
  return element;
}

for (const id of ['target-quickbooks', 'target-wave', 'columns-3', 'columns-4', 'reverse']) {
  byId(id, HTMLInputElement).addEventListener('change', refresh);
}
for (const order of /** @type {const} */ (['mdy', 'dmy'])) {
  byId(`order-${order}`, HTMLInputElement).addEventListener('change', () => {
    if (rows) file = readBankRecords(rows, order);
    refresh();
  });
}
byId('sample', HTMLButtonElement).addEventListener('click', () => {
  clearAll();
  example = true;
  bank.readText(SAMPLE_BANK, ['example-bank.csv', 'exemple-banque.csv']);
  const results = byId('results', HTMLElement);
  results.focus({ preventScroll: true });
  results.scrollIntoView();
});
byId('clear', HTMLButtonElement).addEventListener('click', () => {
  clearAll();
  byId('start', HTMLHeadingElement).scrollIntoView();
});
