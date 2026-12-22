// Page logic: read the bank file and the unpaid invoices, pair them, and show who paid what.
import { readBankRecords } from '../shared/bank-file.js';
import {
  SHOWN_ROWS,
  amount,
  both,
  byId,
  count,
  csvAmount,
  dollars,
  fileSource,
  fillSelect,
  isFrench,
  moreNote,
  pick,
  plural,
  renderTable,
  saveCsv,
} from '../shared/page.js';
import { SAMPLE_BANK, SAMPLE_INVOICES } from './examples.js';
import { senderOf } from './interac.js';
import { readOpenInvoices } from './open-invoices.js';
import { pair } from './pairing.js';

/**
 * @typedef {import('./pairing.js').Pair} Pair
 * @typedef {import('./pairing.js').Reason} Reason
 * @typedef {import('./pairing.js').Certainty} Certainty
 * @typedef {import('../shared/page.js').Text} Text
 */

/** Under this share of transfers with an invoice, two different periods are likelier than bad luck. */
const SUSPICIOUS_SHARE = 0.3;

/** @type {import('./pairing.js').Transfer[] | null} */
let transfers = null;
/** The rows of the invoice list, kept to read them again with other columns. @type {string[][] | null} */
let invoiceRows = null;
/** @type {import('./open-invoices.js').InvoiceList | null} */
let invoiceList = null;
/** @type {Pair[]} */
let pairs = [];
/** Set while the made-up example is on screen. */
let example = false;

/** @type {Record<Reason, Text>} */
const REASONS = {
  number: [
    'The message names the invoice, and the amount is exact.',
    'Le message nomme la facture et le montant est exact.',
  ],
  'name-amount': ['Same customer and same amount.', 'Même client et même montant.'],
  'name-sum': [
    'Same customer, and these invoices add up to the transfer.',
    'Même client, et ces factures totalisent le virement.',
  ],
  'several-ways': [
    'Same customer, but another choice of invoices gives this amount too. The oldest is shown.',
    'Même client, mais un autre choix de factures donne aussi ce montant. Le plus ancien est montré.',
  ],
  'similar-name': [
    'The amount is exact, but the names are only similar.',
    'Le montant est exact, mais les noms se ressemblent seulement.',
  ],
  part: [
    'Less than the amount owed: a deposit or a first payment?',
    'Moins que le montant dû : un acompte ou un premier paiement?',
  ],
  rest: ['Pays the rest after an earlier transfer.', 'Paie le reste après un virement précédent.'],
  later: [
    'This invoice is dated after the transfer. Does the transfer pay an earlier one, already marked as paid?',
    'Cette facture est datée après le virement. Paie-t-il plutôt une facture précédente, déjà marquée comme payée?',
  ],
  over: ['More than the invoice named in the message.', 'Plus que la facture nommée dans le message.'],
  'amount-only': [
    'Another name, but the only unpaid invoice at this amount. Someone paying for their company?',
    'Un autre nom, mais la seule facture impayée à ce montant. Une personne qui paie pour son entreprise?',
  ],
  'amount-no-name': [
    'The bank gives no name. This is the only unpaid invoice at this amount.',
    "La banque ne fournit pas de nom. C'est la seule facture impayée à ce montant.",
  ],
  'no-name-several': [
    'The bank gives no name, and several unpaid invoices have this amount.',
    'La banque ne fournit pas de nom, et plusieurs factures impayées ont ce montant.',
  ],
  'name-no-amount': [
    'This customer has unpaid invoices, but none add up to this amount.',
    'Ce client a des factures impayées, mais aucune combinaison ne donne ce montant.',
  ],
  nothing: [
    'No unpaid invoice under this name or at this amount.',
    'Aucune facture impayée à ce nom ou à ce montant.',
  ],
};

/** @type {Record<Certainty, Text>} */
const RESULTS = {
  match: ['Ready', 'Prêt'],
  check: ['To check', 'À vérifier'],
  none: ['No invoice', 'Sans facture'],
};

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
    const file = readBankRecords(records);
    const received = file.transactions.flatMap((line) => {
      const found = senderOf(line);
      return found ? [{ ...found, date: line.date, cents: line.cents }] : [];
    });
    if (received.length === 0) throw new Error('no-transfers');
    transfers = received;
    return describeTransfers(received.length, file);
  },
  forget: () => {
    transfers = null;
  },
  changed: refresh,
  replacing: leaveExample,
  problems: {
    'not-bank': [
      'No transactions recognized. The file needs a date, a description and an amount on each line. Choose CSV or Excel when you export it, not PDF.',
      "Aucune transaction reconnue. Le fichier doit avoir une date, une description et un montant sur chaque ligne. Choisissez CSV ou Excel à l'exportation, pas PDF.",
    ],
    'no-transfers': [
      'No e-Transfer received in this file. Check the account and the dates, and that the export has the full descriptions.',
      "Aucun virement Interac reçu dans ce fichier. Vérifiez le compte et les dates, et que l'exportation contient les descriptions complètes.",
    ],
  },
});

const invoices = fileSource('invoices', {
  use(records) {
    const list = readOpenInvoices(records);
    invoiceRows = records;
    invoiceList = list;
    fillSelect('invoice-number', list.headers, list.columns.number, false);
    fillSelect('invoice-customer', list.headers, list.columns.customer, true);
    fillSelect('invoice-owed', list.headers, list.columns.owed, false);
    return describeInvoices(list);
  },
  forget: () => {
    invoiceRows = null;
    invoiceList = null;
  },
  changed: refresh,
  replacing: leaveExample,
  problems: {
    'no-invoice-columns': [
      'This list needs one row per invoice, with the invoice number, the customer and the amount still owed. A summary with one total per customer is not enough.',
      'Cette liste doit avoir une ligne par facture, avec le numéro de facture, le client et le montant encore dû. Un sommaire avec un total par client ne suffit pas.',
    ],
  },
});

/** @param {number} received @param {import('../shared/bank-file.js').BankFile} file @returns {Text} */
function describeTransfers(received, { transactions, layout, ambiguousDates, dateOrder }) {
  let en = `${plural(received, 'en', 'e-Transfer', 'e-Transfers')} received`;
  let fr = plural(received, 'fr', 'virement Interac reçu', 'virements Interac reçus');
  const others = transactions.length - received;
  if (others > 0) {
    en += `, ${plural(others, 'en', 'other line', 'other lines')} left out`;
    fr += `, ${plural(others, 'fr', 'autre ligne ignorée', 'autres lignes ignorées')}`;
  }
  if (ambiguousDates) {
    en += `, dates read as ${dateOrder === 'mdy' ? 'month/day' : 'day/month'}`;
    fr += `, dates lues comme ${dateOrder === 'mdy' ? 'mois/jour' : 'jour/mois'}`;
  }
  const bankName = BANKS[layout];
  return bankName ? [`${en} (${bankName} layout)`, `${fr} (format ${bankName})`] : [en, fr];
}

/** @param {import('./open-invoices.js').InvoiceList} list @returns {Text} */
function describeInvoices({ invoices: open, paid, notInvoices, unreadable }) {
  let en = plural(open.length, 'en', 'unpaid invoice', 'unpaid invoices');
  let fr = plural(open.length, 'fr', 'facture impayée', 'factures impayées');
  if (paid > 0) {
    en += `, ${count(paid, 'en')} paid left out`;
    fr += `, ${plural(paid, 'fr', 'payée ignorée', 'payées ignorées')}`;
  }
  if (notInvoices > 0) {
    en += `, ${plural(notInvoices, 'en', 'payment, credit or draft', 'payments, credits or drafts')} left out`;
    fr += `, ${plural(notInvoices, 'fr', 'paiement, crédit ou brouillon ignoré', 'paiements, crédits ou brouillons ignorés')}`;
  }
  if (unreadable > 0) {
    en += `, ${plural(unreadable, 'en', 'line', 'lines')} without a readable amount`;
    fr += `, ${plural(unreadable, 'fr', 'ligne', 'lignes')} sans montant lisible`;
  }
  return [en, fr];
}

function clearAll() {
  example = false;
  bank.clear();
  invoices.clear();
  refresh();
}

/** The first real file replaces the whole example, so the two never mix. */
function leaveExample() {
  if (example) clearAll();
}

/** What to do now, when only one file is in. */
function nextStep() {
  if (transfers && !invoiceList) {
    return both(
      'Transfers are in. Now add your unpaid invoices.',
      'Les virements sont ajoutés. Ajoutez maintenant vos factures impayées.',
    );
  }
  if (invoiceList && !transfers) {
    return both(
      'Invoices are in. Now add your bank file.',
      'Les factures sont ajoutées. Ajoutez maintenant votre fichier bancaire.',
    );
  }
  return '';
}

function refresh() {
  byId('next', HTMLParagraphElement).replaceChildren(nextStep());
  byId('example-note', HTMLParagraphElement).hidden = !example;
  const results = byId('results', HTMLElement);
  results.hidden = !(transfers && invoiceList);
  if (transfers && invoiceList) {
    pairs = pair(transfers, invoiceList.invoices);
    showResult(invoiceList);
  }
}

/** @param {Pair[]} list */
const total = (list) => list.reduce((sum, { transfer }) => sum + transfer.cents, 0);

/** @param {import('./open-invoices.js').InvoiceList} list */
function showResult({ headers, columns, invoices: open }) {
  const by = (/** @type {Certainty} */ certainty) => pairs.filter((item) => item.certainty === certainty);
  const [ready, check, none] = [by('match'), by('check'), by('none')];

  byId('headline', HTMLParagraphElement).replaceChildren(amount(total(ready)));
  showBar([ready, check, none]);

  const paid = pairs.flatMap((item) => (item.certainty === 'match' ? item.lines : []));
  const stillOwed =
    open.reduce((sum, { cents }) => sum + cents, 0) - paid.reduce((sum, { cents }) => sum + cents, 0);
  const [n, all] = [ready.length, pairs.length];
  byId('summary', HTMLParagraphElement).replaceChildren(
    both(
      `${count(n, 'en')} of ${plural(all, 'en', 'e-Transfer', 'e-Transfers')} ${n === 1 ? 'pays' : 'pay'} ${plural(paid.length, 'en', 'invoice', 'invoices')} to the cent. Once they are recorded, ${dollars(stillOwed, 'en')} is still owed to you.`,
      `${plural(n, 'fr', 'virement', 'virements')} sur ${count(all, 'fr')} ${n < 2 ? 'paie' : 'paient'} ${plural(paid.length, 'fr', 'facture', 'factures')} au cent près. Une fois ${n < 2 ? 'ce paiement inscrit' : 'ces paiements inscrits'}, on vous doit encore ${dollars(stillOwed, 'fr')}.`,
    ),
  );

  byId('columns-summary', HTMLSpanElement).replaceChildren(
    both(
      `Amounts owed come from the column “${headers[columns.owed]}”.`,
      `Les montants dus viennent de la colonne « ${headers[columns.owed]} ».`,
    ),
  );
  const warning = byId('warning', HTMLParagraphElement);
  const unnamed = pairs.filter(({ transfer }) => transfer.sender === '').length > all / 2;
  byId('no-names', HTMLParagraphElement).hidden = !unnamed;
  warning.hidden = unnamed || n / all >= SUSPICIOUS_SHARE;

  showPairs('ready', ready);
  showPairs('check', check);
  byId('none', HTMLElement).hidden = none.length === 0;
  renderTable(
    'none-table',
    none.map(({ transfer, reason }) => [
      { label: both('Sender', 'Expéditeur'), value: transfer.sender || noName() },
      { label: 'Date', value: transfer.date },
      { label: both('Why', 'Pourquoi'), value: both(...REASONS[reason]) },
      { label: both('Transfer', 'Virement'), value: amount(transfer.cents), amount: true },
    ]),
  );
}

const noName = () => both('No name given by the bank', 'Aucun nom fourni par la banque');

/**
 * One bar for all the money received: ready, to check, no invoice. The words under it carry the
 * numbers, so the bar itself is hidden from screen readers.
 * @param {[Pair[], Pair[], Pair[]]} groups
 */
function showBar(groups) {
  const names = /** @type {const} */ (['match', 'check', 'none']);
  const parts = groups.map((group, index) => {
    const part = document.createElement('span');
    part.className = names[index];
    part.style.flexGrow = String(total(group));
    part.hidden = group.length === 0;
    return part;
  });
  byId('split', HTMLDivElement).replaceChildren(...parts);
  const items = groups.map((group, index) => {
    const item = document.createElement('li');
    item.className = names[index];
    const money = document.createElement('strong');
    money.append(amount(total(group)));
    const [en, fr] = RESULTS[names[index]].map((words) => words.toLowerCase());
    item.append(
      money,
      ' ',
      both(`${en} (${count(group.length, 'en')})`, `${fr} (${count(group.length, 'fr')})`),
    );
    return item;
  });
  byId('legend', HTMLUListElement).replaceChildren(...items);
}

/**
 * Each transfer on the left, wired to the invoices it pays on the right.
 * @param {'ready' | 'check'} id
 * @param {Pair[]} group
 */
function showPairs(id, group) {
  byId(id, HTMLElement).hidden = group.length === 0;
  byId(`${id}-list`, HTMLUListElement).replaceChildren(...group.slice(0, SHOWN_ROWS).map(pairItem));
  byId(`${id}-more`, HTMLDivElement).replaceChildren(...moreNote(group.length));
}

/** @param {Pair} item */
function pairItem({ transfer, lines, reason }) {
  const row = document.createElement('li');
  const from = document.createElement('div');
  from.className = 'from';
  from.append(
    block('strong', transfer.sender || noName()),
    block(
      'span',
      transfer.message
        ? both(`${transfer.date}, “${transfer.message}”`, `${transfer.date}, « ${transfer.message} »`)
        : transfer.date,
    ),
    block('b', amount(transfer.cents)),
  );
  const pays = document.createElement('ul');
  pays.className = 'pays';
  for (const { invoice, cents, left } of lines) {
    const line = document.createElement('li');
    line.append(block('strong', invoice.number), block('span', invoice.customer), block('b', amount(cents)));
    if (left > 0) {
      line.append(
        block('em', both(`${dollars(left, 'en')} left to pay`, `reste ${dollars(left, 'fr')} à payer`)),
      );
    }
    pays.append(line);
  }
  const why = block('p', both(...REASONS[reason]));
  why.className = 'why';
  row.append(from, pays, why);
  return row;
}

/** @param {string} tag @param {string | Node} content */
function block(tag, content) {
  const element = document.createElement(tag);
  element.append(content);
  return element;
}

function download() {
  const lang = isFrench() ? 1 : 0;
  const headers = /** @type {Text[]} */ ([
    ['Date', 'Date'],
    ['Sender', 'Expéditeur'],
    ['Message', 'Message'],
    ['Transfer', 'Virement'],
    ['Result', 'Résultat'],
    ['Invoice', 'Facture'],
    ['Customer', 'Client'],
    ['Paid on invoice', 'Payé sur la facture'],
    ['Left on invoice', 'Reste sur la facture'],
    ['Why', 'Pourquoi'],
  ]).map((name) => name[lang]);
  const rows = pairs.flatMap(({ transfer, certainty, reason, lines, customer }) => {
    const start = [
      transfer.date,
      transfer.sender,
      transfer.message,
      csvAmount(transfer.cents),
      RESULTS[certainty][lang],
    ];
    const why = REASONS[reason][lang];
    if (lines.length === 0) return [[...start, '', customer, '', '', why]];
    return lines.map(({ invoice, cents, left }) => [
      ...start,
      invoice.number,
      invoice.customer,
      csvAmount(cents),
      csvAmount(left),
      why,
    ]);
  });
  saveCsv(lang ? 'virements-et-factures.csv' : 'e-transfers-and-invoices.csv', headers, rows);
}

byId('sample', HTMLButtonElement).addEventListener('click', () => {
  clearAll();
  example = true;
  bank.readText(SAMPLE_BANK, ['example-bank.csv', 'exemple-banque.csv']);
  invoices.readText(SAMPLE_INVOICES, ['example-invoices.csv', 'exemple-factures.csv']);
  const results = byId('results', HTMLElement);
  results.focus({ preventScroll: true });
  results.scrollIntoView();
});
byId('clear', HTMLButtonElement).addEventListener('click', () => {
  clearAll();
  byId('start', HTMLHeadingElement).scrollIntoView();
});
byId('download', HTMLButtonElement).addEventListener('click', download);

for (const id of ['invoice-number', 'invoice-customer', 'invoice-owed']) {
  byId(id, HTMLSelectElement).addEventListener('change', () => {
    if (!invoiceRows) return;
    try {
      invoiceList = readOpenInvoices(invoiceRows, {
        number: pick('invoice-number'),
        customer: pick('invoice-customer'),
        owed: pick('invoice-owed'),
      });
    } catch {
      // Without a customer column there may be no names left: keep the list as it was.
      return;
    }
    refresh();
  });
}
