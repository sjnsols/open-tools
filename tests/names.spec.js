// Comparing customer names the way they are written in Québec. Names are made up.
const { test, expect } = require('@playwright/test');

const names = () => import('../site/shared/names.js');

test('legal forms, accents, articles and punctuation do not change a name', async () => {
  const { nameKey } = await names();
  const same = [
    'Les Entreprises Démo Inc.',
    'ENTREPRISES DEMO INC',
    'Entreprises Démo ltée',
    'entreprises  démo, limitée',
  ];
  expect(new Set(same.map(nameKey)).size).toBe(1);
  expect(nameKey("L'Atelier Exemple enr.")).toBe('atelier exemple');
  expect(nameKey('9123-4567 Québec inc.')).toBe('91234567 quebec');
  expect(nameKey('Demo & Fils S.E.N.C.')).toBe(nameKey('Démo et fils senc'));
  expect(nameKey('St-Exemple Électrique')).toBe(nameKey('Saint Exemple Electrique'));
});

test('a name made only of words we usually drop keeps them', async () => {
  const { nameKey } = await names();
  expect(nameKey('Les Inc.')).toBe('les inc');
  expect(nameKey('---')).toBe('');
});

test('likeness: equal, reordered, cut short by the bank, initials, one typo', async () => {
  const { likeness } = await names();
  expect(likeness('Garage Exemple inc.', 'GARAGE EXEMPLE')).toBe(1);
  expect(likeness('Tremblay-Exemple, Marie', 'MARIE TREMBLAY EXEMPLE')).toBe(1);
  expect(likeness('Boulangerie Démonstration', 'BOULANGERIE DEM')).toBeGreaterThanOrEqual(0.8);
  expect(likeness('M Exemplaire', 'Marie Exemplaire')).toBeGreaterThanOrEqual(0.7);
  expect(likeness('Plomberie Exmple', 'Plomberie Exemple')).toBeGreaterThanOrEqual(0.8);
  expect(likeness('Garage Exemple', 'Garage Exemple Laval')).toBeGreaterThanOrEqual(0.7);
});

test('likeness: different customers stay apart', async () => {
  const { likeness } = await names();
  expect(likeness('Garage Exemple', 'Garage Modèle')).toBeLessThan(0.6);
  expect(likeness('Construction Démo', 'Construction Essai')).toBeLessThan(0.6);
  expect(likeness('9123-4567 Québec inc.', '9123-4568 Québec inc.')).toBeLessThan(0.6);
  expect(likeness('Marie Exemple', 'Paul Exemple')).toBeLessThan(0.6);
  expect(likeness('', 'Demo')).toBe(0);
  expect(likeness('Québec', '9123-4567 Québec inc.')).toBeLessThan(0.6);
});
