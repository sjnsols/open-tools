// Page logic: read the list, clean it, and show what changed, what to check and what looks doubled.
// Text from the file is only ever placed with textContent, never as HTML.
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
import { readContacts } from './columns.js';
import { SAMPLE_LIST } from './examples.js';
import { fixList } from './list.js';

/**
 * @typedef {import('../shared/page.js').Text} Text
 * @typedef {import('./fixes.js').Kind} Kind
 * @typedef {import('./fixes.js').Problem} Problem
 * @typedef {import('./list.js').Reason} Reason
 */

/** Above this share of cells to check, the column is more likely wrong than the data. */
const SUSPICIOUS_SHARE = 0.5;
/** How many other rows a duplicate names in the cleaned file. */
const NAMED_ROWS = 5;
/** Data starts on line 2 of the cleaned file, under the column names. */
const FIRST_LINE = 2;

/** @type {ReturnType<typeof readContacts> | null} */
let list = null;
/** @type {import('./list.js').Result | null} */
let result = null;
/** Set while the made-up example is on screen. */
let example = false;

/** What a column can hold, in the order of the pickers. @type {[Kind, Text][]} */
const KINDS = [
  ['other', ['Something else (only spaces and accents)', 'Autre chose (espaces et accents seulement)']],
  ['company', ['Company or customer', 'Entreprise ou client']],
  ['person', ['Person (full name)', 'Personne (nom complet)']],
  ['first', ['First name', 'Prénom']],
  ['last', ['Last name', 'Nom de famille']],
  ['email', ['Email', 'Courriel']],
  ['phone', ['Phone or fax', 'Téléphone ou télécopieur']],
  ['address', ['Street address', 'Adresse']],
  ['city', ['City', 'Ville']],
  ['province', ['Province', 'Province']],
  ['postal', ['Postal code', 'Code postal']],
  ['country', ['Country', 'Pays']],
  ['gst', ['GST/HST number', 'Numéro de TPS/TVH']],
  ['qst', ['QST number', 'Numéro de TVQ']],
  ['neq', ['NEQ', 'NEQ']],
];
/** @type {Map<Kind, Text>} */
const KIND_NAMES = new Map(KINDS);

/** @type {Record<Problem, Text>} */
const PROBLEMS = {
  accent: [
    "An accent was already lost in the file, so it can't be recovered.",
    'Un accent était déjà perdu dans le fichier et ne peut pas être récupéré.',
  ],
  shortened: [
    'The spreadsheet shortened this number. Widen the column or format it as text, then export again.',
    'Le tableur a abrégé ce numéro. Élargissez la colonne ou mettez-la en format texte, puis exportez de nouveau.',
  ],
  postal: ['Not a complete Canadian postal code.', "Ce n'est pas un code postal canadien complet."],
  'postal-province': [
    'This postal code belongs to another province.',
    'Ce code postal appartient à une autre province.',
  ],
  phone: [
    'Not a complete Canadian or US phone number.',
    "Ce n'est pas un numéro de téléphone canadien ou américain complet.",
  ],
  'phone-area': ['The area code is missing.', "L'indicatif régional manque."],
  'phone-two': ['Several numbers in one cell.', 'Plusieurs numéros dans une cellule.'],
  province: ['Not a province or territory.', "Ce n'est ni une province ni un territoire."],
  email: ['Not a complete email address.', "Ce n'est pas une adresse courriel complète."],
  'email-two': ['Several addresses in one cell.', 'Plusieurs adresses dans une cellule.'],
  neq: [
    'The NEQ has 10 digits and starts with 11, 22, 33 or 88.',
    'Le NEQ a 10 chiffres et commence par 11, 22, 33 ou 88.',
  ],
  gst: [
    'A GST/HST number has 9 digits, often followed by RT and 4 digits.',
    'Un numéro de TPS/TVH a 9 chiffres, souvent suivis de RT et de 4 chiffres.',
  ],
  'gst-digit': [
    "A digit is wrong: these 9 don't pass the check every business number passes.",
    'Un chiffre est faux : ces 9 chiffres échouent au contrôle que tout numéro d’entreprise réussit.',
  ],
  'gst-program': [
    'A GST/HST account has the letters RT. Other letters are another CRA account.',
    "Un compte de TPS/TVH porte les lettres RT. D'autres lettres désignent un autre compte de l'ARC.",
  ],
  qst: [
    'A QST number has 10 digits, often followed by TQ and 4 digits.',
    'Un numéro de TVQ a 10 chiffres, souvent suivis de TQ et de 4 chiffres.',
  ],
};

/** @type {Record<Reason, Text>} */
const REASONS = {
  email: ['same email', 'même courriel'],
  phone: ['same name and phone', 'même nom et même téléphone'],
  postal: ['same name and postal code', 'même nom et même code postal'],
  neq: ['same NEQ', 'même NEQ'],
  gst: ['same GST number', 'même numéro de TPS'],
  qst: ['same QST number', 'même numéro de TVQ'],
};

/** One of the two texts, for files and pickers, which are in a single language. @param {Text} text */
const inPageLanguage = (text) => text[isFrench() ? 1 : 0];

/** @param {number} row */
const lineOf = (row) => row + FIRST_LINE;

/* ---------- options ---------- */

/** @returns {import('./list.js').Options} */
function options() {
  return {
    phone: /** @type {import('./fixes.js').PhoneFormat} */ (byId('phone-format', HTMLSelectElement).value),
    province: /** @type {import('./fixes.js').ProvinceFormat} */ (
      byId('province-format', HTMLSelectElement).value
    ),
    dropCopies: byId('drop-copies', HTMLInputElement).checked,
  };
}

/** One picker per column, next to a value from it, so a wrong guess is easy to see. */
function renderPicks() {
  if (!list) return;
  const { headers, rows, kinds } = list;
  byId('picks', HTMLDivElement).replaceChildren(
    ...headers.map((header, column) => {
      const row = document.createElement('div');
      const label = document.createElement('label');
      const select = document.createElement('select');
      const value = document.createElement('span');
      select.id = `pick-${column}`;
      label.htmlFor = select.id;
      label.textContent = header;
      value.className = 'value';
      value.textContent = rows.find((cells) => cells[column].trim() !== '')?.[column] ?? '';
      select.append(
        ...KINDS.map(
          ([kind, names]) => new Option(inPageLanguage(names), kind, false, kind === kinds[column]),
        ),
      );
      select.addEventListener('change', () => {
        kinds[column] = /** @type {Kind} */ (select.value);
        clean();
      });
      row.append(label, value, select);
      return row;
    }),
  );
}

// The other texts hold both languages and the stylesheet picks one; a picker can only hold one.
new MutationObserver(renderPicks).observe(document.documentElement, { attributeFilter: ['lang'] });

/* ---------- results ---------- */

/** Cleans the list with the current choices and shows the result. */
function clean() {
  if (!list) return;
  result = fixList(list.rows, list.kinds, options());
  const { changes, checks, duplicates, rows } = result;
  byId('headline', HTMLParagraphElement).replaceChildren(
    both(plural(changes.length, 'en', 'cell', 'cells'), plural(changes.length, 'fr', 'cellule', 'cellules')),
  );
  byId('summary', HTMLParagraphElement).replaceChildren(summary());
  renderTally();
  explainColumns();
  warnIfUnlikely();

  byId('checks', HTMLElement).hidden = checks.length === 0;
  byId('lookup', HTMLParagraphElement).hidden = !list.kinds.some((kind) => kind === 'gst' || kind === 'qst');
  const { headers } = list;
  renderTable(
    'checks-table',
    checks.map(({ row, column, value, problem }) => [
      { label: both('Row', 'Ligne'), value: String(lineOf(row)) },
      { label: both('Column', 'Colonne'), value: headers[column] },
      { label: both('Value', 'Valeur'), value },
      { label: both('Why', 'Pourquoi'), value: both(...PROBLEMS[problem]) },
    ]),
  );

  byId('duplicates', HTMLElement).hidden = duplicates.length === 0;
  byId('duplicates-list', HTMLUListElement).replaceChildren(
    ...duplicates.slice(0, SHOWN_ROWS).map((group) => duplicateItem(group, rows)),
  );
  byId('duplicates-more', HTMLDivElement).replaceChildren(...moreNote(duplicates.length));

  byId('changes', HTMLElement).hidden = changes.length === 0;
  renderTable(
    'changes-table',
    changes.map(({ row, column, before, after, spaces }) => [
      { label: both('Row', 'Ligne'), value: String(lineOf(row)) },
      { label: both('Column', 'Colonne'), value: headers[column] },
      { label: both('Before', 'Avant'), value: spaces ? withNote(before) : before },
      { label: both('After', 'Après'), value: after },
    ]),
  );
}

/** Extra spaces can't be seen, so they are named. @param {string} before */
function withNote(before) {
  const fragment = document.createDocumentFragment();
  const note = document.createElement('span');
  note.className = 'aside';
  note.append(both('extra spaces', 'espaces en trop'));
  fragment.append(before, ' ', note);
  return fragment;
}

/** The result in one or two sentences. */
function summary() {
  if (!result) return '';
  const { changes, checks, duplicates, copies, rows } = result;
  if (changes.length + checks.length + duplicates.length + copies === 0) {
    return both(
      `Nothing to fix in ${plural(rows.length, 'en', 'contact', 'contacts')}. This list is clean.`,
      `Rien à corriger dans ${plural(rows.length, 'fr', 'contact', 'contacts')}. Cette liste est propre.`,
    );
  }
  const touched = new Set(changes.map(({ row }) => row)).size;
  const en = [`In ${count(touched, 'en')} of ${plural(rows.length, 'en', 'contact', 'contacts')}.`];
  const fr = [`Dans ${plural(touched, 'fr', 'contact', 'contacts')} sur ${count(rows.length, 'fr')}.`];
  if (checks.length > 0) {
    en.push(`${plural(checks.length, 'en', 'cell needs', 'cells need')} a look.`);
    fr.push(`${plural(checks.length, 'fr', 'cellule est', 'cellules sont')} à vérifier.`);
  }
  if (duplicates.length > 0) {
    en.push(`${plural(duplicates.length, 'en', 'contact', 'contacts')} may be in the list more than once.`);
    fr.push(
      `${plural(duplicates.length, 'fr', 'contact est', 'contacts sont')} peut-être en double dans la liste.`,
    );
  }
  if (copies > 0) {
    en.push(`${plural(copies, 'en', 'exact copy', 'exact copies')} removed.`);
    fr.push(`${plural(copies, 'fr', 'copie exacte retirée', 'copies exactes retirées')}.`);
  }
  return both(en.join(' '), fr.join(' '));
}

/** One bar per type of data: solid for the cells fixed, dashed for those to check. */
function renderTally() {
  if (!list || !result) return;
  const { kinds } = list;
  /** @type {Map<Kind, { fixed: number, check: number }>} */
  const totals = new Map();
  const add = (/** @type {number} */ column, /** @type {'fixed' | 'check'} */ part) => {
    const total = totals.get(kinds[column]) ?? { fixed: 0, check: 0 };
    total[part] += 1;
    totals.set(kinds[column], total);
  };
  for (const { column } of result.changes) add(column, 'fixed');
  for (const { column } of result.checks) add(column, 'check');
  const most = Math.max(1, ...[...totals.values()].map(({ fixed, check }) => fixed + check));
  const bars = [...totals]
    .sort(([, a], [, b]) => b.fixed + b.check - a.fixed - a.check)
    .map(([kind, { fixed, check }]) => {
      const item = document.createElement('li');
      const name = document.createElement('span');
      const [en, fr] = KIND_NAMES.get(kind) ?? ['', ''];
      name.append(kind === 'other' ? both('Other columns', 'Autres colonnes') : both(en, fr));
      const track = document.createElement('span');
      track.className = 'track';
      for (const [part, size] of /** @type {const} */ ([
        ['fixed', fixed],
        ['check', check],
      ])) {
        if (size === 0) continue;
        const bar = document.createElement('i');
        bar.className = part;
        bar.style.width = `${(100 * size) / most}%`;
        track.append(bar);
      }
      const numbers = document.createElement('span');
      numbers.className = 'numbers';
      numbers.append(
        both(
          [fixed && `${count(fixed, 'en')} fixed`, check && `${count(check, 'en')} to check`]
            .filter(Boolean)
            .join(', '),
          [fixed && plural(fixed, 'fr', 'corrigée', 'corrigées'), check && `${count(check, 'fr')} à vérifier`]
            .filter(Boolean)
            .join(', '),
        ),
      );
      item.append(name, track, numbers);
      return item;
    });
  const holder = document.createElement('ul');
  holder.append(...bars);
  byId('tally', HTMLDivElement).replaceChildren(...(bars.length > 0 ? [holder] : []));
}

/**
 * @param {import('./list.js').Duplicate} group
 * @param {string[][]} rows
 */
function duplicateItem({ rows: members, reasons }, rows) {
  const item = document.createElement('li');
  const why = document.createElement('p');
  why.append(
    both(
      sentence(reasons.map((reason) => REASONS[reason][0])),
      sentence(reasons.map((reason) => REASONS[reason][1])),
    ),
  );
  const contacts = document.createElement('ol');
  contacts.append(
    ...members.slice(0, SHOWN_ROWS).map((row) => {
      const contact = document.createElement('li');
      const line = document.createElement('b');
      line.append(both(`Row ${lineOf(row)}`, `Ligne ${lineOf(row)}`));
      contact.append(
        line,
        ' ',
        rows[row]
          .filter((cell) => cell !== '')
          .slice(0, 5)
          .join(', '),
      );
      return contact;
    }),
  );
  item.append(why, contacts);
  return item;
}

/** @param {string[]} parts */
function sentence(parts) {
  const text = parts.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Says what the page understood, so a wrong guess is easy to spot. */
function explainColumns() {
  if (!list) return;
  const known = list.kinds.filter((kind) => kind !== 'other').length;
  const all = list.kinds.length;
  byId('columns-summary', HTMLSpanElement).replaceChildren(
    both(
      `${count(known, 'en')} of ${plural(all, 'en', 'column', 'columns')} recognized.`,
      `${plural(known, 'fr', 'colonne reconnue', 'colonnes reconnues')} sur ${count(all, 'fr')}.`,
    ),
  );
}

/** Points to the columns when the result looks like a wrong guess. */
function warnIfUnlikely() {
  if (!list || !result) return;
  const { headers, kinds } = list;
  const { rows, checks } = result;
  const warning = byId('warning', HTMLParagraphElement);
  const none = kinds.every((kind) => kind === 'other');
  const wrong = kinds.findIndex((_, column) => {
    const filled = rows.filter((row) => row[column] !== '').length;
    const failed = checks.filter((check) => check.column === column).length;
    return failed > 1 && failed > filled * SUSPICIOUS_SHARE;
  });
  warning.hidden = !none && wrong < 0;
  if (warning.hidden) return;
  byId('columns', HTMLDetailsElement).open = true;
  if (none) {
    warning.replaceChildren(
      both(
        'The page found no column it knows. Say what each one holds below.',
        "La page n'a reconnu aucune colonne. Indiquez ci-dessous ce que chacune contient.",
      ),
    );
    return;
  }
  const [en, fr] = KIND_NAMES.get(kinds[wrong]) ?? ['', ''];
  warning.replaceChildren(
    both(
      `Most of “${headers[wrong]}” doesn't look right for: ${en}. Check below that this is what the column holds.`,
      `La plupart des valeurs de « ${headers[wrong]} » ne correspondent pas à : ${fr}. Vérifiez ci-dessous que la colonne contient bien cela.`,
    ),
  );
}

/* ---------- downloads ---------- */

/** What to check and the possible duplicates of each row, in the page's language. */
function remarks() {
  /** @type {Map<number, string[]>} */
  const toCheck = new Map();
  /** @type {Map<number, string>} */
  const alike = new Map();
  for (const { row, column, problem } of result?.checks ?? []) {
    const text = `${list?.headers[column]}${isFrench() ? ' ' : ''}: ${inPageLanguage(PROBLEMS[problem])}`;
    toCheck.set(row, [...(toCheck.get(row) ?? []), text]);
  }
  for (const { rows, reasons } of result?.duplicates ?? []) {
    const why = reasons.map((reason) => inPageLanguage(REASONS[reason])).join(', ');
    // One more than shown, so that leaving out the row itself still gives the right number.
    const first = rows.slice(0, NAMED_ROWS + 1);
    for (const row of rows) {
      const others = first.filter((other) => other !== row).slice(0, NAMED_ROWS);
      const more = rows.length - 1 - others.length;
      const lines = others.map(lineOf).join(', ');
      const word = inPageLanguage(others.length + more === 1 ? ['Row', 'Ligne'] : ['Rows', 'Lignes']);
      const rest = more > 0 ? inPageLanguage([` and ${more} more`, ` et ${more} de plus`]) : '';
      alike.set(row, `${word} ${lines}${rest} (${why})`);
    }
  }
  return { toCheck, alike };
}

byId('download-list', HTMLButtonElement).addEventListener('click', () => {
  if (!list || !result) return;
  const { toCheck, alike } = remarks();
  const headers = [...list.headers];
  if (toCheck.size > 0) headers.push(inPageLanguage(['To check', 'À vérifier']));
  if (alike.size > 0) headers.push(inPageLanguage(['Possible duplicate', 'Doublon possible']));
  saveCsv(
    inPageLanguage(['contacts-cleaned.csv', 'contacts-nettoyes.csv']),
    headers,
    result.rows.map((row, index) => [
      ...row,
      ...(toCheck.size > 0 ? [(toCheck.get(index) ?? []).join(' ')] : []),
      ...(alike.size > 0 ? [alike.get(index) ?? ''] : []),
    ]),
  );
});

byId('download-changes', HTMLButtonElement).addEventListener('click', () => {
  if (!list || !result) return;
  const { headers } = list;
  saveCsv(
    inPageLanguage(['contacts-changes.csv', 'contacts-corrections.csv']),
    isFrench() ? ['Ligne', 'Colonne', 'Avant', 'Après'] : ['Row', 'Column', 'Before', 'After'],
    result.changes.map(({ row, column, before, after }) => [
      String(lineOf(row)),
      headers[column],
      before,
      after,
    ]),
  );
});

/* ---------- the list ---------- */

const source = fileSource('list', {
  use(records) {
    const contacts = readContacts(records);
    const total = contacts.rows.length;
    if (total === 0) throw new Error('empty');
    list = contacts;
    return [plural(total, 'en', 'contact', 'contacts'), plural(total, 'fr', 'contact', 'contacts')];
  },
  forget() {
    list = null;
  },
  changed: refresh,
  replacing() {
    if (example) source.clear();
    example = false;
  },
});

function refresh() {
  byId('results', HTMLElement).hidden = list === null;
  byId('example-note', HTMLParagraphElement).hidden = !example;
  if (!list) return;
  byId('columns', HTMLDetailsElement).open = false;
  renderPicks();
  clean();
}

byId('sample', HTMLButtonElement).addEventListener('click', () => {
  source.clear();
  example = true;
  source.readText(SAMPLE_LIST, ['example.csv', 'exemple.csv']);
  const results = byId('results', HTMLElement);
  results.focus({ preventScroll: true });
  results.scrollIntoView();
});

byId('clear', HTMLButtonElement).addEventListener('click', () => {
  example = false;
  source.clear();
  refresh();
  byId('start', HTMLHeadingElement).scrollIntoView();
});

for (const id of ['phone-format', 'province-format']) {
  byId(id, HTMLSelectElement).addEventListener('change', clean);
}
byId('drop-copies', HTMLInputElement).addEventListener('change', clean);
