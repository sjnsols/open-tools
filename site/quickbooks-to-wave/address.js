// Taking apart the addresses and phones QuickBooks puts in one cell.
import { plain } from '../shared/text.js';

/**
 * @typedef {{ line1: string, line2: string, city: string, province: string, postal: string, country: string, sure: boolean }} Address
 * `sure` is false when the text couldn't be taken apart; what is left of it is then kept whole in the two lines.
 * @typedef {{ phone: string, mobile: string, fax: string }} Phones
 */

/** Codes and French names, to the English names Wave writes in its own files. */
const PROVINCES = new Map(
  Object.entries({
    ab: 'Alberta',
    bc: 'British Columbia',
    'colombie-britannique': 'British Columbia',
    mb: 'Manitoba',
    nb: 'New Brunswick',
    'nouveau-brunswick': 'New Brunswick',
    nl: 'Newfoundland and Labrador',
    'terre-neuve-et-labrador': 'Newfoundland and Labrador',
    ns: 'Nova Scotia',
    'nouvelle-ecosse': 'Nova Scotia',
    nt: 'Northwest Territories',
    'territoires du nord-ouest': 'Northwest Territories',
    nu: 'Nunavut',
    on: 'Ontario',
    pe: 'Prince Edward Island',
    'ile-du-prince-edouard': 'Prince Edward Island',
    qc: 'Quebec',
    pq: 'Quebec',
    sk: 'Saskatchewan',
    yt: 'Yukon',
  }),
);
for (const name of [...PROVINCES.values()]) PROVINCES.set(plain(name), name);

const STATE_NAMES =
  'al Alabama|ak Alaska|az Arizona|ar Arkansas|ca California|co Colorado|ct Connecticut|de Delaware|dc District of Columbia|fl Florida|ga Georgia|hi Hawaii|id Idaho|il Illinois|in Indiana|ia Iowa|ks Kansas|ky Kentucky|la Louisiana|me Maine|md Maryland|ma Massachusetts|mi Michigan|mn Minnesota|ms Mississippi|mo Missouri|mt Montana|ne Nebraska|nv Nevada|nh New Hampshire|nj New Jersey|nm New Mexico|ny New York|nc North Carolina|nd North Dakota|oh Ohio|ok Oklahoma|or Oregon|pa Pennsylvania|ri Rhode Island|sc South Carolina|sd South Dakota|tn Tennessee|tx Texas|ut Utah|vt Vermont|va Virginia|wa Washington|wv West Virginia|wi Wisconsin|wy Wyoming';
const STATES = new Map(
  STATE_NAMES.split('|').flatMap((entry) => {
    const name = entry.slice(3);
    return /** @type {[string, string][]} */ ([
      [entry.slice(0, 2), name],
      [plain(name), name],
    ]);
  }),
);

const CANADA = /^(canada|ca|can)$/;
const UNITED_STATES = /^(united states( of america)?|usa?|u\.s\.a?\.?|etats-unis)$/;
/** The country at the end of a shared line. Codes such as "CA" are left out: it is also California. */
const COUNTRY_ENDING = /[\s,]+(canada|united states( of america)?|usa|u\.s\.a\.|états-unis)$/i;
const CANADIAN_POSTAL = /\b([a-z]\d[a-z])[ -]?(\d[a-z]\d)$/i;
const AMERICAN_ZIP = /\b(\d{5}(?:-\d{4})?)$/;

/** @param {string} text @returns {Address} */
export function readAddress(text) {
  const lines = text
    .normalize('NFC')
    .split(/[\r\n]+/)
    .map((line) => line.replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, ''))
    .filter(Boolean);
  if (lines.length === 0) return emptyAddress(true);

  const last = lines[lines.length - 1];
  const ending = COUNTRY_ENDING.exec(last);
  const lastName = plain(ending ? ending[1] : last);
  let country = CANADA.test(lastName) ? 'Canada' : UNITED_STATES.test(lastName) ? 'United States' : '';
  const kept = country ? lines.slice(0, -1) : lines;
  if (ending) kept.push(last.slice(0, ending.index));
  const place = readPlace(kept[kept.length - 1] ?? '', country);
  if (!place) return { ...emptyAddress(false), line1: lines[0], line2: lines.slice(1).join(', ') };
  country = place.country;

  // On one line, the street and the city are only separated by a comma.
  const before = kept.slice(0, -1);
  const cut = before.length === 0 ? place.city.lastIndexOf(',') : -1;
  if (cut > -1) {
    before.push(place.city.slice(0, cut).trim());
    place.city = place.city.slice(cut + 1).trim();
  }
  if (/\d/.test(place.city)) {
    // "1 rue des Pins Laval" or "bureau 300 Montréal": nothing says where the city starts, so it isn't guessed.
    before.push(place.city);
    place.city = '';
  }
  return {
    line1: before[0] ?? '',
    line2: before.slice(1).join(', '),
    city: place.city,
    province: place.province,
    postal: place.postal,
    country,
    sure: place.city !== '',
  };
}

/**
 * "Laval (Québec) H7X 1A1" or "Springfield, IL 62701".
 * @param {string} line
 * @param {string} country
 */
function readPlace(line, country) {
  let rest = line;
  let postal = '';
  const canadian = CANADIAN_POSTAL.exec(rest);
  const american = canadian ? null : AMERICAN_ZIP.exec(rest);
  if (canadian) postal = `${canadian[1]} ${canadian[2]}`.toUpperCase();
  if (american) postal = american[1];
  rest = rest.slice(0, rest.length - (canadian ?? american ?? [''])[0].length).replace(/[\s,]+$/, '');

  // The province is the last word, or the last few ("British Columbia"), with or without brackets.
  const words = rest
    .replace(/[()]/g, ' ')
    .split(/[\s,]+/)
    .filter(Boolean);
  for (let count = Math.min(4, words.length); count > 0; count -= 1) {
    const name = plain(words.slice(-count).join(' '));
    const province = american || country === 'United States' ? undefined : PROVINCES.get(name);
    const state = canadian || country === 'Canada' ? undefined : STATES.get(name);
    if (!province && !(state && (american || country))) continue;
    const city = rest
      .replace(/[()]/g, ' ')
      .replace(new RegExp(`(?:[\\s,]+\\S+){${count}}\\s*$`), '')
      .replace(/[\s,]+$/, '')
      .replace(/\s+/g, ' ');
    return {
      city: count === words.length ? '' : city,
      province: province ?? state ?? '',
      postal,
      country: province ? 'Canada' : 'United States',
    };
  }
  return null;
}

/** Address parts that already have a column each. @param {{ street: string, street2: string, city: string, province: string, postal: string, country: string }} parts @returns {Address} */
export function joinAddress({ street, street2, city, province, postal, country }) {
  const [line1 = '', ...more] = street.split(/[\r\n]+/).map((line) => line.trim());
  const name = plain(province);
  const inCanada = CANADA.test(plain(country)) || (country === '' && PROVINCES.has(name));
  const inStates = UNITED_STATES.test(plain(country));
  const code = CANADIAN_POSTAL.exec(postal);
  return {
    line1,
    line2: [...more, street2].filter(Boolean).join(', '),
    city,
    province: (inCanada && PROVINCES.get(name)) || (inStates && STATES.get(name)) || province,
    postal: code ? `${code[1]} ${code[2]}`.toUpperCase() : postal,
    country: inCanada ? 'Canada' : inStates ? 'United States' : country,
    sure: true,
  };
}

/** @param {boolean} sure @returns {Address} */
const emptyAddress = (sure) => ({
  line1: '',
  line2: '',
  city: '',
  province: '',
  postal: '',
  country: '',
  sure,
});

const PHONE_LABEL =
  /\b(phone|telephone|tel|main|work|mobile|cell(?:ulaire|ular)?|cel|fax|telecopieur|other|autre)\.?\s*:/g;

/** @param {string} text @returns {Phones} */
export function readPhones(text) {
  /** @type {Phones} */
  const phones = { phone: '', mobile: '', fax: '' };
  // Same length as the text, so a label found here is at the same place there.
  const search = text.toLowerCase().replaceAll('é', 'e');
  const labels = [...search.matchAll(PHONE_LABEL)];
  if (labels.length === 0) return { ...phones, phone: text.trim() };
  labels.forEach((label, index) => {
    const from = (label.index ?? 0) + label[0].length;
    const value = text.slice(from, labels[index + 1]?.index).replace(/^[\s,;]+|[\s,;]+$/g, '');
    const kind = /^(mobile|cel)/.test(label[1])
      ? 'mobile'
      : /^(fax|telecop)/.test(label[1])
        ? 'fax'
        : 'phone';
    phones[kind] ||= value;
  });
  return phones;
}
