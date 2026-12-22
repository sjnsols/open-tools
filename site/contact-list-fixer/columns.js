// Finding the header row of a contact list and what each column holds, from its name or its content.
import { plain } from '../shared/text.js';
import { fixCell } from './fixes.js';

/** @typedef {import('./fixes.js').Kind} Kind */

/**
 * Words in column names, English and French, without accents. The first kind that matches wins, so the
 * precise ones come first ("Postal code" before "Code", "Company phone" is a phone).
 * @type {[Kind, RegExp][]}
 */
const NAMES = [
  ['email', /\b(e-?mails?|courriels?|mail|adresse electronique)\b/],
  ['postal', /\b(postal|postcode|zip)\b/],
  ['neq', /\b(neq|numero d'entreprise|quebec enterprise number)\b/],
  ['qst', /\b(qst|tvq)\b/],
  ['gst', /\b(gst|hst|tps|tvh|business number|bn)\b/],
  ['phone', /\b(phones?|telephones?|tel|mobiles?|cell|cellulaires?|cellular|fax|telecopieurs?)\b/],
  ['province', /\b(prov|provinces?|state)\b/],
  ['country', /\b(country|pays)\b/],
  ['city', /\b(city|ville|town|municipalites?|municipality|localite)\b/],
  ['address', /\b(address|adresse|street|rue)\b/],
  ['first', /\b(first|given|prenoms?)\b/],
  ['last', /\b(last|surname|family|nom de famille)\b/],
  ['person', /\b(contacts?|full name|nom complet|person|personne)\b/],
  [
    'company',
    /\b(company|compagnie|business|entreprise|organi[sz]ation|organisme|customers?|clients?|account|compte|vendor|supplier|fournisseurs?)\b/,
  ],
];
/** Columns about a customer or a phone rather than its name or number: "Client ID", "Phone type". */
const ABOUT =
  /\b(id|number|numero|no|code|type|since|depuis|date|status|statut|opt|consent|consentement|notes?)\b/;
/** A number, code or date in the name is expected here: "Phone number", "Postal code", "GST no". */
const NUMBERED = new Set(['postal', 'neq', 'qst', 'gst', 'phone']);
const NAME_ONLY = /^(nom|name)$/;

/** Rows looked at to find the header: reports can start with a few title lines. */
const TOP_LINES = 15;
/** Filled cells looked at to recognize a column by its content. */
const SAMPLE = 50;

/** @param {string} header @returns {Kind | null} */
function kindFromName(header) {
  const name = plain(header)
    .replace(/[’`]/g, "'")
    .replace(/[_/#:°]+/g, ' ');
  const kind = NAMES.find(([, words]) => words.test(name))?.[0] ?? null;
  if (kind === null || !ABOUT.test(name)) return kind;
  return NUMBERED.has(kind) && !/\b(type|opt|consent|consentement)\b/.test(name) ? kind : null;
}

/** A cell that can only be data: a header is never an email address or a postal code. @param {string} cell */
const isData = (cell) =>
  cell.trim() !== '' &&
  /** @type {Kind[]} */ (['email', 'postal', 'phone']).some((kind) => !fixCell(kind, cell).problem);

/**
 * The kind most of a column's cells fit, when at least three quarters do.
 * @param {string[]} cells
 * @returns {Kind | null}
 */
function kindFromContent(cells) {
  const filled = cells.filter((cell) => cell.trim() !== '').slice(0, SAMPLE);
  if (filled.length === 0) return null;
  const fits = (/** @type {Kind} */ kind) =>
    filled.filter((cell) => !fixCell(kind, cell).problem).length >= filled.length * 0.75;
  return /** @type {Kind[]} */ (['email', 'postal', 'phone', 'province']).find(fits) ?? null;
}

/** @param {string[]} record */
const knownNames = (record) => record.filter((cell) => cell.length <= 40 && kindFromName(cell)).length;

/**
 * @param {string[][]} records rows with at least one filled cell
 * @returns {{ headers: string[], rows: string[][], kinds: Kind[] }}
 */
export function readContacts(records) {
  const top = records.slice(0, TOP_LINES);
  const scores = top.map((record) => (record.some(isData) ? 0 : knownNames(record)));
  const best = Math.max(0, ...scores);
  // With no known name, the first row is still the header, unless it holds a contact.
  const headerRow = best > 0 ? scores.indexOf(best) : records[0]?.some(isData) ? -1 : 0;
  const rows = records.slice(headerRow + 1);
  const width = records
    .slice(Math.max(0, headerRow))
    .reduce((most, record) => Math.max(most, record.length), 0);
  const names = headerRow < 0 ? [] : records[headerRow];
  const headers = Array.from({ length: width }, (_, i) => names[i]?.trim() || `Column ${i + 1}`);
  const kinds = headers.map((header, column) => {
    const byName = names[column] ? kindFromName(header) : null;
    return byName ?? kindFromContent(rows.map((row) => row[column] ?? '')) ?? 'other';
  });
  // "Nom" next to "Prénom" is a last name; alone, it is the company or the person.
  headers.forEach((header, column) => {
    if (kinds[column] !== 'other' || !NAME_ONLY.test(plain(header))) return;
    kinds[column] = kinds.includes('first') ? 'last' : kinds.includes('company') ? 'person' : 'company';
  });
  return { headers, rows: rows.map((row) => headers.map((_, i) => row[i] ?? '')), kinds };
}
