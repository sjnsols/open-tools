// Made-up exports with the layout of QuickBooks Online's reports: title lines on top, the date of the
// report at the bottom, addresses and phones in one cell.

export const SAMPLE_CUSTOMERS = `,Entreprise Exemple inc.,,,,,
,Customer Contact List,,,,,
,Customer,Phone Numbers,Email,Full Name,Billing Address,Shipping Address
,Boulangerie Démo,Phone: (450) 555-0101,info@example.com,Marie Exemple,"120, rue de la Fiction
Laval QC H7X 1A1","120, rue de la Fiction
Laval QC H7X 1A1"
,Clinique Fictive,Phone: (514) 555-0102 Fax: (514) 555-0103,"accueil@example.com, compta@example.com",Dre Anne Modèle,"45, boulevard Essai
Bureau 200
Montréal (Québec) h2x 1y4","45, boulevard Essai
Bureau 200
Montréal (Québec) h2x 1y4"
,Garage Exemple ltée,Mobile: 450 555-0104,garage@example.com,,"8 chemin Test, Saint-Jérôme QC J7Z 1A1","900, rang Imaginaire
Mirabel QC J7J 1A1"
,Sample Property Group,Phone: (613) 555-0105,ap@example.com,Paul Sample,"77 Sample Street
Ottawa ON K1A 0A1
Canada",
,Atelier Modèle,,atelier@example.com,,Derrière le vieux moulin,
,"Tuesday, December 22, 2026 09:00 AM GMT-05:00",,,,,
`;

export const SAMPLE_PRODUCTS = `Product/Service Name,Type,Sales Description,SKU,Sales Price / Rate,Income Account
Entretien,Category,,,,
Entretien:Visite annuelle,Service,Inspection et réglage,V-1,185.00,Services
Entretien:Appel d'urgence,Service,Déplacement en moins de 24 h,V-2,240.00,Services
Filtre standard,Non-inventory,Filtre de remplacement,F-10,32.50,Sales of Product Income
Consultation,Service,,C-1,,Services
`;

export const SAMPLE_BALANCES = `Entreprise Exemple inc.,,
Trial Balance,,
"As of December 31, 2026",,
,Debit,Credit
RBC Chequing,=18240.55,
Tools and Equipment,=6500.00,
Business Credit Card,,=1204.15
GST/HST Payable,,=812.40
QST Payable,,=1620.74
Share Capital,,=100.00
Retained Earnings,,=21003.26
TOTAL,=B5+B6,=C7+C8+C9+C10+C11
"Tuesday, December 22, 2026 09:00 AM GMT-05:00 - Accrual Basis",,
`;
