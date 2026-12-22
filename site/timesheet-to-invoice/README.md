# Time sheet to invoices

Turn your crew's hours into invoices, with GST and QST worked out, ready to import into QuickBooks Online or Wave.

[Français plus bas](#de-la-feuille-de-temps-à-la-facture)

**Open it:** https://labs.sjnsols.com/timesheet-to-invoice/

## What it does

1. You add a time sheet, as Excel (.xlsx) or CSV, one row per person and day. You can also paste the cells.
2. If the sheet has no rates, the page asks for one per person. You choose the taxes, the invoice date, the first invoice number and the product or service.
3. You see each invoice next to the hours it comes from, and download a file for QuickBooks Online or for Wave. Nothing is sent.

What the time sheet needs:

| Must have                                  | Helpful                                                                     |
| ------------------------------------------ | --------------------------------------------------------------------------- |
| The customer, and the hours (or an amount) | Date, employee, job, description, hourly rate, amount, billable (yes or no) |

## What makes it different

- **GST and QST the way Revenu Québec asks:** 5% and 9.975%, each on the price before tax, on the whole invoice, with half a cent rounded up ([source](https://www.revenuquebec.ca/en/businesses/consumption-taxes/gsthst-and-qst/collecting-gst-and-qst/calculating-the-taxes/)). HST for Ontario and the Atlantic provinces too.
- **Hours the way people write them:** 7.5, 7,5, 7:30, 7h30, 7 h 30, 450 min, and Excel durations.
- **The file QuickBooks Online expects in Canada:** the columns of its sample file, day first, a tax code on every line, and parts of at most 100 invoices or 1,000 rows ([its rules](https://quickbooks.intuit.com/learn-support/en-ca/help-article/import-export-files/import-multiple-invoices/L7E9Xrd8l_CA_en_CA)).
- **Lines people can check:** the quantity shown times the rate shown is always the amount shown.
- **Your file never leaves your computer.** The browser reads it; nothing is uploaded, and there is no account.

## How to run it

Nothing to install on Windows, macOS or Linux: open https://labs.sjnsols.com/timesheet-to-invoice/ in a recent version of Chrome, Edge, Firefox or Safari.

To run your own copy, for example on a computer with no internet access, download this repository and serve the `site` folder (browsers don't load the page's modules from a file opened directly):

- **Windows:** install Python from python.org, then in the repository folder run `py -m http.server 8080 --directory site`
- **macOS:** in Terminal, in the repository folder, run `python3 -m http.server 8080 --directory site`
- **Linux:** in the repository folder, run `python3 -m http.server 8080 --directory site`

Then open http://localhost:8080/timesheet-to-invoice/.

## Limits

- **The files were not imported into a live QuickBooks or Wave account.** The QuickBooks columns come from a public project that copied them from Intuit's own Canadian sample. Try one or two invoices first.
- QuickBooks works out the taxes again from the tax code. Compare its totals with the ones shown here.
- Wave doesn't publish the headings of its Wave Connect sheets: the Wave file has plain names, to copy under its own.
- One tax choice for the whole file. For customers in two provinces, make two files. PST in British Columbia, Manitoba and Saskatchewan isn't worked out. Rates are those in force since April 1, 2025.
- It doesn't work out hours from a start and an end time, overtime, or a minimum charge. Those need the hours already counted.
- Hours are rounded to two decimals on each line, after adding them up: 1 h 20 is billed as 1.33.
- QuickBooks can't import negative lines such as discounts. Rows with a negative amount are left out and counted.
- Older Excel files (.xls) must be saved as .xlsx first. Up to 25 MB and 200,000 rows per file.

## Need it adapted to your systems?

SJN Solutions connects your tools so they talk to each other and automates the work you do by hand. [Book a free 30-minute call](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=timesheet-to-invoice) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=timesheet-to-invoice)

MIT license. Not affiliated with Intuit or Wave.

---

## De la feuille de temps à la facture

Transformez les heures de votre équipe en factures, TPS et TVQ calculées, prêtes à importer dans QuickBooks en ligne ou Wave.

**Ouvrir l'outil :** https://labs.sjnsols.com/timesheet-to-invoice/

### Ce que fait l'outil

1. Vous ajoutez une feuille de temps, en Excel (.xlsx) ou en CSV, une ligne par personne et par jour. Vous pouvez aussi coller les cellules.
2. Si la feuille n'a pas de taux, la page en demande un par personne. Vous choisissez les taxes, la date de facture, le premier numéro et le produit ou service.
3. Vous voyez chaque facture à côté des heures dont elle provient, et téléchargez un fichier pour QuickBooks en ligne ou pour Wave. Rien n'est envoyé.

Ce que la feuille de temps doit contenir :

| Obligatoire                              | Utile                                                                                |
| ---------------------------------------- | ------------------------------------------------------------------------------------ |
| Le client, et les heures (ou un montant) | Date, employé, chantier, description, taux horaire, montant, facturable (oui ou non) |

### Ce qui le distingue

- **La TPS et la TVQ comme Revenu Québec le demande :** 5 % et 9,975 %, chacune sur le prix avant taxes, sur l'ensemble de la facture, un demi-cent étant arrondi vers le haut ([source](https://www.revenuquebec.ca/fr/entreprises/taxes/tpstvh-et-tvq/perception-de-la-tps-et-de-la-tvq/calcul-des-taxes/)). La TVH de l'Ontario et des provinces de l'Atlantique aussi.
- **Les heures comme on les écrit :** 7.5, 7,5, 7:30, 7h30, 7 h 30, 450 min, et les durées Excel.
- **Le fichier que QuickBooks en ligne attend au Canada :** les colonnes de son fichier d'exemple, le jour en premier, un code de taxe sur chaque ligne et des parties d'au plus 100 factures ou 1 000 lignes ([ses règles](https://quickbooks.intuit.com/learn-support/en-ca/help-article/import-export-files/import-multiple-invoices/L7E9Xrd8l_CA_en_CA), en anglais).
- **Des lignes faciles à vérifier :** la quantité affichée multipliée par le taux affiché donne toujours le montant affiché.
- **Votre fichier ne quitte jamais votre ordinateur.** Le navigateur le lit; rien n'est téléversé et aucun compte n'est nécessaire.

### Comment l'utiliser

Rien à installer sous Windows, macOS ou Linux : ouvrez https://labs.sjnsols.com/timesheet-to-invoice/ dans une version récente de Chrome, Edge, Firefox ou Safari.

Pour utiliser votre propre copie, par exemple sur un ordinateur sans accès à Internet, téléchargez ce dépôt et lancez un petit serveur web sur le dossier `site` (les navigateurs ne chargent pas les modules de la page à partir d'un fichier ouvert directement) :

- **Windows :** installez Python à partir de python.org, puis, dans le dossier du dépôt, lancez `py -m http.server 8080 --directory site`
- **macOS :** dans le Terminal, dans le dossier du dépôt, lancez `python3 -m http.server 8080 --directory site`
- **Linux :** dans le dossier du dépôt, lancez `python3 -m http.server 8080 --directory site`

Ouvrez ensuite http://localhost:8080/timesheet-to-invoice/.

### Limites

- **Les fichiers n'ont pas été importés dans un vrai compte QuickBooks ou Wave.** Les colonnes de QuickBooks viennent d'un projet public qui les a copiées du fichier d'exemple canadien d'Intuit. Essayez d'abord avec une ou deux factures.
- QuickBooks recalcule les taxes à partir du code de taxe. Comparez ses totaux avec ceux affichés ici.
- Wave ne publie pas les en-têtes de ses feuilles Wave Connect : le fichier pour Wave a des noms simples, à copier sous les siens.
- Un seul choix de taxes pour tout le fichier. Pour des clients dans deux provinces, faites deux fichiers. La taxe provinciale de la Colombie-Britannique, du Manitoba et de la Saskatchewan n'est pas calculée. Les taux sont ceux en vigueur depuis le 1er avril 2025.
- L'outil ne calcule pas les heures à partir d'une heure de début et de fin, ni les heures supplémentaires, ni un minimum facturable. Les heures doivent déjà être comptées.
- Les heures sont arrondies à deux décimales sur chaque ligne, après l'addition : 1 h 20 est facturé comme 1,33.
- QuickBooks ne peut pas importer de lignes négatives, comme un rabais. Les lignes avec un montant négatif sont ignorées et comptées.
- Les anciens fichiers Excel (.xls) doivent d'abord être enregistrés en .xlsx. Jusqu'à 25 Mo et 200 000 lignes par fichier.

### Besoin d'une version adaptée à vos systèmes?

Solutions SJN relie vos outils pour qu'ils se parlent et automatise le travail fait à la main. [Réservez un appel gratuit de 30 minutes](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=timesheet-to-invoice) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=timesheet-to-invoice)

Licence MIT. Outil non affilié à Intuit ni à Wave.
