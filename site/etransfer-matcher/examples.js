// Made-up files so people can see a result before using their own. The bank file has the layout of a
// Desjardins export (no header, message in the last column); the invoices look like an accounting report.
// Transfers: one pays three invoices, one names its invoice, one comes from a person paying for a
// company, one is a deposit, one could pay either of two equal invoices, one matches nothing.

const bankLine = (
  /** @type {string} */ day,
  /** @type {string} */ words,
  /** @type {string} */ out,
  /** @type {string} */ received,
  /** @type {string} */ balance,
  message = '',
) => `Caisse Exemple,012345,EOP,2026/11/${day},00001,${words},,${out},${received},,,,,,${balance},${message}`;

export const SAMPLE_BANK = [
  bankLine('03', 'Virement Interac de /BOULANGERIE DEMO INC /', '', '344.93', '2344.93'),
  bankLine('04', 'Achat /QUINCAILLERIE FICTIVE', '85.20', '', '2259.73'),
  bankLine('05', 'Virement Interac de /MARIE EXEMPLE /', '', '459.90', '2719.63', 'Facture 1042'),
  bankLine('09', 'Virement Interac de /GARAGE EXEMPLE /', '', '1437.19', '4156.82'),
  bankLine('10', 'Virement Interac de /LES ENTREPRISES TEST /', '', '229.95', '4386.77'),
  bankLine('12', 'Virement Interac de /PAUL ESSAI /', '', '689.85', '5076.62'),
  bankLine('16', 'Virement Interac de /ATELIER DEMO /', '', '500.00', '5576.62', 'Acompte'),
  bankLine('17', 'Virement Interac a /FOURNISSEUR FICTIF /', '300.00', '', '5276.62'),
  bankLine('18', 'Virement Interac de /RESTAURANT EXEMPLE /', '', '57.49', '5334.11'),
  bankLine('23', 'Virement Interac de /CAFE MODELE /', '', '862.31', '6196.42'),
  bankLine('24', 'Virement Interac de /SOPHIE TEST /', '', '75.00', '6271.42'),
].join('\n');

export const SAMPLE_INVOICES = `Num,Customer,Date,Due date,Open balance
1041,Boulangerie Démo inc.,2026-10-05,2026-11-04,114.98
1042,Gestion Modèle inc.,2026-10-06,2026-11-05,459.90
1043,Boulangerie Démo inc.,2026-10-12,2026-11-11,172.46
1044,Garage Exemple ltée,2026-10-13,2026-11-12,"1,437.19"
1045,Entreprises Test enr.,2026-10-15,2026-11-14,229.95
1046,Boulangerie Démo inc.,2026-10-19,2026-11-18,57.49
1047,Clinique Fictive,2026-10-20,2026-11-19,689.85
1048,Atelier Démo,2026-10-21,2026-11-20,"1,149.75"
1049,Restaurant Exemple,2026-10-22,2026-11-21,57.49
1050,Restaurant Exemple,2026-10-29,2026-11-28,57.49
1051,Café Modèle,2026-10-26,2026-11-25,402.41
1052,Café Modèle,2026-10-28,2026-11-27,459.90
1053,Garage Exemple ltée,2026-11-02,2026-12-02,321.93
`;
