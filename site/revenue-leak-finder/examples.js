// Made-up sample files so people can see the result before using their own data.
// The jobs file is in English; the invoices file is a French accounting export
// (semicolons, comma decimals, job numbers written inside the description).
// Job 1047 is billed for less than its amount, and job 1050 isn't done yet.

export const SAMPLE_JOBS = `Job #,Customer,Completed,Status,Total
1038,Boulangerie Démo,2026-11-02,Completed,420.00
1039,Garage Exemple,2026-11-03,Completed,1285.50
1040,Demo Dental Clinic,2026-11-05,Completed,310.00
1041,Entrepôt Exemple,2026-11-06,Completed,2140.00
1042,Boulangerie Démo,2026-11-10,Completed,185.00
1043,Sample Property Group,2026-11-12,Completed,960.00
1044,Garage Exemple,2026-11-13,Completed,145.00
1045,Clinique Exemple,2026-11-17,Completed,530.25
1046,Sample Property Group,2026-11-19,Completed,1720.00
1047,Demo Dental Clinic,2026-11-21,Completed,350.00
1048,Entrepôt Exemple,2026-11-24,Completed,890.00
1049,Clinique Exemple,2026-11-26,Completed,415.00
1050,Garage Exemple,2026-12-04,Scheduled,600.00
`;

export const SAMPLE_INVOICES = `No facture;Client;Date;Description;Montant
F-2201;Boulangerie Démo;2026-11-03;Travaux bon 1038 - entretien;420,00
F-2202;Garage Exemple;2026-11-04;Bon de travail #1039;1 285,50
F-2203;Demo Dental Clinic;2026-11-06;WO-1040 réparation;310,00
F-2204;Entrepôt Exemple;2026-11-08;Bon 1041;2 140,00
F-2205;Sample Property Group;2026-11-13;Bon 1043 - inspection;960,00
F-2206;Clinique Exemple;2026-11-18;Bon 1045;530,25
F-2207;Demo Dental Clinic;2026-11-22;Bon 1047;275,00
F-2208;Entrepôt Exemple;2026-11-25;Bon 1048;890,00
F-2209;Garage Exemple;2026-11-28;Pièces seulement;95,00
`;
