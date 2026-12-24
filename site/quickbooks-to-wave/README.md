# QuickBooks to Wave converter

Move your customers, products and opening balances from QuickBooks Online to Wave without retyping them.

[Français plus bas](#de-quickbooks-à-wave)

**Open it:** https://labs.sjnsols.com/quickbooks-to-wave/

## What it does

You add up to three exports of QuickBooks Online, as Excel (.xlsx) or CSV. One is enough. You get each one back in the form Wave takes:

| From QuickBooks Online                                | You get                                                                                                                                      | Where it goes in Wave                                          |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Customer Contact List report, or the Customers export | A file with the 11 columns Wave's import asks for: company, first and last name, email, phone, address, city, postal code, country, currency | Sales & Payments, Customers, Import or export, Import from CSV |
| Products and services export                          | Name, description, price, income account and SKU, without the categories                                                                     | Wave Connect (Google Sheets), pasted under its headings        |
| Trial Balance report                                  | One line per account with its debit or credit, checked to the cent                                                                           | One journal entry, dated just before your first day in Wave    |

It also lists what to finish by hand: the provinces (Wave's import has no column for them), addresses it couldn't take apart, extra phones and email addresses, separate shipping addresses, and customers listed twice.

**To leave no address to finish by hand,** open the Customer Contact List in QuickBooks, choose Customize and add the columns Bill street, Bill city, Billing province, Billing postal code, Bill country and Currency before you export. Without them, QuickBooks puts the street and the city together on one line.

## What makes it different

- **It takes apart the cells QuickBooks fills with several things.** "Laval (Québec) h7x 1a1" becomes a city, a province, a postal code and a country; "Phone: … Mobile: … Fax: …" becomes the one number Wave takes, and the customers who have more are listed.
- **It checks the opening balances** before you type them, and warns when unpaid invoices or bills are still in them, because Wave asks you to enter those separately.
- **It knows the layout of QuickBooks reports:** title lines, totals, the date at the bottom, and amounts saved as formulas.
- **Your files never leave your computer.** The browser reads them; nothing is uploaded, and there is no account.

## How to run it

Nothing to install on Windows, macOS or Linux: open https://labs.sjnsols.com/quickbooks-to-wave/ in a recent version of Chrome, Edge, Firefox or Safari.

To run your own copy, for example on a computer with no internet access, download this repository and serve the `site` folder (browsers don't load the page's modules from a file opened directly):

- **Windows:** install Python from python.org, then in the repository folder run `py -m http.server 8080 --directory site`
- **macOS:** in Terminal, in the repository folder, run `python3 -m http.server 8080 --directory site`
- **Linux:** in the repository folder, run `python3 -m http.server 8080 --directory site`

Then open http://localhost:8080/quickbooks-to-wave/.

## Limits

- The reading was checked with real exports of QuickBooks Online (Canada, English, December 2026). The customer file was accepted by the preview of Wave's import page (December 24, 2026); the import itself wasn't run. Check the preview, and try two or three customers first. Send the file to Wave as it is: a copy saved by Excel can lose accents, or add a mark that Wave reads as a customer.
- Wave's import takes no province, second phone, fax or website. The page lists the customers who have one.
- The column names of the Wave Connect sheets aren't published, so the products file has plain names to copy from.
- Past transactions, invoices, receipts and the chart of accounts don't move. [Wave's guide](https://support.waveapps.com/hc/en-us/articles/32526944035092-Switch-to-Wave-from-Quickbooks) explains the order of the steps: accounts and sales taxes first, unpaid invoices and bills next, opening balances last.
- Opening balances are an accounting decision. Have your accountant confirm the date and the amounts.
- Addresses are taken apart for Canada and the United States. Others are kept whole and listed.
- Vendors aren't covered: Wave's help pages describe no vendor import.
- QuickBooks Desktop exports have other layouts and weren't tested. The French column names of QuickBooks Online are our best reading, not checked against a real French export.
- Older Excel files (.xls) must be saved as .xlsx first. Up to 25 MB and 200,000 rows per file.

## Need it adapted to your systems?

SJN Solutions moves companies off old systems, history and connections included. [Book a free 30-minute call](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=quickbooks-to-wave) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=quickbooks-to-wave)

MIT license. Not affiliated with Intuit or Wave.

---

## De QuickBooks à Wave

Passez vos clients, vos produits et vos soldes d'ouverture de QuickBooks en ligne à Wave sans les retaper.

**Ouvrir l'outil :** https://labs.sjnsols.com/quickbooks-to-wave/

### Ce que fait l'outil

Vous ajoutez jusqu'à trois exportations de QuickBooks en ligne, en Excel (.xlsx) ou en CSV. Une seule suffit. Vous recevez chacune dans la forme que Wave accepte :

| De QuickBooks en ligne                                                   | Vous obtenez                                                                                                                                                | Où l'ajouter dans Wave                                         |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Coordonnées des clients (Customer Contact List), ou la liste des clients | Un fichier avec les 11 colonnes que demande l'importation de Wave : entreprise, prénom, nom, courriel, téléphone, adresse, ville, code postal, pays, devise | Sales & Payments, Customers, Import or export, Import from CSV |
| Produits et services                                                     | Nom, description, prix, compte de revenus et UGS, sans les catégories                                                                                       | Wave Connect (Google Sheets), collés sous ses en-têtes         |
| Balance de vérification (Trial Balance)                                  | Une ligne par compte avec son débit ou son crédit, vérifiée au cent près                                                                                    | Une écriture de journal, datée juste avant votre premier jour  |

Il indique aussi ce qui reste à faire à la main : les provinces (l'importation de Wave n'a pas de colonne pour elles), les adresses qu'il n'a pas pu séparer, les téléphones et les adresses courriel de plus, les adresses de livraison différentes et les clients en double.

**Pour n'avoir aucune adresse à terminer à la main,** ouvrez les coordonnées des clients dans QuickBooks, choisissez Personnaliser et ajoutez les colonnes de la rue, de la ville, de la province, du code postal et du pays de facturation, et celle de la devise, avant d'exporter. Sans elles, QuickBooks met la rue et la ville ensemble, sur une ligne.

### Ce qui le distingue

- **Il sépare les cellules où QuickBooks met plusieurs choses.** « Laval (Québec) h7x 1a1 » devient une ville, une province, un code postal et un pays; « Phone: … Mobile: … Fax: … » devient le seul numéro que Wave accepte, et les clients qui en ont d'autres sont indiqués.
- **Il vérifie les soldes d'ouverture** avant que vous les entriez, et avertit quand des factures impayées s'y trouvent encore, parce que Wave demande de les entrer à part.
- **Il connaît la forme des rapports de QuickBooks :** lignes de titre, totaux, date au bas de la page et montants enregistrés comme des formules.
- **Vos fichiers ne quittent jamais votre ordinateur.** Le navigateur les lit; rien n'est téléversé et aucun compte n'est nécessaire.

### Comment l'utiliser

Rien à installer sous Windows, macOS ou Linux : ouvrez https://labs.sjnsols.com/quickbooks-to-wave/ dans une version récente de Chrome, Edge, Firefox ou Safari.

Pour utiliser votre propre copie, par exemple sur un ordinateur sans accès à Internet, téléchargez ce dépôt et lancez un petit serveur web sur le dossier `site` (les navigateurs ne chargent pas les modules de la page à partir d'un fichier ouvert directement) :

- **Windows :** installez Python à partir de python.org, puis, dans le dossier du dépôt, lancez `py -m http.server 8080 --directory site`
- **macOS :** dans le Terminal, dans le dossier du dépôt, lancez `python3 -m http.server 8080 --directory site`
- **Linux :** dans le dossier du dépôt, lancez `python3 -m http.server 8080 --directory site`

Ouvrez ensuite http://localhost:8080/quickbooks-to-wave/.

### Limites

- La lecture a été vérifiée avec de vraies exportations de QuickBooks en ligne (Canada, en anglais, décembre 2026). Le fichier des clients a été accepté par l'aperçu de la page d'importation de Wave (24 décembre 2026); l'importation elle-même n'a pas été faite. Vérifiez l'aperçu, et essayez d'abord avec deux ou trois clients. Envoyez le fichier à Wave tel quel : une copie enregistrée par Excel peut perdre des accents, ou ajouter une marque que Wave lit comme un client.
- L'importation de Wave ne prend ni la province, ni un deuxième téléphone, ni le télécopieur, ni le site web. La page indique les clients qui en ont.
- Les noms de colonnes des feuilles de Wave Connect ne sont pas publiés : le fichier des produits a donc des noms simples, à copier.
- Les transactions, factures et reçus passés ainsi que le plan comptable ne suivent pas. [Le guide de Wave](https://support.waveapps.com/hc/en-us/articles/32526944035092-Switch-to-Wave-from-Quickbooks) (en anglais) explique l'ordre des étapes : les comptes et les taxes de vente d'abord, les factures impayées ensuite, les soldes d'ouverture en dernier.
- Les soldes d'ouverture sont une décision comptable. Faites confirmer la date et les montants par votre comptable.
- Les adresses sont séparées pour le Canada et les États-Unis. Les autres sont conservées telles quelles et indiquées.
- Les fournisseurs ne sont pas couverts : les pages d'aide de Wave ne décrivent aucune importation de fournisseurs.
- Les exportations de QuickBooks Desktop ont d'autres formes et n'ont pas été testées. Les noms de colonnes en français de QuickBooks en ligne sont notre meilleure lecture; ils n'ont pas été vérifiés avec une vraie exportation en français.
- Les anciens fichiers Excel (.xls) doivent d'abord être enregistrés en .xlsx. Jusqu'à 25 Mo et 200 000 lignes par fichier.

### Besoin d'une version adaptée à vos systèmes?

Solutions SJN aide les entreprises à quitter leurs vieux systèmes, avec l'historique et les connexions. [Réservez un appel gratuit de 30 minutes](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=quickbooks-to-wave) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=quickbooks-to-wave)

Licence MIT. Outil non affilié à Intuit ni à Wave.
