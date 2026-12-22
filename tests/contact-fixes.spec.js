const { test, expect } = require('@playwright/test');

const load = (/** @type {string} */ name) => import(`../site/contact-list-fixer/${name}.js`);

/** Runs one fixer on each value: { input: [value, problem] }. */
async function fixes(kind, inputs, options = {}) {
  const { fixCell } = await load('fixes');
  return Object.fromEntries(
    inputs.map((value) => {
      const { value: after, problem } = fixCell(kind, value, options);
      return [value, problem ? [after, problem] : [after]];
    }),
  );
}

test('postal codes get their space and capitals, and O or I typed for a digit', async () => {
  const result = await fixes('postal', [
    'h2x1y4',
    'H2X-1Y4',
    ' g1r  4p5 ',
    'J7HIR2',
    'KlA OB1',
    'H2X 1Y4',
    '',
    'H2X 1Y',
    'D2X 1Y4',
    'H2D 1Y4',
    '90210',
  ]);
  expect(result).toEqual({
    h2x1y4: ['H2X 1Y4'],
    'H2X-1Y4': ['H2X 1Y4'],
    ' g1r  4p5 ': ['G1R 4P5'],
    J7HIR2: ['J7H 1R2'],
    'KlA OB1': ['K1A 0B1'],
    'H2X 1Y4': ['H2X 1Y4'],
    '': [''],
    'H2X 1Y': ['H2X 1Y', 'postal'],
    'D2X 1Y4': ['D2X 1Y4', 'postal'],
    'H2D 1Y4': ['H2D 1Y4', 'postal'],
    90210: ['90210', 'postal'],
  });
});

test('phones take one format and keep their extension', async () => {
  const result = await fixes('phone', [
    '(514)5550123',
    '+1 514.555.0123',
    '1-514-555-0123 poste 22',
    '514 555 0123 x204',
    '514-555-0123, ext 9',
    '+33 1 23 45 67 89',
    '555-0123',
    '114-555-0123',
    '514-555-0123 / 450-555-0199',
    '1-800-DEMO-NOW',
    '5.14555E+09',
  ]);
  expect(result).toEqual({
    '(514)5550123': ['514-555-0123'],
    '+1 514.555.0123': ['514-555-0123'],
    '1-514-555-0123 poste 22': ['514-555-0123 poste 22'],
    '514 555 0123 x204': ['514-555-0123 ext. 204'],
    '514-555-0123, ext 9': ['514-555-0123 ext. 9'],
    '+33 1 23 45 67 89': ['+33 1 23 45 67 89'],
    '555-0123': ['555-0123', 'phone-area'],
    '114-555-0123': ['114-555-0123', 'phone'],
    '514-555-0123 / 450-555-0199': ['514-555-0123 / 450-555-0199', 'phone-two'],
    '1-800-DEMO-NOW': ['1-800-DEMO-NOW', 'phone'],
    '5.14555E+09': ['5.14555E+09', 'shortened'],
  });
  expect(await fixes('phone', ['5145550123'], { phone: '(514) 555-0123' })).toEqual({
    5145550123: ['(514) 555-0123'],
  });
  expect(await fixes('phone', ['514-555-0123'], { phone: '514 555-0123' })).toEqual({
    '514-555-0123': ['514 555-0123'],
  });
});

test('provinces in English, French and old short forms become one spelling', async () => {
  const names = {
    Quebec: 'QC',
    québec: 'QC',
    'P.Q.': 'QC',
    'Qué.': 'QC',
    'Ont.': 'ON',
    'Colombie-Britannique': 'BC',
    'C.-B.': 'BC',
    'Î.-P.-É.': 'PE',
    'Prince Edward Island': 'PE',
    'Nouvelle-Écosse': 'NS',
    'N.-É.': 'NS',
    'Terre-Neuve-et-Labrador': 'NL',
    'Newfoundland & Labrador': 'NL',
    'T.N.-O.': 'NT',
    'Alta.': 'AB',
    qc: 'QC',
  };
  expect(await fixes('province', Object.keys(names))).toEqual(
    Object.fromEntries(Object.entries(names).map(([key, code]) => [key, [code]])),
  );
  // Nebraska or Nova Scotia, Tennessee or Terre-Neuve: never guessed.
  expect(await fixes('province', ['NE', 'TN', 'Montérégie'])).toEqual({
    NE: ['NE', 'province'],
    TN: ['TN', 'province'],
    Montérégie: ['Montérégie', 'province'],
  });
  expect(await fixes('province', ['qc', 'PEI'], { province: 'fr' })).toEqual({
    qc: ['Québec'],
    PEI: ['Île-du-Prince-Édouard'],
  });
  expect(await fixes('province', ['qc'], { province: 'en' })).toEqual({ qc: ['Quebec'] });
});

test('emails are cleaned, and impossible ones are pointed out', async () => {
  expect(
    await fixes('email', [
      ' Info@Exemple.CA ',
      'mailto:a@exemple.ca',
      '<a@exemple.ca>;',
      'a@exemple',
      'a.exemple.ca',
      'a@b..ca',
      'a@exemple.ca; b@exemple.ca',
    ]),
  ).toEqual({
    ' Info@Exemple.CA ': ['info@exemple.ca'],
    'mailto:a@exemple.ca': ['a@exemple.ca'],
    '<a@exemple.ca>;': ['a@exemple.ca'],
    'a@exemple': ['a@exemple', 'email'],
    'a.exemple.ca': ['a.exemple.ca', 'email'],
    'a@b..ca': ['a@b..ca', 'email'],
    'a@exemple.ca; b@exemple.ca': ['a@exemple.ca; b@exemple.ca', 'email-two'],
  });
});

test('accents broken by a bad import come back, real ones stay', async () => {
  expect(
    await fixes('other', [
      'MontrÃ©al',
      'Câ€™est lâ€™Ã‰picerie',
      'PÂTÉ Ã la carte',
      'Çédille Ünïcode',
      'Montr\ufffdal',
      '  deux\u00a0\u00a0espaces ',
      'Cafe\u0301',
    ]),
  ).toEqual({
    'MontrÃ©al': ['Montréal'],
    'Câ€™est lâ€™Ã‰picerie': ['C’est l’Épicerie'],
    'PÂTÉ Ã la carte': ['PÂTÉ Ã la carte'],
    'Çédille Ünïcode': ['Çédille Ünïcode'],
    'Montr\ufffdal': ['Montr\ufffdal', 'accent'],
    '  deux\u00a0\u00a0espaces ': ['deux espaces'],
    'Cafe\u0301': ['Café'],
  });
});

test('NEQ, GST and QST numbers are checked against their official form', async () => {
  expect(await fixes('neq', ['1100000009', '11 0000 0009', '9900000009', '110000000'])).toEqual({
    1100000009: ['1100000009'],
    '11 0000 0009': ['1100000009'],
    9900000009: ['9900000009', 'neq'],
    110000000: ['110000000', 'neq'],
  });
  expect(
    await fixes('gst', [
      '123456782rt0001',
      '12345 6782 RT 0001',
      '123456782',
      '123456789 RT0001',
      '123456782 RP0001',
      '12345678',
    ]),
  ).toEqual({
    '123456782rt0001': ['123456782 RT0001'],
    '12345 6782 RT 0001': ['123456782 RT0001'],
    123456782: ['123456782'],
    '123456789 RT0001': ['123456789 RT0001', 'gst-digit'],
    '123456782 RP0001': ['123456782 RP0001', 'gst-program'],
    12345678: ['12345678', 'gst'],
  });
  expect(await fixes('qst', ['1234567890tq0001', '1234567890', '123456789 TQ0001'])).toEqual({
    '1234567890tq0001': ['1234567890 TQ0001'],
    1234567890: ['1234567890'],
    '123456789 TQ0001': ['123456789 TQ0001', 'qst'],
  });
});

/** Fixes a whole small list. */
async function fixList(kinds, rows, options = {}) {
  const { fixList: run } = await load('list');
  return run(rows, kinds, { phone: '514-555-0123', province: 'code', dropCopies: true, ...options });
}

test('city names get their official spelling, only when the row is in Québec', async () => {
  const { rows } = await fixList(
    ['city', 'province', 'postal'],
    [
      ['Montreal', 'QC', ''],
      ['st-jerome', '', 'J7Z 1A1'],
      ['LEVIS', 'Québec', ''],
      ['Montreal', '', ''],
      ['Montreal', 'WI', '54550'],
      ['Trois Rivieres', 'QC', ''],
      ['Chicoutimi', 'QC', ''],
    ],
  );
  expect(rows.map((row) => row[0])).toEqual([
    'Montréal',
    'Saint-Jérôme',
    'Lévis',
    'Montreal',
    'Montreal',
    'Trois-Rivières',
    'Chicoutimi',
  ]);
});

test('a postal code from another province is pointed out, and foreign rows are left alone', async () => {
  const { checks, rows } = await fixList(
    ['province', 'postal', 'country'],
    [
      ['ON', 'H2X 1Y4', ''],
      ['QC', 'K1A 0B1', ''],
      ['QC', 'K2P 1L4', ''],
      ['NU', 'X0A 0H0', ''],
      ['CA', '90210', ''],
      ['Bavaria', '80331', 'Germany'],
      ['Que', 'H2X1Y4', 'Canada'],
    ],
  );
  expect(checks.map(({ row, column, problem }) => [row, column, problem])).toEqual([
    [0, 1, 'postal-province'],
    [2, 1, 'postal-province'],
  ]);
  expect(rows[4]).toEqual(['CA', '90210', '']);
  expect(rows[6]).toEqual(['QC', 'H2X 1Y4', 'Canada']);
});

test('possible duplicates are grouped with the reason, and exact copies dropped', async () => {
  const kinds = ['company', 'person', 'email', 'phone', 'postal'];
  const rows = [
    ['Les Entreprises Démo inc.', 'Ana Roy', 'ana@exemple.ca', '514-555-0123', 'H2X 1Y4'],
    ['Entreprises Demo', '', '', '(514) 555-0123', ''],
    ['Garage Exemple', 'Luc Roy', 'luc@exemple.ca', '', 'G1R 4P5'],
    ['Garage Exemple', 'Eve Roy', 'eve@exemple.ca', '', 'G1R 4P5'],
    ['Boulangerie Test', '', 'LUC@exemple.ca', '', ''],
    ['Garage Exemple', 'Luc Roy', 'Luc@exemple.ca ', '', 'g1r4p5'],
  ];
  const result = await fixList(kinds, rows);
  // The last row is the third one once both are clean.
  expect(result.copies).toBe(1);
  expect(result.rows).toHaveLength(5);
  // Two people at the same company are not duplicates of each other.
  expect(result.duplicates).toEqual([
    { rows: [0, 1], reasons: ['phone'] },
    { rows: [2, 4], reasons: ['email'] },
  ]);
  const kept = await fixList(kinds, rows, { dropCopies: false });
  expect(kept.rows).toHaveLength(6);
  expect(kept.copies).toBe(0);
  expect(kept.duplicates[1]).toEqual({ rows: [2, 4, 5], reasons: ['email', 'postal'] });
});

test('columns are recognized by name in both languages, or by what they hold', async () => {
  const { readContacts } = await load('columns');
  const read = (records) => {
    const { headers, rows, kinds } = readContacts(records);
    return { headers, rows: rows.length, kinds };
  };
  expect(
    read([
      ['Liste de clients'],
      [
        'Entreprise',
        'Prénom',
        'Nom',
        'Courriel',
        'Cellulaire',
        'Ville',
        'Prov.',
        'Code postal',
        'N° TPS',
        'NEQ',
      ],
      ['Démo', 'Ana', 'Roy', 'a@exemple.ca', '514-555-0123', 'Laval', 'QC', 'H7N 1A1', '', ''],
    ]),
  ).toEqual({
    headers: [
      'Entreprise',
      'Prénom',
      'Nom',
      'Courriel',
      'Cellulaire',
      'Ville',
      'Prov.',
      'Code postal',
      'N° TPS',
      'NEQ',
    ],
    rows: 1,
    kinds: ['company', 'first', 'last', 'email', 'phone', 'city', 'province', 'postal', 'gst', 'neq'],
  });
  expect(
    read([
      [
        'Customer Name',
        'Main Phone',
        'E-mail Address',
        'Bill to City',
        'State/Province',
        'ZIP/Postal Code',
        'QST #',
      ],
      ['x', 'y', 'z', 'a', 'b', 'c', 'd'],
    ]).kinds,
  ).toEqual(['company', 'phone', 'email', 'city', 'province', 'postal', 'qst']);
  // No header row: the first contact is not lost, and the columns are found by their content.
  expect(
    read([
      ['Démo', 'a@exemple.ca', '5145550123', 'h2x1y4'],
      ['Test', 'b@exemple.ca', '450 555 0199', 'J7Z 1A1'],
    ]),
  ).toEqual({
    headers: ['Column 1', 'Column 2', 'Column 3', 'Column 4'],
    rows: 2,
    kinds: ['other', 'email', 'phone', 'postal'],
  });
});

test('a column about something else is not taken for a name, a phone or a province', async () => {
  const { readContacts } = await load('columns');
  const kinds = (/** @type {string[]} */ headers) => readContacts([headers, headers.map(() => 'x')]).kinds;
  expect(
    kinds([
      'Customer ID',
      'No client',
      'Client',
      'Client since',
      'Phone type',
      'Email opt-in',
      'Région',
      'État',
    ]),
  ).toEqual(['other', 'other', 'company', 'other', 'other', 'other', 'other', 'other']);
});
