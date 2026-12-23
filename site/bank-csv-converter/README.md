# Bank CSV converter

Turn the CSV from your bank into a file QuickBooks Online or Wave accepts, with the amounts checked against your bank's own balances.

[Français plus bas](#convertisseur-de-fichiers-bancaires)

**Open it:** https://labs.sjnsols.com/bank-csv-converter/

## What it does

1. You add the transactions you downloaded from your bank, as CSV or Excel (.xlsx), or paste the cells.
2. You choose QuickBooks Online or Wave.
3. You get one file per account, ready to import, with a preview of the first lines before and after.

What it changes, from the rules in the help pages of [QuickBooks](https://quickbooks.intuit.com/learn-support/en-ca/help-article/bank-transactions/format-csv-files-excel-get-bank-transactions/L4BjLWckq_CA_en_CA) (and its [upload limits](https://quickbooks.intuit.com/learn-support/fr-ca/help-article/import-transactions/televerser-manuellement-operations-quickbooks/L0rE9OXBz_CA_fr_CA), in French) and [Wave](https://support.waveapps.com/hc/articles/208622596):

|              | QuickBooks Online                                                | Wave                                                          |
| ------------ | ---------------------------------------------------------------- | ------------------------------------------------------------- |
| Columns      | Date, Description, Amount; or Date, Description, Credit, Debit   | Date, Description, Amount                                     |
| Dates        | dd/mm/yyyy                                                       | yyyy-mm-dd                                                    |
| Amounts      | No zeros, no thousands separators                                | One signed column; card purchases positive, payments negative |
| Length       | Parts of at most 1,000 lines and 350 KB                          | One file                                                      |
| Descriptions | Never empty, never only digits, no accents (they can be garbled) | The same                                                      |

## What makes it different

- **Files without column names.** Desjardins, TD and CIBC files start directly with a transaction. They are recognized and nothing is lost.
- **It checks itself.** When the bank gives a running balance, each amount is added to the balance before it and compared with the next one. A missing line or a misread amount shows up as a warning.
- **One file per account.** A Desjardins or RBC download can hold several accounts or currencies. They are never mixed.
- **Long files are cut** into parts QuickBooks accepts.
- **It asks instead of guessing** when 03/04/2026 could be March or April and nothing in the file settles it.
- **Your file never leaves your computer.** The browser reads it; nothing is uploaded, and there is no account.

## How to run it

Nothing to install on Windows, macOS or Linux: open https://labs.sjnsols.com/bank-csv-converter/ in a recent version of Chrome, Edge, Firefox or Safari.

To run your own copy, for example on a computer with no internet access, download this repository and serve the `site` folder (browsers don't load the page's modules from a file opened directly):

- **Windows:** install Python from python.org, then in the repository folder run `py -m http.server 8080 --directory site`
- **macOS:** in Terminal, in the repository folder, run `python3 -m http.server 8080 --directory site`
- **Linux:** in the repository folder, run `python3 -m http.server 8080 --directory site`

Then open http://localhost:8080/bank-csv-converter/.

## Limits

- The bank layouts come from public descriptions and open-source readers of those files, not from the banks. They were tested with made-up files, not with a real file from each bank, and the results were not imported into a live QuickBooks or Wave account. Import a short period first.
- National Bank and Laurentian Bank: no public description of their CSV files was found. Any file with column names works.
- If your bank offers OFX or QBO, use that: QuickBooks and Wave read those files directly.
- PDF statements can't be read. Older Excel files (.xls) and files with a password must be saved as .xlsx first.
- The balance check needs a balance on every line. The first line of each account has nothing before it to compare with.
- It doesn't look for transactions you already imported. Choose dates that don't overlap.
- Lines without a date or an amount, and lines of 0.00, are left out and counted.
- Up to 25 MB and 200,000 rows per file.

## Need it adapted to your systems?

SJN Solutions connects your tools so they talk to each other and automates the work you do by hand. [Book a free 30-minute call](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=bank-csv-converter) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=bank-csv-converter)

MIT license. Not affiliated with Intuit, Wave or any bank.

---

## Convertisseur de fichiers bancaires

Transformez le CSV de votre banque en un fichier que QuickBooks en ligne ou Wave accepte, avec les montants vérifiés à l'aide des soldes de votre banque.

**Ouvrir l'outil :** https://labs.sjnsols.com/bank-csv-converter/

### Ce que fait l'outil

1. Vous ajoutez les transactions téléchargées de votre banque, en CSV ou en Excel (.xlsx), ou vous collez les cellules.
2. Vous choisissez QuickBooks en ligne ou Wave.
3. Vous obtenez un fichier par compte, prêt à importer, avec un aperçu des premières lignes avant et après.

Ce qu'il change, selon les règles des pages d'aide de [QuickBooks](https://quickbooks.intuit.com/learn-support/fr-ca/help-article/bank-transactions/format-csv-files-excel-get-bank-transactions/L4BjLWckq_CA_fr_CA) (et ses [limites de téléversement](https://quickbooks.intuit.com/learn-support/fr-ca/help-article/import-transactions/televerser-manuellement-operations-quickbooks/L0rE9OXBz_CA_fr_CA)) et de [Wave](https://support.waveapps.com/hc/articles/208622596) :

|              | QuickBooks en ligne                                                                   | Wave                                                                        |
| ------------ | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Colonnes     | Date, Description, Montant; ou Date, Description, Credit, Debit                       | Date, Description, Amount                                                   |
| Dates        | jj/mm/aaaa                                                                            | aaaa-mm-jj                                                                  |
| Montants     | Sans zéros ni séparateurs de milliers                                                 | Une seule colonne avec signe; achats par carte positifs, paiements négatifs |
| Longueur     | Parties d'au plus 1 000 lignes et 350 Ko                                              | Un seul fichier                                                             |
| Descriptions | Jamais vides, jamais seulement des chiffres, sans accents (ils peuvent être déformés) | Identique                                                                   |

### Ce qui le distingue

- **Les fichiers sans noms de colonnes.** Les fichiers de Desjardins, de TD et de CIBC commencent directement par une transaction. Ils sont reconnus et rien n'est perdu.
- **Il se vérifie lui-même.** Quand la banque donne un solde courant, chaque montant est ajouté au solde précédent et comparé au suivant. Une ligne manquante ou un montant mal lu déclenche un avertissement.
- **Un fichier par compte.** Un téléchargement de Desjardins ou de RBC peut contenir plusieurs comptes ou devises. Ils ne sont jamais mélangés.
- **Les longs fichiers sont coupés** en parties que QuickBooks accepte.
- **Il demande au lieu de deviner** quand 03/04/2026 peut être en mars ou en avril et que rien dans le fichier ne permet de trancher.
- **Votre fichier ne quitte jamais votre ordinateur.** Le navigateur le lit; rien n'est téléversé et aucun compte n'est nécessaire.

### Comment l'utiliser

Rien à installer sous Windows, macOS ou Linux : ouvrez https://labs.sjnsols.com/bank-csv-converter/ dans une version récente de Chrome, Edge, Firefox ou Safari.

Pour utiliser votre propre copie, par exemple sur un ordinateur sans accès à Internet, téléchargez ce dépôt et lancez un petit serveur web sur le dossier `site` (les navigateurs ne chargent pas les modules de la page à partir d'un fichier ouvert directement) :

- **Windows :** installez Python à partir de python.org, puis, dans le dossier du dépôt, lancez `py -m http.server 8080 --directory site`
- **macOS :** dans le Terminal, dans le dossier du dépôt, lancez `python3 -m http.server 8080 --directory site`
- **Linux :** dans le dossier du dépôt, lancez `python3 -m http.server 8080 --directory site`

Ouvrez ensuite http://localhost:8080/bank-csv-converter/.

### Limites

- Les formats bancaires viennent de descriptions publiques et de lecteurs libres de ces fichiers, pas des banques. Ils ont été testés avec des fichiers fictifs, pas avec un vrai fichier de chaque banque, et les résultats n'ont pas été importés dans un vrai compte QuickBooks ou Wave. Importez d'abord une courte période.
- Banque Nationale et Banque Laurentienne : aucune description publique de leurs fichiers CSV n'a été trouvée. Tout fichier avec des noms de colonnes convient.
- Si votre banque offre OFX ou QBO, utilisez-les : QuickBooks et Wave lisent ces fichiers directement.
- Les relevés PDF ne peuvent pas être lus. Les anciens fichiers Excel (.xls) et ceux avec mot de passe doivent d'abord être enregistrés en .xlsx.
- La vérification des soldes demande un solde sur chaque ligne. La première ligne de chaque compte n'a rien avant elle pour la comparer.
- L'outil ne cherche pas les transactions déjà importées. Choisissez des dates qui ne se chevauchent pas.
- Les lignes sans date ou sans montant, et celles de 0,00, sont ignorées et comptées.
- Jusqu'à 25 Mo et 200 000 lignes par fichier.

### Besoin d'une version adaptée à vos systèmes?

Solutions SJN relie vos outils pour qu'ils se parlent et automatise le travail fait à la main. [Réservez un appel gratuit de 30 minutes](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=bank-csv-converter) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=bank-csv-converter)

Licence MIT. Outil non affilié à Intuit, à Wave ni à une banque.
