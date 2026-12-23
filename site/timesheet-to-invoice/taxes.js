// Sales taxes on an invoice. Whole numbers only: cents and thousandths of a percent, so no fraction
// of a cent is ever lost to decimals.

/**
 * @typedef {'QC' | 'ON' | 'NS' | 'NB' | 'NL' | 'PE' | 'AB' | 'none'} Region `AB` stands for every place with GST alone
 * @typedef {{ name: readonly [en: string, fr: string], code: string, rate: number }} Rate thousandths of a percent
 * @typedef {{ name: readonly [en: string, fr: string], cents: number }} Tax
 */

/** @param {number} percent @returns {Rate[]} */
const hst = (percent) => [
  { name: [`HST (${percent}%)`, `TVH (${percent} %)`], code: 'HST', rate: percent * 1000 },
];
/** @type {Rate} */
const GST = { name: ['GST (5%)', 'TPS (5 %)'], code: 'GST', rate: 5000 };

/** Rates in force since April 1, 2025 (Canada Revenue Agency, Revenu Québec). @type {Record<Region, Rate[]>} */
export const RATES = {
  QC: [GST, { name: ['QST (9.975%)', 'TVQ (9,975 %)'], code: 'QST', rate: 9975 }],
  ON: hst(13),
  NS: hst(14),
  NB: hst(15),
  NL: hst(15),
  PE: hst(15),
  AB: [GST],
  none: [],
};

/** The tax codes of QuickBooks Online in Canada, from its help page. @type {Record<Region, string>} */
export const QUICKBOOKS_CODES = {
  QC: 'GST/QST QC',
  ON: 'HST ON',
  NS: 'HST NS',
  NB: 'HST NB',
  NL: 'HST NL',
  PE: 'HST PE',
  AB: 'GST',
  none: 'Exempt',
};

/**
 * Each tax on the price before tax, worked out on the whole invoice, half a cent rounding up. That is
 * Revenu Québec's rule; QST isn't charged on GST.
 * @param {number} cents
 * @param {Region} region
 * @returns {Tax[]}
 */
export const taxesOn = (cents, region) =>
  RATES[region].map(({ name, rate }) => ({ name, cents: Math.floor((cents * rate + 50_000) / 100_000) }));
