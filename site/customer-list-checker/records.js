// Reading a customer list from any app: names, emails, phones and addresses, each in one plain form
// so two lists can be compared.
import { findColumns } from '../shared/columns.js';
import { plain } from '../shared/text.js';

/**
 * @typedef {{
 *   name: string, otherNames: string[], emails: string[], phones: string[], postal: string, address: string,
 * }} CustomerRecord
 * `otherNames` holds the contact person of a company. `phones` are 10 digits and `postal` has no space.
 */

/** Rows looked at to find the column names, below the titles of a report. */
const TOP_ROWS = 15;

const NAMES = {
  firstName: [/^(first ?name|prenom|contact first name)$/],
  lastName: [/^(last ?name|nom de famille|contact last name|surname)$/],
  company: [
    /^(company|company name|business name|entreprise|nom de l'entreprise|compagnie|organisation|organization)$/,
  ],
  fullName: [/^(full name|nom complet|contact|contact name|primary contact|personne ressource)$/],
  name: [
    /^(customer|client|customer name|client name|customer full name|nom du client|display name|nom d'affichage|account name)$/,
    /^(name|nom)$/,
  ],
  email: [/^(e-?mails?|courriels?|primary email|main email|adresse (e-?mail|courriel)|email address)/],
  mobile: [/^(mobile|cell)/],
  phone: [/^(phone|telephone|tel|main phone|primary phone|numeros? de telephone|home|work|business phone)/],
  postal: [/(postal|zip)/],
  city: [/^(billing |service )?(city|ville)/],
  street: [/^(billing |service |property )?(address|street|adresse|rue)/],
};

const PHONE = /(?:\+?1[-. ]?)?\(?(\d{3})\)?[-. ]?(\d{3})[-. ]?(\d{4})(?!\d)/g;
const CANADIAN_POSTAL = /\b([a-z]\d[a-z])[ -]?(\d[a-z]\d)\b/i;
const AMERICAN_ZIP = /\b(\d{5})(?:-\d{4})?\s*$/;
/** The date QuickBooks writes under its reports. */
const FOOTER = /\bGMT\b|\b(accrual|cash) basis\b/i;

/**
 * @param {string[][]} records raw rows, blank lines already dropped
 * @returns {{ records: CustomerRecord[], withoutName: number }}
 */
export function readRecords(records) {
  if (records.length === 0) throw new Error('empty');
  const at = records.slice(0, TOP_ROWS).findIndex((row) => {
    const found = findColumns(row, NAMES);
    return found.name > -1 || found.company > -1 || (found.firstName > -1 && found.lastName > -1);
  });
  if (at === -1) throw new Error('no-names');
  const columns = findColumns(records[at], NAMES);
  /** @type {CustomerRecord[]} */
  const list = [];
  let withoutName = 0;
  for (const row of records.slice(at + 1)) {
    if (row.some((value) => FOOTER.test(value))) continue;
    const record = readRecord((kind) => (columns[kind] > -1 ? (row[columns[kind]] ?? '').trim() : ''));
    if (/^(grand )?total$/i.test(record.name)) continue;
    if (record.name === '') withoutName += 1;
    else list.push(record);
  }
  if (list.length === 0) throw new Error('empty');
  return { records: list, withoutName };
}

/** @param {(kind: keyof typeof NAMES) => string} cell @returns {CustomerRecord} */
function readRecord(cell) {
  const person = [cell('firstName'), cell('lastName')].filter(Boolean).join(' ') || cell('fullName');
  const names = [cell('name'), cell('company'), person].filter(Boolean);
  const [name = ''] = names;
  const street = cell('street');
  const canadian = CANADIAN_POSTAL.exec(cell('postal')) ?? CANADIAN_POSTAL.exec(street);
  const american = canadian ? null : (AMERICAN_ZIP.exec(cell('postal')) ?? AMERICAN_ZIP.exec(street));
  return {
    name,
    otherNames: [...new Set(names.slice(1))].filter((other) => plain(other) !== plain(name)),
    emails: [
      ...new Set(
        cell('email')
          .toLowerCase()
          .match(/[^\s,;<>]+@[^\s,;<>]+/g) ?? [],
      ),
    ],
    phones: [
      ...new Set(
        [...`${cell('phone')} ${cell('mobile')}`.matchAll(PHONE)].map((found) => found.slice(1).join('')),
      ),
    ],
    postal: canadian ? `${canadian[1]}${canadian[2]}`.toUpperCase() : (american?.[1] ?? ''),
    address: [street.replace(canadian?.[0] ?? american?.[0] ?? '\n', '\n'), cell('city')]
      .join('\n')
      .split(/\s*[\r\n]+\s*/)
      .filter(Boolean)
      .join(', '),
  };
}
