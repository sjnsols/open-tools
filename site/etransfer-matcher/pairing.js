// Deciding which open invoices each transfer pays. Pure functions, no page access.
// Everything is counted in cents, so a match is exact or it isn't one.
import { keysInText, looseKey, normalizeKey } from '../revenue-leak-finder/matching.js';
import { compareNames, readName } from '../shared/names.js';

/**
 * @typedef {import('./open-invoices.js').Invoice} Invoice
 * @typedef {{ date: string, sender: string, message: string, cents: number }} Transfer
 * @typedef {'match' | 'check' | 'none'} Certainty
 * @typedef {'number' | 'name-amount' | 'name-sum' | 'several-ways' | 'similar-name' | 'part' | 'rest'
 *   | 'later' | 'over' | 'amount-only' | 'amount-no-name' | 'name-no-amount' | 'no-name-several'
 *   | 'nothing'} Reason
 * @typedef {{ invoice: Invoice, cents: number, left: number }} Line
 * What a transfer pays on an invoice, and what is left to pay after it.
 * @typedef {{ transfer: Transfer, certainty: Certainty, reason: Reason, lines: Line[], customer: string }} Pair
 * @typedef {{ invoice: Invoice, left: number, partPaid: boolean }} Open
 * @typedef {{ certainty: Certainty, reason: Reason, picks: Open[] }} Finding
 * @typedef {{ name: import('../shared/names.js').Name, label: string, items: Open[] }} Customer
 * @typedef {{ customer: Customer, score: number }} Candidate
 */

/** From here up, two names are the same customer. */
const SAME_NAME = 0.8;
/** From here up, they might be. */
const SIMILAR_NAME = 0.6;
/** Steps before giving up on a sum: enough for every combination of 15 invoices. */
const MAX_STEPS = 300_000;

/**
 * @param {Transfer[]} transfers
 * @param {Invoice[]} invoices
 * @returns {Pair[]} one per transfer, in the same order
 */
export function pair(transfers, invoices) {
  const open = invoices
    .map((invoice) => ({ invoice, left: invoice.cents, partPaid: false }))
    .sort((a, b) => a.invoice.date.localeCompare(b.invoice.date));
  /** @type {Map<Transfer, Pair>} */
  const settled = new Map();
  const inDateOrder = [...transfers].sort((a, b) => a.date.localeCompare(b.date));
  const candidatesFor = customerFinder(open);

  // The surest evidence goes first over all transfers, so a guess never takes the invoice of a sure match.
  /** @type {((transfer: Transfer) => Finding | null)[]} */
  const passes = [
    (transfer) => onlySure(byNumber(transfer, open)),
    (transfer) => onlySure(byName(transfer, candidatesFor(transfer.sender))),
    (transfer) => byNumber(transfer, open),
    (transfer) => byName(transfer, candidatesFor(transfer.sender)),
    (transfer) => byAmountAlone(transfer, open),
  ];
  for (const find of passes) {
    for (const transfer of inDateOrder) {
      const found = settled.has(transfer) ? null : find(transfer);
      if (found) settled.set(transfer, settle(transfer, found));
    }
  }
  return transfers.map(
    (transfer) => settled.get(transfer) ?? explain(transfer, candidatesFor(transfer.sender), open),
  );
}

/** @param {Finding | null} found */
const onlySure = (found) => (found?.certainty === 'match' ? found : null);

/** The invoices with something left to pay. @param {Open[]} items */
const unpaid = (items) => items.filter((item) => item.left > 0);

/**
 * Groups the invoices by customer and compares each sender with each customer only once.
 * @param {Open[]} open
 * @returns {(sender: string) => Candidate[]} the customers with a similar name, closest first
 */
function customerFinder(open) {
  /** @type {Map<string, Customer>} */
  const customers = new Map();
  for (const item of open) {
    const name = readName(item.invoice.customer);
    const customer = customers.get(name.key) ?? { name, label: item.invoice.customer, items: [] };
    customer.items.push(item);
    customers.set(name.key, customer);
  }
  /** @type {Map<string, Candidate[]>} */
  const known = new Map();
  return (sender) => {
    let candidates = known.get(sender);
    if (!candidates) {
      const name = readName(sender);
      candidates = [...customers.values()]
        .map((customer) => ({ customer, score: compareNames(name, customer.name) }))
        .filter(({ score }) => score >= SIMILAR_NAME)
        .sort((a, b) => b.score - a.score);
      known.set(sender, candidates);
    }
    return candidates;
  };
}

/** Takes the money off the invoices. @param {Transfer} transfer @param {Finding} found @returns {Pair} */
function settle(transfer, { certainty, reason, picks }) {
  let money = transfer.cents;
  /** @type {Line[]} */
  const lines = [];
  for (const item of picks) {
    const cents = Math.min(money, item.left);
    if (cents === 0) continue;
    money -= cents;
    item.left -= cents;
    item.partPaid = item.left > 0;
    lines.push({ invoice: item.invoice, cents, left: item.left });
  }
  return { transfer, certainty, reason, lines, customer: lines[0]?.invoice.customer ?? '' };
}

/**
 * Why nothing fits: the customer may be known even when the amount isn't.
 * @param {Transfer} transfer
 * @param {Candidate[]} candidates
 * @param {Open[]} open
 * @returns {Pair}
 */
function explain(transfer, candidates, open) {
  const known = candidates.find(({ score }) => score >= SAME_NAME)?.customer;
  const unnamed = transfer.sender === '' && unpaid(open).some((item) => item.left === transfer.cents);
  return {
    transfer,
    certainty: 'none',
    reason: known ? 'name-no-amount' : unnamed ? 'no-name-several' : 'nothing',
    lines: [],
    customer: known?.label ?? '',
  };
}

/**
 * Invoice numbers written in the transfer's message.
 * @param {Transfer} transfer
 * @param {Open[]} open
 * @returns {Finding | null}
 */
function byNumber(transfer, open) {
  const cited = citedInvoices(transfer.message, open);
  if (cited.length === 0) return null;
  const owed = sum(cited);
  if (owed === transfer.cents) return { certainty: 'match', reason: 'number', picks: cited };
  return { certainty: 'check', reason: owed > transfer.cents ? 'part' : 'over', picks: cited };
}

/** @param {string} message @param {Open[]} open */
function citedInvoices(message, open) {
  if (message === '') return [];
  // A number of one or two digits counts only right after the word "invoice".
  const short = [...message.matchAll(/\b(?:invoice|inv|facture|fact)\.?\s*(?:#|no\.?|n°)?\s*(\d{1,2})\b/gi)];
  const keys = new Set([
    ...keysInText(message).flatMap((word) => [word.whole, ...word.parts]),
    ...short.map((found) => normalizeKey(found[1])),
  ]);
  return unpaid(open).filter(({ invoice }) => {
    const key = normalizeKey(invoice.number);
    return key !== '' && (keys.has(key) || keys.has(looseKey(key)));
  });
}

/**
 * The invoices of the customer whose name is closest to the sender's.
 * @param {Transfer} transfer
 * @param {Candidate[]} candidates closest first
 * @returns {Finding | null}
 */
function byName(transfer, candidates) {
  const owing = candidates.filter(({ customer }) => unpaid(customer.items).length > 0);
  if (owing.length === 0) return null;
  const best = owing[0].score;
  const invoices = unpaid(
    owing.filter(({ score }) => score === best).flatMap(({ customer }) => customer.items),
  );
  const sure = best >= SAME_NAME;
  const found = byTotal(invoices, transfer.cents);
  if (found) {
    if (found.picks.some((item) => item.partPaid))
      return { certainty: 'check', reason: 'rest', picks: found.picks };
    if (!found.only) return { certainty: 'check', reason: 'several-ways', picks: found.picks };
    if (!sure) return { certainty: 'check', reason: 'similar-name', picks: found.picks };
    // With a monthly contract, the transfer may pay last month's invoice, already marked as paid.
    if (found.picks.some((item) => item.invoice.date > transfer.date))
      return { certainty: 'check', reason: 'later', picks: found.picks };
    const reason = found.picks.length === 1 ? 'name-amount' : 'name-sum';
    return { certainty: 'match', reason, picks: found.picks };
  }
  // Less than the only invoice: likely a deposit or a first payment.
  if (sure && invoices.length === 1 && transfer.cents < invoices[0].left) {
    return { certainty: 'check', reason: 'part', picks: invoices };
  }
  return null;
}

/**
 * The invoices that add up to an amount: one alone if there is one, everything the customer owes,
 * or the smallest set. `only` says whether another choice would do as well.
 * @param {Open[]} invoices oldest first
 * @param {number} cents
 * @returns {{ picks: Open[], only: boolean } | null}
 */
function byTotal(invoices, cents) {
  const alone = invoices.filter((item) => item.left === cents);
  if (alone.length > 0) return { picks: [alone[0]], only: alone.length === 1 };
  const owed = sum(invoices);
  if (owed === cents) return { picks: invoices, only: true };
  if (owed < cents) return null;

  /** @type {Open[][]} */
  const sets = [];
  let steps = 0;
  /** @param {number} from @param {number} left @param {number} size @param {Open[]} picks */
  const search = (from, left, size, picks) => {
    if (size === 0) {
      if (left === 0) sets.push([...picks]);
      return;
    }
    for (let i = from; i <= invoices.length - size && sets.length < 2 && steps < MAX_STEPS; i += 1) {
      steps += 1;
      if (invoices[i].left > left) continue;
      picks.push(invoices[i]);
      search(i + 1, left - invoices[i].left, size - 1, picks);
      picks.pop();
    }
  };
  for (let size = 2; size < invoices.length && sets.length < 2 && steps < MAX_STEPS; size += 1) {
    search(0, cents, size, []);
  }
  // When the search stopped early, other sets may exist: don't call it the only one.
  return sets.length > 0 ? { picks: sets[0], only: sets.length === 1 && steps < MAX_STEPS } : null;
}

/**
 * The only open invoice at exactly that amount: a person often pays for a company.
 * @param {Transfer} transfer
 * @param {Open[]} open
 * @returns {Finding | null}
 */
function byAmountAlone(transfer, open) {
  const same = unpaid(open).filter((item) => item.left === transfer.cents);
  if (same.length !== 1) return null;
  const reason = transfer.sender === '' ? 'amount-no-name' : 'amount-only';
  return { certainty: 'check', reason, picks: same };
}

/** @param {Open[]} items */
const sum = (items) => items.reduce((total, item) => total + item.left, 0);
