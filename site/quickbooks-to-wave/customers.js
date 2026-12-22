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
 * @typedef {{ customers: Customer[], duplicates: string[], shipping: string[] }} CustomerList
 * `duplicates` are names seen twice, kept once. `shipping` are customers with another shipping address,
 * which Wave's import doesn't take.
 */

/** The columns of the customers.csv file Wave exports, in its order. */
export const WAVE_CUSTOMER_COLUMNS = [
  'customer_name',
  'email',
  'contact_first_name',
  'contact_last_name',
  'customer_currency',
  'account_number',
  'phone',
  'fax',
  'mobile',
  'toll_free',
  'website',
  'country',
  'province/state',
  'address_line_1',
  'address_line_2',
  'city',
  'postal_code/zip_code',
  'shipping_address',
  'ship-to_contact',
  'ship-to_country',
  'ship-to_province/state',
  'ship-to_address_line_1',
  'ship-to_address_line_2',
  'ship-to_city',
  'ship-to_postal_code/zip_code',
  'ship-to_phone',
  'delivery_instructions',
];

const NAMES = {
  firstName: [/^(first name|prenom)$/],
  lastName: [/^(last name|nom de famille)$/],
  fullName: [/^(full name|nom complet)$/],
  name: [
    /^(customer|client|customer full name|customer name|nom du client|display name|nom d'affichage)$/,
    /^(name|nom)$/,
  ],
  company: [/^(company|company name|entreprise|nom de l'entreprise|compagnie)$/],
  shipping: [/^(shipping address|adresse (de livraison|d'expedition))$/, /^(shipping|ship-to|livraison)/],
  street2: [/^(address line 2|street 2|adresse 2)$/],
  street: [
    /^(billing address|adresse de facturation)$/,
    /^(billing )?(street|address line 1|address|adresse|rue)\b/,
  ],
  city: [/^(billing )?(city|ville)/],
  province: [/^(billing )?(province|state|etat)/],
  postal: [/^(billing )?(zip|postal code|code postal)/],
  country: [/^(billing )?(country|pays)/],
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
      found.name > -1 && [found.email, found.phone, found.street, found.company].some((index) => index > -1),
  );
  if (!report) throw new Error('no-customers');
  /** @type {CustomerList} */
  const list = { customers: [], duplicates: [], shipping: [] };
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
    if (shipping !== '' && plain(shipping) !== plain(cell('street'))) list.shipping.push(name);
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
  const hasParts = cell('city') !== '' || cell('province') !== '' || cell('postal') !== '';
  return {
    name,
    email,
    otherEmails,
    firstName,
    lastName,
    phones: { phone: phones.phone, mobile: cell('mobile') || phones.mobile, fax: cell('fax') || phones.fax },
    source: [cell('fullName'), cell('phone'), cell('street')].filter(Boolean),
    website: cell('website'),
    currency: cell('currency'),
    address: hasParts
      ? joinAddress({
          street: cell('street'),
          street2: cell('street2'),
          city: cell('city'),
          province: cell('province'),
          postal: cell('postal'),
          country: cell('country'),
        })
      : readAddress(cell('street')),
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
  return customers.map(({ name, email, firstName, lastName, currency, phones, website, address }) => {
    /** @type {Record<string, string>} */
    const cells = {
      customer_name: name,
      email,
      contact_first_name: firstName,
      contact_last_name: lastName,
      customer_currency: currency,
      ...phones,
      website,
      country: address.country,
      'province/state': address.province,
      address_line_1: address.line1,
      address_line_2: address.line2,
      city: address.city,
      'postal_code/zip_code': address.postal,
      shipping_address: 'False',
    };
    return WAVE_CUSTOMER_COLUMNS.map((column) => cells[column] ?? '');
  });
}
