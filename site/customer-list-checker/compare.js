// Pairing two customer lists. Pure functions, no page access.
import { compareNames, nameWords, readName } from '../shared/names.js';

/**
 * @typedef {import('./records.js').CustomerRecord} CustomerRecord
 * @typedef {'name' | 'email' | 'phone'} Why what makes two records look like one customer
 * @typedef {{ first: CustomerRecord, second: CustomerRecord, why: Why }} Pair
 * @typedef {{ onlyFirst: CustomerRecord[], onlySecond: CustomerRecord[], same: Pair[], maybe: Pair[] }} Comparison
 * @typedef {{ field: 'name' | 'spelling' | 'email' | 'phone' | 'address', first: string, second: string }} Difference
 * `spelling` is a name that differs only by accents, punctuation, word order, an article or the legal form. An empty
 * side means that only the other record has it.
 * @typedef {{
 *   record: CustomerRecord, index: number, names: import('../shared/names.js').Name[],
 *   emails: string[], phones: string[],
 * }} Item
 * `emails` and `phones` leave out the ones too many records share.
 */

/** From here up, the name alone is enough. */
const SAME_NAME = 0.9;
/** From here up, the name counts together with an email or a phone, and is worth a look alone. */
const SIMILAR_NAME = 0.6;
/** A word shared by more records than this ("construction") says little, and would make long lists slow. */
const COMMON_WORD = 200;
/** An email or phone on more records than this ("none@example.com", a property manager) identifies nobody. */
const COMMON_CONTACT = 5;

/**
 * @param {CustomerRecord[]} first
 * @param {CustomerRecord[]} second
 * @returns {Comparison}
 */
export function compareLists(first, second) {
  const common = new Set([...commonContacts(first), ...commonContacts(second)]);
  const telling = (/** @type {string} */ contact) => !common.has(contact);
  const [a, b] = [first, second].map((list) =>
    list.map((record, index) => ({
      record,
      index,
      names: [record.name, ...record.otherNames].map(readName),
      emails: record.emails.filter(telling),
      phones: record.phones.filter(telling),
    })),
  );
  const candidatesOf = makeIndex(b);
  const pairs = a.flatMap((item) => [...candidatesOf(item)].flatMap((other) => scorePair(item, other)));
  // The best pairs are settled first, so an exact name is never taken by a close one.
  pairs.sort((x, y) => y.score - x.score || x.a.index - y.a.index || x.b.index - y.b.index);

  const [usedFirst, usedSecond] = [new Set(), new Set()];
  const settled = pairs.filter((pair) => {
    if (usedFirst.has(pair.a) || usedSecond.has(pair.b)) return false;
    usedFirst.add(pair.a);
    usedSecond.add(pair.b);
    return true;
  });
  settled.sort((x, y) => x.a.index - y.a.index);
  const toPair = (/** @type {typeof settled[0]} */ pair) => ({
    first: pair.a.record,
    second: pair.b.record,
    why: pair.why,
  });
  return {
    onlyFirst: a.filter((item) => !usedFirst.has(item)).map((item) => item.record),
    onlySecond: b.filter((item) => !usedSecond.has(item)).map((item) => item.record),
    same: settled.filter((pair) => pair.sure).map(toPair),
    maybe: settled.filter((pair) => !pair.sure).map(toPair),
  };
}

/** The emails and phones that are on too many records of a list. @param {CustomerRecord[]} records */
function commonContacts(records) {
  /** @type {Map<string, number>} */
  const uses = new Map();
  for (const { emails, phones } of records) {
    for (const contact of [...emails, ...phones]) uses.set(contact, (uses.get(contact) ?? 0) + 1);
  }
  return [...uses].filter(([, times]) => times > COMMON_CONTACT).map(([contact]) => contact);
}

/**
 * @param {Item} a
 * @param {Item} b
 * @returns {{ a: Item, b: Item, score: number, sure: boolean, why: Why }[]} one, or none when nothing links them
 */
function scorePair(a, b) {
  const name = Math.max(...a.names.flatMap((x) => b.names.map((y) => compareNames(x, y))));
  const email = shared(a.emails, b.emails);
  const phone = shared(a.phones, b.phones);
  if (name < SIMILAR_NAME && !email && !phone) return [];
  const sure = name >= SAME_NAME || (name >= SIMILAR_NAME && (email || phone));
  const score = (sure ? 10 : 0) + name + (email ? 0.3 : 0) + (phone ? 0.2 : 0);
  const why = name >= SIMILAR_NAME ? 'name' : email ? 'email' : 'phone';
  return [{ a, b, score, sure, why }];
}

/** @param {string[]} x @param {string[]} y */
const shared = (x, y) => x.some((value) => y.includes(value));

/**
 * Finds the records worth comparing with one, instead of all of them: those with the same name,
 * email or phone, or a word that starts the same way.
 * @param {Item[]} items
 * @returns {(item: Item) => Set<Item>}
 */
function makeIndex(items) {
  /** @type {Map<string, Item[]>} */
  const index = new Map();
  for (const item of items) {
    for (const key of [...exactKeys(item), ...wordKeys(item)]) {
      const found = index.get(key);
      if (found) found.push(item);
      else index.set(key, [item]);
    }
  }
  return (item) => {
    const byWord = wordKeys(item)
      .map((key) => index.get(key) ?? [])
      .filter((found) => found.length > 0)
      .sort((x, y) => x.length - y.length);
    // When every word is common, the least common one still has to do.
    const useful = byWord.filter((found, rank) => rank === 0 || found.length <= COMMON_WORD);
    return new Set([...exactKeys(item).flatMap((key) => index.get(key) ?? []), ...useful.flat()]);
  };
}

/** @param {Item} item */
const exactKeys = ({ names, emails, phones }) => [
  ...names.map(({ key }) => `name ${key}`),
  ...emails.map((email) => `email ${email}`),
  ...phones.map((phone) => `phone ${phone}`),
];

/** The start of each word: "BOULANGERIE DEM" and "Boulangerie Démo" share "bou" and "dem". @param {Item} item */
const wordKeys = ({ names }) => [
  ...new Set(
    names.flatMap(({ words }) => words.map((word) => `word ${/\d/.test(word) ? word : word.slice(0, 3)}`)),
  ),
];

/**
 * What isn't the same in two records of one customer.
 * @param {CustomerRecord} first
 * @param {CustomerRecord} second
 * @returns {Difference[]}
 */
export function differences(first, second) {
  /** @type {Difference[]} */
  const found = [];
  const add = (/** @type {Difference['field']} */ field, /** @type {string} */ a, /** @type {string} */ b) =>
    found.push({ field, first: a, second: b });

  if (sameText(first.name) !== sameText(second.name)) {
    add(
      readName(first.name).sorted === readName(second.name).sorted ? 'spelling' : 'name',
      first.name,
      second.name,
    );
  }
  if (differ(first.emails, second.emails)) add('email', first.emails.join(', '), second.emails.join(', '));
  if (differ(first.phones, second.phones)) add('phone', showPhones(first), showPhones(second));
  const [a, b] = [showAddress(first), showAddress(second)];
  // Streets are written in too many ways to compare; the postal code settles most of them.
  const moved = first.postal !== '' && second.postal !== '' && first.postal !== second.postal;
  if (moved || (a === '') !== (b === '')) add('address', a, b);
  return found;
}

/** Capitals and extra spaces aren't a difference. @param {string} text */
const sameText = (text) => text.toLowerCase().replace(/\s+/g, ' ').trim();

/** One shared value is enough to agree. @param {string[]} a @param {string[]} b */
const differ = (a, b) => (a.length > 0 || b.length > 0) && !shared(a, b);

/** @param {CustomerRecord} record */
const showPhones = ({ phones }) =>
  phones.map((digits) => `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`).join(', ');

/** @param {CustomerRecord} record */
const showAddress = ({ address, postal }) =>
  [address, /^[A-Z]/.test(postal) ? `${postal.slice(0, 3)} ${postal.slice(3)}` : postal]
    .filter(Boolean)
    .join(' ');

/** Records of one list that have the same name. @param {CustomerRecord[]} records @returns {CustomerRecord[][]} */
export function findDuplicates(records) {
  /** @type {Map<string, CustomerRecord[]>} */
  const byName = new Map();
  for (const record of records) {
    const key = nameWords(record.name).join(' ');
    byName.set(key, [...(byName.get(key) ?? []), record]);
  }
  return [...byName.values()].filter((group) => group.length > 1);
}
