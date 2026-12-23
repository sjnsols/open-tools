// A made-up bank file with the layout of a Desjardins export: no column names, two accounts in one
// file, withdrawals and deposits apart, a running balance and the message of each Interac transfer.

const bankLine = (
  /** @type {string} */ account,
  /** @type {string} */ day,
  /** @type {string} */ words,
  /** @type {string} */ out,
  /** @type {string} */ received,
  /** @type {string} */ balance,
  message = '',
) =>
  `Caisse Exemple,012345,${account},2026/11/${day},00001,${words},,${out},${received},,,,,,${balance},${message}`;

export const SAMPLE_BANK = [
  bankLine('EOP', '02', 'Virement Interac de /BOULANGERIE DEMO /', '', '1149.75', '3149.75', 'Facture 1041'),
  bankLine('EOP', '03', 'Achat /QUINCAILLERIE FICTIVE', '85.20', '', '3064.55'),
  bankLine('EOP', '05', 'Paiement facture /HYDRO EXEMPLE', '312.44', '', '2752.11'),
  bankLine('EOP', '09', 'Depot /CLINIQUE FICTIVE', '', '2299.50', '5051.61'),
  bankLine('EOP', '12', 'Virement a ET01', '460.00', '', '4591.61'),
  bankLine('EOP', '16', 'Achat /PIECES, OUTILS ET CIE', '640.70', '', '3950.91'),
  bankLine('EOP', '20', 'Loyer /IMMEUBLES MODELE', '500.00', '', '3450.91'),
  bankLine('EOP', '30', 'Frais mensuels', '14.95', '', '3435.96'),
  bankLine('ET01', '12', 'Virement de EOP', '', '460.00', '9460.00'),
  bankLine('ET01', '30', 'Interet sur ET', '', '2.32', '9462.32'),
].join('\n');
