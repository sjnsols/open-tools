// Cleaning one cell of a contact list. Each fixer returns the cell as it should be written and, when
// something needs a person, a problem code. A cell with a problem is never changed beyond its spaces:
// a wrong guess in a contact list is worse than a mess.
import { plain } from '../shared/text.js';
import { MUNICIPALITIES } from './municipalities.js';

/**
 * @typedef {'company' | 'first' | 'last' | 'person' | 'email' | 'phone' | 'address' | 'city' | 'province'
 *   | 'postal' | 'country' | 'neq' | 'gst' | 'qst' | 'other'} Kind
 * @typedef {'accent' | 'shortened' | 'postal' | 'postal-province' | 'phone' | 'phone-area' | 'phone-two'
 *   | 'province' | 'email' | 'email-two' | 'neq' | 'gst' | 'gst-digit' | 'gst-program' | 'qst'} Problem
 * @typedef {'514-555-0123' | '514 555-0123' | '(514) 555-0123' | '5145550123'} PhoneFormat
 * @typedef {'code' | 'en' | 'fr'} ProvinceFormat
 * @typedef {{ phone?: PhoneFormat, province?: ProvinceFormat }} Formats
 * @typedef {{ value: string, problem?: Problem }} Fixed
 */

/* ---------- text: spaces and accents ---------- */

/** What Windows-1252 shows for the bytes 0x80 to 0x9F; the rest of its bytes equal their character. */
const WINDOWS_1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';

/**
 * Undoes "MontrÃ©al": UTF-8 text once opened as Windows-1252. Returns the text as it is unless every
 * character maps back to a byte and the bytes are valid UTF-8, which real words almost never are.
 * @param {string} text
 */
function repairAccents(text) {
  if (!/[ÂÃâ]/.test(text)) return text;
  const bytes = [];
  for (const character of text) {
    const code = character.charCodeAt(0);
    const special = WINDOWS_1252.indexOf(character);
    if (special > -1) bytes.push(0x80 + special);
    else if (code < 256) bytes.push(code);
    else return text;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes));
  } catch {
    return text;
  }
}

/** One space between words, none around, and each accent joined to its letter. @param {string} text */
const tidy = (text) =>
  repairAccents(text)
    .normalize('NFC')
    .replace(/[^\S\n]+/g, ' ')
    .trim();

/* ---------- postal code ---------- */

/**
 * The first letter says the province (Canada Post, "Postal codes", addressing guidelines). D, F, I, O, Q
 * and U are never used, which is why O and I in a digit's place can only be 0 and 1.
 * @type {Record<string, string[]>}
 */
const POSTAL_PROVINCES = {
  A: ['NL'],
  B: ['NS'],
  C: ['PE'],
  E: ['NB'],
  G: ['QC'],
  H: ['QC'],
  J: ['QC'],
  K: ['ON'],
  L: ['ON'],
  M: ['ON'],
  N: ['ON'],
  P: ['ON'],
  R: ['MB'],
  S: ['SK'],
  T: ['AB'],
  V: ['BC'],
  X: ['NT', 'NU'],
  Y: ['YT'],
};
const POSTAL = /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]\d[ABCEGHJ-NPRSTV-Z]\d$/;

/** @param {string} text @returns {Fixed} */
function fixPostal(text) {
  const letters = [...text.toUpperCase().replace(/[^A-Z0-9]/g, '')];
  const code = letters
    .map((letter, index) => (index % 2 === 0 ? letter : letter.replace('O', '0').replace(/[IL]/, '1')))
    .join('');
  if (!POSTAL.test(code)) return { value: text, problem: 'postal' };
  return { value: `${code.slice(0, 3)} ${code.slice(3)}` };
}

/** The provinces a clean postal code can be in; none when it isn't one. @param {string} postal */
export function postalProvinces(postal) {
  if (!POSTAL.test(postal.replace(' ', ''))) return [];
  // Federal offices in Gatineau use Ottawa's K1A.
  return postal.startsWith('K1A') ? ['ON', 'QC'] : POSTAL_PROVINCES[postal[0]];
}

/* ---------- phone ---------- */

const EXTENSION = /[\s,;]*(?:(poste|p\.)|ext(?:ension)?|x|#)\s*[.:]?\s*(\d{1,6})$/i;
/** Area codes and exchanges never start with 0 or 1 in Canada and the United States. */
const NORTH_AMERICAN = /^([2-9]\d\d)([2-9]\d\d)(\d{4})$/;

/** @type {Record<PhoneFormat, (area: string, exchange: string, line: string) => string>} */
const PHONE = {
  '514-555-0123': (a, b, c) => `${a}-${b}-${c}`,
  '514 555-0123': (a, b, c) => `${a} ${b}-${c}`,
  '(514) 555-0123': (a, b, c) => `(${a}) ${b}-${c}`,
  5145550123: (a, b, c) => a + b + c,
};

/** @param {string} text @param {PhoneFormat} format @returns {Fixed} */
function fixPhone(text, format) {
  // Numbers from other countries have formats of their own.
  if (/^\+(?!\s*1\b|1)/.test(text)) return { value: text };
  const extension = EXTENSION.exec(text);
  const main = extension ? text.slice(0, extension.index) : text;
  if (/[a-z]/i.test(main)) return { value: text, problem: 'phone' };
  const digits = main.replace(/\D/g, '');
  if (digits.length === 7) return { value: text, problem: 'phone-area' };
  if (digits.length >= 20) return { value: text, problem: 'phone-two' };
  const parts = NORTH_AMERICAN.exec(digits.length === 11 ? digits.replace(/^1/, '') : digits);
  if (!parts) return { value: text, problem: 'phone' };
  const number = PHONE[format](parts[1], parts[2], parts[3]);
  if (!extension) return { value: number };
  return { value: `${number} ${extension[1] ? 'poste' : 'ext.'} ${extension[2]}` };
}

/* ---------- province ---------- */

/** Code, English name, French name, then other ways people write it. */
const PROVINCES = [
  ['AB', 'Alberta', 'Alberta', 'alta', 'alb'],
  ['BC', 'British Columbia', 'Colombie-Britannique', 'cb'],
  ['MB', 'Manitoba', 'Manitoba', 'man'],
  ['NB', 'New Brunswick', 'Nouveau-Brunswick'],
  [
    'NL',
    'Newfoundland and Labrador',
    'Terre-Neuve-et-Labrador',
    'newfoundland',
    'terreneuve',
    'nf',
    'nfld',
    'tnl',
  ],
  ['NS', 'Nova Scotia', 'Nouvelle-Écosse'],
  ['NT', 'Northwest Territories', 'Territoires du Nord-Ouest', 'nwt', 'tno'],
  ['NU', 'Nunavut', 'Nunavut'],
  ['ON', 'Ontario', 'Ontario', 'ont'],
  ['PE', 'Prince Edward Island', 'Île-du-Prince-Édouard', 'pei', 'ipe'],
  ['QC', 'Quebec', 'Québec', 'que', 'pq', 'provincedequebec', 'provinceofquebec'],
  ['SK', 'Saskatchewan', 'Saskatchewan', 'sask'],
  ['YT', 'Yukon', 'Yukon', 'yukonterritory', 'yk', 'yn'],
];
/** @param {string} text */
const lettersOf = (text) =>
  plain(text)
    .replace(/&/g, 'and')
    .replace(/[^a-z]/g, '');
const PROVINCE_OF = new Map(PROVINCES.flatMap((names) => names.map((name) => [lettersOf(name), names])));

/**
 * The two-letter code of a province however it is written, or '' when unknown.
 * "NE" could be Nebraska, but "N.-É." can only be Nouvelle-Écosse; the same goes for "T.-N.".
 * @param {string} text
 */
export function provinceCode(text) {
  const key = lettersOf(text);
  if (key === 'ne' && /é/i.test(text)) return 'NS';
  if (key === 'tn' && text.includes('.')) return 'NL';
  return PROVINCE_OF.get(key)?.[0] ?? '';
}

/** @param {string} text @param {ProvinceFormat} format @returns {Fixed} */
function fixProvince(text, format) {
  const names = PROVINCES.find(([code]) => code === provinceCode(text));
  if (!names) return { value: text, problem: 'province' };
  return { value: names[{ code: 0, en: 1, fr: 2 }[format]] };
}

/* ---------- city ---------- */

/** @param {string} name */
const cityKey = (name) =>
  plain(name)
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\bst\b/g, 'saint')
    .replace(/\bste\b/g, 'sainte')
    .trim();
const OFFICIAL = new Map(MUNICIPALITIES.map((name) => [cityKey(name), name]));

/** The same few cities come back on thousands of rows. @type {Map<string, string>} */
const spelled = new Map();

/** The official spelling of a Québec municipality, or the text as it is. @param {string} city */
export function officialCity(city) {
  const known = spelled.get(city) ?? OFFICIAL.get(cityKey(city)) ?? city;
  spelled.set(city, known);
  return known;
}

/* ---------- email ---------- */

const EMAIL = /^[^\s@<>(),;:"[\]\\]+@(?:[^\s@<>(),;:"[\]\\.]+\.)+[^\s@<>(),;:"[\]\\.\d]{2,}$/;

/** @param {string} text @returns {Fixed} */
function fixEmail(text) {
  const email = text
    .replace(/^mailto:/i, '')
    .replace(/^[<\s]+|[>\s.,;]+$/g, '')
    .toLowerCase();
  if ((email.match(/@/g) ?? []).length > 1) return { value: text, problem: 'email-two' };
  return EMAIL.test(email) && !email.includes('..') ? { value: email } : { value: text, problem: 'email' };
}

/* ---------- business numbers ---------- */

/** The first two digits give the legal form (Registraire des entreprises): 11, 22, 33 or 88. */
const NEQ = /^(?:11|22|33|88)\d{8}$/;

/** @param {string} text @returns {Fixed} */
function fixNeq(text) {
  const digits = text.replace(/[\s.-]/g, '');
  return NEQ.test(digits) ? { value: digits } : { value: text, problem: 'neq' };
}

/** The Luhn check every business number passes: one wrong or swapped digit fails it. @param {string} digits */
function passesLuhn(digits) {
  const sum = [...digits].reverse().reduce((total, digit, index) => {
    const value = Number(digit) * (index % 2 === 1 ? 2 : 1);
    return total + (value > 9 ? value - 9 : value);
  }, 0);
  return sum % 10 === 0;
}

/** Nine digits, then RT and four digits for a GST/HST account (Canada Revenue Agency). @param {string} text @returns {Fixed} */
function fixGst(text) {
  const parts = /^(\d{9})(?:([A-Z]{2})(\d{4}))?$/.exec(text.toUpperCase().replace(/[\s.-]/g, ''));
  if (!parts) return { value: text, problem: 'gst' };
  if (!passesLuhn(parts[1])) return { value: text, problem: 'gst-digit' };
  if (parts[2] && parts[2] !== 'RT') return { value: text, problem: 'gst-program' };
  return { value: parts[2] ? `${parts[1]} RT${parts[3]}` : parts[1] };
}

/** Ten digits, then TQ and four digits (Revenu Québec). @param {string} text @returns {Fixed} */
function fixQst(text) {
  const parts = /^(\d{10})(?:TQ(\d{4}))?$/.exec(text.toUpperCase().replace(/[\s.-]/g, ''));
  if (!parts) return { value: text, problem: 'qst' };
  return { value: parts[2] ? `${parts[1]} TQ${parts[2]}` : parts[1] };
}

/* ---------- any cell ---------- */

/** Excel's short form of a long number: the missing digits are gone from the file. */
const SHORTENED = /^\d(?:[.,]\d+)?E\+\d+$/i;
/** Longer than any number, address or code: such a cell is kept as text. */
const LONGEST = 500;
const NUMBERS = new Set(['phone', 'neq', 'gst', 'qst']);

/**
 * @param {Kind} kind what the column holds
 * @param {string} raw
 * @param {Formats} [formats]
 * @returns {Fixed}
 */
export function fixCell(kind, raw, formats = {}) {
  const text = tidy(raw);
  if (text === '') return { value: '' };
  if (text.includes('\ufffd')) return { value: text, problem: 'accent' };
  if (NUMBERS.has(kind) && SHORTENED.test(text)) return { value: text, problem: 'shortened' };
  if (text.length > LONGEST) return { value: text };
  switch (kind) {
    case 'postal':
      return fixPostal(text);
    case 'phone':
      return fixPhone(text, formats.phone ?? '514-555-0123');
    case 'province':
      return fixProvince(text, formats.province ?? 'code');
    case 'email':
      return fixEmail(text);
    case 'neq':
      return fixNeq(text);
    case 'gst':
      return fixGst(text);
    case 'qst':
      return fixQst(text);
    default:
      return { value: text };
  }
}
