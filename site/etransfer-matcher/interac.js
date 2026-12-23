// Finding who sent an Interac e-Transfer from the words a bank puts on the transaction line.

/** How banks name an e-Transfer: "INTERAC e-Transfer", "Virement Interac", TD's "E-TFR". */
const KIND = /(?:interac\s+)?\be-?\s?(?:transfers?|tfr)\b|virements?\s+interac\b/i;
/** Money sent, a cancelled transfer or a fee: not a payment from a customer. */
const NOT_RECEIVED = /annul|cancel|\b(?:frais|fees?|sent|envoyé|envoye)\b/i;
/** Words between the kind of transaction and the name. */
const STATUS =
  /^(?:auto-?deposit|dépôt automatique|depot automatique|received|reçu|recu|credit|deposit)(?![\p{L}])/iu;
const FROM = /^(?:from|de)(?![\p{L}'’])/iu;
const EDGES = /^[\s:/-]+|[\s:/-]+$/g;

/**
 * @param {{ description: string, detail: string, cents: number }} transaction
 * @returns {{ sender: string, message: string } | null} null when it isn't a transfer received;
 * an empty sender when the bank doesn't give the name
 */
export function senderOf({ description, detail, cents }) {
  if (cents <= 0) return null;
  const inDescription = KIND.exec(description);
  const found = inDescription ?? KIND.exec(detail);
  if (!found) return null;
  const text = inDescription ? description : detail;
  if (NOT_RECEIVED.test(description) || NOT_RECEIVED.test(text)) return null;
  const sender = cleanName(afterKind(text.slice(found.index + found[0].length)));
  if (!inDescription) return { sender, message: '' };
  // RBC writes the name in a second column; Desjardins writes the customer's message there.
  return sender === '' ? { sender: cleanName(detail), message: '' } : { sender, message: detail };
}

/** TD writes three letters or digits after stars where other banks write the name. */
const TD_CODE = /^\*+[a-z0-9]*(?![\p{L}\d])/iu;

/** Drops "- Autodeposit", "received", "from", TD's code. @param {string} text */
function afterKind(text) {
  let rest = text.replace(EDGES, '');
  while (STATUS.test(rest)) rest = rest.replace(STATUS, '').replace(EDGES, '');
  return rest.replace(FROM, '').replace(EDGES, '').replace(TD_CODE, '').replace(EDGES, '');
}

/**
 * Drops the reference codes some banks add before or after the name, such as "C1A2B3C4D5E6". The
 * number of a numbered company ("9123-4567 Québec inc.") stays.
 * @param {string} text
 */
function cleanName(text) {
  const words = text.replace(EDGES, '').split(/\s+/).filter(Boolean);
  const isCode = (/** @type {number} */ index) => {
    const word = words[index];
    if (!/^[a-z0-9]{8,}$/i.test(word) || (word.match(/\d/g) ?? []).length < 2) return false;
    return !(/^\d{8}$/.test(word) && /^qu[eé]bec/i.test(words[index + 1] ?? ''));
  };
  while (words.length > 0 && isCode(words.length - 1)) words.pop();
  while (words.length > 0 && isCode(0)) words.shift();
  return words.join(' ').replace(EDGES, '');
}
