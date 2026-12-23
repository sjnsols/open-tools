// Comparing customer names the way people and banks write them in Québec: legal forms, accents,
// articles, numbered companies, names cut short.
import { plain } from './text.js';

/** Legal forms at the end of a name. */
const LEGAL =
  /^(inc|incorporee?|incorporated|ltee?|ltd|limitee?|limited|enr|enrg|reg|senc|sencrl|srl|corp|corporation|cie|co|llc|llp|lp)$/;
/** Articles at the start of a name. */
const ARTICLE = /^(les?|la|l|the)$/;
/** The number in "9123-4567 Québec inc." */
const NUMBERED = /^\d{8}$/;

/**
 * The words that identify a customer: "Les Entreprises Démo Inc." → entreprises, demo.
 * @param {string} name
 * @returns {string[]}
 */
export function nameWords(name) {
  const words = plain(name)
    .replace(/\b(\d{4})[- ](\d{4})\b/g, '$1$2')
    .replace(/\b(?:[a-z]\.){2,}[a-z]?/g, (initials) => initials.replaceAll('.', ''))
    .replace(/&|\band\b/g, ' et ')
    .replace(/\bste[-. ]+/g, 'sainte ')
    .replace(/\bst[-. ]+/g, 'saint ')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  let from = 0;
  let to = words.length;
  while (to > 0 && LEGAL.test(words[to - 1])) to -= 1;
  while (from < to && ARTICLE.test(words[from])) from += 1;
  return from < to ? words.slice(from, to) : words;
}

/** One text per customer, for exact comparisons. @param {string} name */
export const nameKey = (name) => nameWords(name).join(' ');

/**
 * @typedef {{ words: string[], key: string, sorted: string, number: string | undefined }} Name
 * A name taken apart once, so long lists can be compared quickly.
 */

/** @param {string} name @returns {Name} */
export function readName(name) {
  const words = nameWords(name);
  return {
    words,
    key: words.join(' '),
    sorted: [...words].sort().join(' '),
    number: words.find((word) => NUMBERED.test(word)),
  };
}

/**
 * How alike two names are: 1 is the same name, below 0.6 is another customer.
 * @param {string} a
 * @param {string} b
 */
export const likeness = (a, b) => compareNames(readName(a), readName(b));

/** @param {Name} a @param {Name} b @returns {number} the same scale as `likeness` */
export function compareNames(a, b) {
  const [short, long] = a.words.length <= b.words.length ? [a, b] : [b, a];
  if (short.words.length === 0) return 0;
  if (short.sorted === long.sorted) return 1;

  // Numbered companies share every other word ("Québec inc."), so only the number counts.
  if (a.number !== b.number) return a.number && b.number ? 0 : wordLikeness(short.words, long.words) / 2;
  if (a.number) return 0.95;

  // Banks cut long names: "BOULANGERIE DEM". One word alone says too little to count.
  const [cut, full] = a.key.length < b.key.length ? [a.key, b.key] : [b.key, a.key];
  if (cut.length >= 8 && cut.includes(' ') && full.startsWith(cut)) return 0.85;
  return wordLikeness(short.words, long.words);
}

/** The share of words two names have in common. @param {string[]} short @param {string[]} long */
function wordLikeness(short, long) {
  const left = [...long];
  let common = 0;
  for (const word of short) {
    let best = 0;
    let bestIndex = -1;
    left.forEach((other, index) => {
      const score = sameWord(word, other);
      if (score > best) [best, bestIndex] = [score, index];
    });
    if (bestIndex > -1) left.splice(bestIndex, 1);
    common += best;
  }
  return (2 * common) / (short.length + long.length);
}

/** 1 for the same word, less for a typo or an initial, 0 for another word. @param {string} a @param {string} b */
function sameWord(a, b) {
  if (a === b) return 1;
  if (/\d/.test(a + b)) return 0;
  if ((a.length === 1 || b.length === 1) && a[0] === b[0]) return 0.5;
  return Math.min(a.length, b.length) >= 5 && oneEditApart(a, b) ? 0.8 : 0;
}

/** One letter added, missing, changed, or two swapped. @param {string} a @param {string} b */
function oneEditApart(a, b) {
  const [x, y] = a.length <= b.length ? [a, b] : [b, a];
  if (y.length - x.length > 1) return false;
  let i = 0;
  while (i < x.length && x[i] === y[i]) i += 1;
  if (x.length < y.length) return x.slice(i) === y.slice(i + 1);
  if (x.slice(i + 1) === y.slice(i + 1)) return true;
  return x[i] === y[i + 1] && x[i + 1] === y[i] && x.slice(i + 2) === y.slice(i + 2);
}
