// Small text helpers shared by the tools.

/** Lower case, without accents, single spaces: "Débit " → "debit". @param {string} value */
export const plain = (value) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s\u00a0\u202f]+/g, ' ')
    .trim();
