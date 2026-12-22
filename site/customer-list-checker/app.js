// Page logic: read the two lists, compare them, and show what to fix.
import {
  SHOWN_ROWS,
  both,
  byId,
  count,
  fileSource,
  isFrench,
  moreNote,
  plural,
  renderTable,
  saveCsv,
} from '../shared/page.js';
import { compareLists, differences, findDuplicates } from './compare.js';
import { SAMPLE_FIRST, SAMPLE_SECOND } from './examples.js';
import { readRecords } from './records.js';

/**
 * @typedef {import('./records.js').CustomerRecord} CustomerRecord
 * @typedef {import('./compare.js').Pair} Pair
 * @typedef {import('./compare.js').Difference} Difference
 * @typedef {import('../shared/page.js').Text} Text
 */

/** Above this share of customers in one list only, a wrong file is likelier than that much drift. */
const SUSPICIOUS_SHARE = 0.8;

/** @type {{ first: CustomerRecord[] | null, second: CustomerRecord[] | null }} */
const loaded = { first: null, second: null };
/** Set while the made-up example is on screen. */
let example = false;

/** @type {Record<Difference['field'], Text>} */
const FIELDS = {
  name: ['Name', 'Nom'],
  spelling: ['Name', 'Nom'],
  email: ['Email', 'Courriel'],
  phone: ['Phone', 'Téléphone'],
  address: ['Address', 'Adresse'],
};
/** @type {Record<Pair['why'], Text>} */
const REASONS = {
  name: ['The names are close, but not the same.', 'Les noms se ressemblent, sans être identiques.'],
  email: ['Another name, but the same email.', 'Un autre nom, mais le même courriel.'],
  phone: ['Another name, but the same phone.', 'Un autre nom, mais le même téléphone.'],
};
/** @type {Text} */
const FIRST = ['the job app or CRM', "l'application ou le CRM"];
/** @type {Text} */
const SECOND = ['accounting', 'la comptabilité'];

/** @param {'first' | 'second'} which */
const source = (which) =>
  fileSource(which, {
    use(rows) {
      const { records, withoutName } = readRecords(rows);
      loaded[which] = records;
      const en = `${plural(records.length, 'en', 'customer', 'customers')} read`;
      const fr = plural(records.length, 'fr', 'client lu', 'clients lus');
      if (withoutName === 0) return [en, fr];
      return [
        `${en}, ${plural(withoutName, 'en', 'row', 'rows')} without a name left out`,
        `${fr}, ${plural(withoutName, 'fr', 'ligne sans nom ignorée', 'lignes sans nom ignorées')}`,
      ];
    },
    forget: () => {
      loaded[which] = null;
    },
    changed: refresh,
    replacing: () => {
      if (example) clearAll();
    },
    problems: {
      'no-names': [
        'No customer names found. The list needs a column with the customer or company name, called for example Customer, Company or Name.',
        "Aucun nom de client trouvé. La liste doit avoir une colonne avec le nom du client ou de l'entreprise, nommée par exemple Client, Entreprise ou Nom.",
      ],
    },
  });
const sources = { first: source('first'), second: source('second') };

function clearAll() {
  example = false;
  sources.first.clear();
  sources.second.clear();
  refresh();
}

function nextStep() {
  if (loaded.first && !loaded.second) {
    return both(
      'The first list is in. Now add the list from your accounting.',
      'La première liste est ajoutée. Ajoutez maintenant celle de votre comptabilité.',
    );
  }
  if (loaded.second && !loaded.first) {
    return both(
      'The accounting list is in. Now add the one from your job app or CRM.',
      'La liste de la comptabilité est ajoutée. Ajoutez maintenant celle de votre application ou de votre CRM.',
    );
  }
  return '';
}

/** @returns {import('./compare.js').Comparison & { different: { pair: Pair, changes: Difference[] }[], spelling: number }} */
function compare() {
  const result = compareLists(loaded.first ?? [], loaded.second ?? []);
  const showSpelling = byId('spelling', HTMLInputElement).checked;
  let spelling = 0;
  const different = result.same.flatMap((pair) => {
    const all = differences(pair.first, pair.second);
    if (all.some(({ field }) => field === 'spelling')) spelling += 1;
    const changes = showSpelling ? all : all.filter(({ field }) => field !== 'spelling');
    return changes.length > 0 ? [{ pair, changes }] : [];
  });
  return { ...result, different, spelling };
}

function refresh() {
  const { first, second } = loaded;
  byId('next', HTMLParagraphElement).replaceChildren(nextStep());
  byId('example-note', HTMLParagraphElement).hidden = !example;
  byId('results', HTMLElement).hidden = !(first && second);
  if (!first || !second) return;

  const { onlyFirst, onlySecond, same, maybe, different, spelling } = compare();
  const missing = onlyFirst.length + onlySecond.length;
  const toFix = different.length + maybe.length + missing;
  byId('headline', HTMLParagraphElement).replaceChildren(both(count(toFix, 'en'), count(toFix, 'fr')));
  showSplit([
    ['match', different.length, ['different details', 'renseignements différents']],
    ['check', maybe.length, ['maybe the same customer', 'peut-être le même client']],
    ['none', missing, ['in one list only', 'dans une seule liste']],
    [
      'agree',
      same.length - different.length,
      ['same details in both lists', 'mêmes renseignements dans les deux listes'],
    ],
  ]);
  byId('summary', HTMLParagraphElement).replaceChildren(
    toFix === 0
      ? both('Your two lists agree.', 'Vos deux listes concordent.')
      : both(
          `${plural(same.length, 'en', 'customer is', 'customers are')} in both lists. ${count(onlyFirst.length, 'en')} only in the first, ${count(onlySecond.length, 'en')} only in the second.`,
          `${plural(same.length, 'fr', 'client est', 'clients sont')} dans les deux listes. ${count(onlyFirst.length, 'fr')} seulement dans la première, ${count(onlySecond.length, 'fr')} seulement dans la deuxième.`,
        ),
  );
  byId('warning', HTMLParagraphElement).hidden =
    missing / (missing + same.length + maybe.length) < SUSPICIOUS_SHARE;
  byId('download-row', HTMLParagraphElement).hidden = toFix === 0 && duplicates().length === 0;
  byId('spelling-row', HTMLElement).hidden = spelling === 0;
  byId('spelling-count', HTMLElement).replaceChildren(
    both(`(${count(spelling, 'en')})`, `(${count(spelling, 'fr')})`),
  );

  showPairs(
    'different',
    different.map(({ pair, changes }) => pairItem(pair, changes)),
  );
  showPairs(
    'maybe',
    maybe.map((pair) => pairItem(pair, differences(pair.first, pair.second), REASONS[pair.why])),
  );
  showOnly('only-first', onlyFirst);
  showOnly('only-second', onlySecond);
  showDuplicates();
}

/**
 * One bar for every customer; the words under it carry the numbers.
 * @param {[name: string, size: number, label: Text][]} parts
 */
function showSplit(parts) {
  const filled = parts.filter(([, size]) => size > 0);
  byId('split', HTMLDivElement).replaceChildren(
    ...filled.map(([name, size]) => {
      const part = document.createElement('span');
      part.className = name;
      part.style.flexGrow = String(size);
      return part;
    }),
  );
  byId('legend', HTMLUListElement).replaceChildren(
    ...filled.map(([name, size, [en, fr]]) => {
      const item = document.createElement('li');
      item.className = name;
      item.append(tag('strong', both(count(size, 'en'), count(size, 'fr'))), ' ', both(en, fr));
      return item;
    }),
  );
}

/** @param {'different' | 'maybe'} id @param {HTMLLIElement[]} items */
function showPairs(id, items) {
  byId(id, HTMLElement).hidden = items.length === 0;
  byId(`${id}-list`, HTMLUListElement).replaceChildren(...items.slice(0, SHOWN_ROWS));
  byId(`${id}-more`, HTMLDivElement).replaceChildren(...moreNote(items.length));
}

/**
 * Two records side by side, with the same details on the same lines.
 * @param {Pair} pair
 * @param {Difference[]} changes
 * @param {Text} [why]
 */
function pairItem(pair, changes, why) {
  const details = changes.filter(({ field }) => field !== 'name' && field !== 'spelling');
  const item = document.createElement('li');
  const from = document.createElement('div');
  from.className = 'from';
  fillRecord(from, pair.first.name, details, 'first');
  const pays = document.createElement('ul');
  pays.className = 'pays';
  const second = document.createElement('li');
  fillRecord(second, pair.second.name, details, 'second');
  pays.append(second);
  item.append(from, pays);
  if (why) {
    const reason = tag('p', both(...why));
    reason.className = 'why';
    item.append(reason);
  }
  return item;
}

/** @param {HTMLElement} box @param {string} name @param {Difference[]} details @param {'first' | 'second'} side */
function fillRecord(box, name, details, side) {
  box.append(tag('strong', name));
  if (details.length === 0) return;
  const list = document.createElement('dl');
  for (const detail of details) {
    const value = tag('dd', detail[side] || both('none', 'aucun'));
    if (detail[side] === '') value.className = 'missing';
    list.append(tag('dt', both(...FIELDS[detail.field])), value);
  }
  box.append(list);
}

/** @param {'only-first' | 'only-second'} id @param {CustomerRecord[]} records */
function showOnly(id, records) {
  byId(id, HTMLElement).hidden = records.length === 0;
  renderTable(
    `${id}-table`,
    records.map(({ name, emails, phones }) => [
      { label: both('Customer', 'Client'), value: name },
      { label: both('Email', 'Courriel'), value: emails[0] ?? '' },
      { label: both('Phone', 'Téléphone'), value: phones[0]?.replace(/(\d{3})(\d{3})/, '$1-$2-') ?? '' },
    ]),
  );
}

/** Customers that are more than once in the same list. */
const duplicates = () => [
  ...findDuplicates(loaded.first ?? []).map((group) => ({ names: joinNames(group), where: FIRST })),
  ...findDuplicates(loaded.second ?? []).map((group) => ({ names: joinNames(group), where: SECOND })),
];
/** @param {CustomerRecord[]} group */
const joinNames = (group) => group.map(({ name }) => name).join(', ');

function showDuplicates() {
  const found = duplicates();
  byId('duplicates', HTMLElement).hidden = found.length === 0;
  byId('duplicates-list', HTMLUListElement).replaceChildren(
    ...found.slice(0, SHOWN_ROWS).map(({ names, where }) => {
      const item = tag('li', tag('strong', names));
      item.append(' ', both(`in ${where[0]}`, `dans ${where[1]}`));
      return item;
    }),
  );
  byId('duplicates-more', HTMLDivElement).replaceChildren(...moreNote(found.length));
}

/** @param {string} name @param {string | Node} content */
function tag(name, content) {
  const element = document.createElement(name);
  element.append(content);
  return element;
}

function download() {
  const lang = isFrench() ? 1 : 0;
  const { onlyFirst, onlySecond, maybe, different } = compare();
  const headers = /** @type {Text[]} */ ([
    ['Finding', 'Constat'],
    ['Customer in the job app or CRM', "Client dans l'application ou le CRM"],
    ['Customer in accounting', 'Client dans la comptabilité'],
    ['Detail', 'Renseignement'],
    ['In the job app or CRM', "Dans l'application ou le CRM"],
    ['In accounting', 'Dans la comptabilité'],
  ]).map((name) => name[lang]);
  const names = {
    different: ['Different details', 'Renseignements différents'][lang],
    maybe: ['Maybe the same customer', 'Peut-être le même client'][lang],
    first: ['Only in the job app or CRM', "Seulement dans l'application ou le CRM"][lang],
    second: ['Only in accounting', 'Seulement dans la comptabilité'][lang],
    twice: ['More than once in one list', "Plus d'une fois dans la même liste"][lang],
  };
  const rows = [
    ...different.flatMap(({ pair, changes }) =>
      changes.map(({ field, first, second }) => [
        names.different,
        pair.first.name,
        pair.second.name,
        FIELDS[field][lang],
        first,
        second,
      ]),
    ),
    ...maybe.map(({ first, second, why }) => [
      names.maybe,
      first.name,
      second.name,
      REASONS[why][lang],
      '',
      '',
    ]),
    ...onlyFirst.map(({ name }) => [names.first, name, '', '', '', '']),
    ...onlySecond.map(({ name }) => [names.second, '', name, '', '', '']),
    ...duplicates().map(({ names: twice, where }) =>
      where === FIRST ? [names.twice, twice, '', '', '', ''] : [names.twice, '', twice, '', '', ''],
    ),
  ];
  saveCsv(lang ? 'clients-a-corriger.csv' : 'customers-to-fix.csv', headers, rows);
}

byId('spelling', HTMLInputElement).addEventListener('change', refresh);
byId('download', HTMLButtonElement).addEventListener('click', download);
byId('sample', HTMLButtonElement).addEventListener('click', () => {
  clearAll();
  example = true;
  sources.first.readText(SAMPLE_FIRST, ['example-job-app.csv', 'exemple-application.csv']);
  sources.second.readText(SAMPLE_SECOND, ['example-accounting.csv', 'exemple-comptabilite.csv']);
  const results = byId('results', HTMLElement);
  results.focus({ preventScroll: true });
  results.scrollIntoView();
});
byId('clear', HTMLButtonElement).addEventListener('click', () => {
  clearAll();
  byId('start', HTMLHeadingElement).scrollIntoView();
});
