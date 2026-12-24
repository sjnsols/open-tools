// The products and services of QuickBooks Online.
import { parseCents } from '../revenue-leak-finder/matching.js';
import { plain } from '../shared/text.js';
import { cellOf, readReport } from './report.js';

/**
 * @typedef {{ name: string, description: string, price: string, account: string, sku: string }} Product
 * `price` is written "1150.00", or empty when there is none.
 */

const NAMES = {
  name: [
    /^(product\/service( full)? name|nom (complet )?du produit( ou |\/)(du )?service|product\/service|produit\/service)$/,
    /^(item name|product name|nom du produit)$/,
    /^(name|nom)$/,
  ],
  type: [/^(type|item type|type d'article)$/],
  description: [/^(sales description|description (des|de) ventes?)$/, /^description/],
  // Not "Sales price includes tax", which holds a yes or a no.
  price: [/^(sales price|prix de vente)(?!.*\btax)/, /^(price|rate|prix|taux)(?!.*\btax)/],
  account: [/^(income account|compte de (revenus?|produits?))/],
  sku: [/^(sku|ugs)$/],
};

/**
 * @param {string[][]} records
 * @returns {{ products: Product[], categories: number, noPrice: boolean }} `noPrice`: the file has no such column
 */
export function readProducts(records) {
  const report = readReport(
    records,
    NAMES,
    (found) => found.name > -1 && (found.price > -1 || found.account > -1),
  );
  if (!report) throw new Error('no-products');
  /** @type {Product[]} */
  const products = [];
  let categories = 0;
  for (const row of report.rows) {
    const cell = (/** @type {keyof typeof NAMES} */ kind) => cellOf(row, report.columns[kind]);
    if (cell('name') === '') continue;
    if (/^(category|categorie)$/.test(plain(cell('type')))) {
      categories += 1;
      continue;
    }
    const cents = parseCents(cell('price'));
    products.push({
      // "Category:Product": Wave has no categories.
      name: cell('name').split(':').pop()?.trim() ?? '',
      description: cell('description'),
      price: cents === null ? '' : (cents / 100).toFixed(2),
      account: cell('account'),
      sku: cell('sku'),
    });
  }
  if (products.length === 0) throw new Error('empty');
  return { products, categories, noPrice: report.columns.price === -1 };
}
