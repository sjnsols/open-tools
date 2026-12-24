// The customer list of QuickBooks Online, turned into the columns of Wave's own customer file.
import { plain } from '../shared/text.js';
import { joinAddress, readAddress, readPhones } from './address.js';
import { cellOf, readReport } from './report.js';

/**
 * @typedef {{
 *   name: string, email: string, otherEmails: string[], firstName: string, lastName: string,
 *   phones: import('./address.js').Phones, website: string, currency: string,
 *   address: import('./address.js').Address, source: string[],
 * }} Customer
 * `source` holds the cells of QuickBooks the contact, phone and address came from.
 * @typedef {{ customers: Customer[], duplicates: string[], shipping: string[], noAddress: boolean }} CustomerList
 * `duplicates` are names seen twice, kept once. `shipping` are customers with another shipping address,
 * which Wave's import doesn't take. `noAddress` is true when the file has no address column.
 */

/** The columns Wave asks for on its import page (read December 24, 2026): all of them, in this spelling. */
export const WAVE_CUSTOMER_COLUMNS = [
  'Company Name',
  'First Name',
  'Last Name',
  'Email',
  'Phone',
  'Address 1',
  'Address 2',
  'City',
  'Postal Code',
  'Country',
  'Currency',
];
/** Wave asks for the code of the country. @type {Record<string, string>} */
const COUNTRY_CODES = { Canada: 'CA', 'United States': 'US' };

const NAMES = {
  firstName: [/^(first name|prenom)$/],
  lastName: [/^(last name|nom de famille)$/],
  fullName: [/^(full name|nom complet)$/],
  name: [
    /^(customer|client|customer full name|customer name|nom du client|display name|nom d'affichage)$/,
    /^(name|nom)$/,
  ],
  company: [/^(company|company name|entreprise|nom de l'entreprise|compagnie)$/],
  shipping: [
    /^(ship(ping)? address|adresse (de livraison|d'expedition))$/,
    /^(ship(ping|-to)?|livraison)( street)?$/,
  ],
  street2: [/^(address line 2|street 2|adresse 2)$/],
  // The whole address in one cell. QuickBooks can add a column for each part beside it.
  address: [/^(bill(ing)? address|adresse de facturation)$/],
  street: [/^(bill(ing)? )?(street|address line 1|address|adresse|rue)\b/],
  city: [/^(bill(ing)? )?(city|ville)/],
  province: [/^(bill(ing)? )?(province|state|etat)/],
  postal: [/^(bill(ing)? )?(zip|postal code|code postal)/],
  country: [/^(bill(ing)? )?(country|pays)/],
  email: [/^(e-?mail|courriel|adresse (e-?mail|courriel))/],
  mobile: [/^(mobile|cell)/],
  fax: [/^(fax|telecopieur)/],
  phone: [/^(phone|telephone|numeros? de telephone|work phone)/],
  website: [/^(website|site web)/],
  currency: [/^(currency|devise)$/],
};

/** @param {string[][]} records @returns {CustomerList} */
export function readCustomers(records) {
  const report = readReport(
    records,
    NAMES,
    (found) =>
      found.name > -1 &&
      [found.email, found.phone, found.address, found.street, found.company].some((index) => index > -1),
  );
  if (!report) throw new Error('no-customers');
  const { address, street, city } = report.columns;
  /** @type {CustomerList} */
  const list = {
    customers: [],
    duplicates: [],
    shipping: [],
    noAddress: [address, street, city].every((index) => index === -1),
  };
  const seen = new Set();
  for (const row of report.rows) {
    const cell = (/** @type {keyof typeof NAMES} */ kind) => cellOf(row, report.columns[kind]);
    const name = cell('name') || cell('company');
    if (name === '' || /^total$/i.test(name)) continue;
    if (seen.has(plain(name))) {
      list.duplicates.push(name);
      continue;
    }
    seen.add(plain(name));
    const customer = readCustomer(name, cell);
    list.customers.push(customer);
    const shipping = cell('shipping');
    const billing = cell('address') || cell('street');
    if (shipping !== '' && plain(shipping) !== plain(billing)) list.shipping.push(name);
  }
  if (list.customers.length === 0) throw new Error('empty');
  return list;
}

/** @param {string} name @param {(kind: keyof typeof NAMES) => string} cell @returns {Customer} */
function readCustomer(name, cell) {
  const [email = '', ...otherEmails] = cell('email')
    .split(/[,;\s]+/)
    .filter((text) => text.includes('@'));
  const phones = readPhones(cell('phone'));
  const [firstName, lastName] = readPerson(cell('firstName'), cell('lastName'), cell('fullName'), name);
  const whole = cell('address') || cell('street');
  const hasParts = cell('city') !== '' || cell('province') !== '' || cell('postal') !== '';
  return {
    name,
    email,
    otherEmails,
    firstName,
    lastName,
    phones: { phone: phones.phone, mobile: cell('mobile') || phones.mobile, fax: cell('fax') || phones.fax },
    source: [cell('fullName'), cell('phone'), whole].filter(Boolean),
    website: cell('website'),
    currency: cell('currency'),
    address: hasParts
      ? joinAddress({
          street: cell('street') || whole,
          street2: cell('street2'),
          city: cell('city'),
          province: cell('province'),
          postal: cell('postal'),
          country: cell('country'),
        })
      : readAddress(whole),
  };
}

/**
 * The contact's first and last name. A full name that only repeats the customer's isn't split: it can
 * be a company.
 * @param {string} first
 * @param {string} last
 * @param {string} full
 * @param {string} customer
 */
function readPerson(first, last, full, customer) {
  if (first !== '' || last !== '') return [first, last];
  if (full === '' || plain(full) === plain(customer)) return ['', ''];
  const words = full.replace(/^(mr|mrs|ms|dr|dre|m|mme|mlle|me)\.?\s+/i, '').split(/\s+/);
  return [words[0], words.slice(1).join(' ')];
}

/** @param {Customer[]} customers @returns {string[][]} rows in the order of WAVE_CUSTOMER_COLUMNS */
export function toWaveCustomers(customers) {
  return customers.map(({ name, email, firstName, lastName, currency, phones, address }) => [
    name,
    firstName,
    lastName,
    email,
    // Without a first "+", which toCsv would put behind an apostrophe.
    (phones.phone || phones.mobile).replace(/^\+/, ''),
    address.line1,
    address.line2,
    address.city,
    address.postal,
    COUNTRY_CODES[address.country] ?? address.country,
    currency,
  ]);
}

/** Whether Wave's file, which takes one phone, leaves something out. @param {Customer} customer */
export const hasMoreContacts = ({ phones, website }) =>
  phones.fax !== '' || website !== '' || (phones.phone !== '' && phones.mobile !== '');
