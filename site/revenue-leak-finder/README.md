# Revenue leak finder

Compare the jobs your crews finished with the invoices you sent, and get the list of jobs that were never billed.

[Français plus bas](#travaux-non-facturés)

**Open it:** https://labs.sjnsols.com/revenue-leak-finder/

## What it does

1. You export two lists, as Excel (.xlsx) or CSV: finished jobs or work orders from wherever you track them, and invoices from your accounting software. You can also paste the cells.
2. The page guesses which column holds the job number in each list, and which statuses mean the work is done. You can change any guess.
3. You get the jobs that no invoice mentions, largest first, with their total; the jobs billed for less than their amount; and the invoices that mention no job (often parts-only sales or a mistyped number). The first and last lists download as CSV.

It's useful when jobs live in one place and invoices are made in another, by hand. The job number has to be written somewhere on the invoice.

What each list needs:

| List     | Must have                                                                 | Helpful                        |
| -------- | ------------------------------------------------------------------------- | ------------------------------ |
| Jobs     | Job or work order number                                                  | Amount, customer, date, status |
| Invoices | The column where the job number is written (reference, memo, description) | Invoice number, amount         |

Columns can be in any order, with any names. Title lines, group headings and totals in a report are skipped.

## What makes it different

- **Your files never leave your computer.** The browser reads them; nothing is uploaded, and there is no account.
- **Any two systems.** It doesn't need a connection to a specific app: any job app and any accounting software that exports Excel or CSV will do.
- **Job numbers written the way people write them.** "WO-001042", "#1042" and "Bon 1042 - entretien" all match job 1042, including a number typed inside an invoice memo or description.
- **English and French exports.** Semicolon separators, comma decimals ("1 285,50"), accents, and the Windows-1252 and UTF-16 files that Excel and older software save.
- **Safe to open in Excel.** Values that could run as a formula in the downloaded files are neutralized.

## How to run it

Nothing to install on Windows, macOS or Linux: open https://labs.sjnsols.com/revenue-leak-finder/ in a recent version of Chrome, Edge, Firefox or Safari.

To run your own copy, for example on a computer with no internet access, download this repository and serve the `site` folder (browsers don't load the page's modules from a file opened directly):

- **Windows:** install Python from python.org, then in the repository folder run `py -m http.server 8080 --directory site`
- **macOS:** in Terminal, in the repository folder, run `python3 -m http.server 8080 --directory site`
- **Linux:** in the repository folder, run `python3 -m http.server 8080 --directory site`

Then open http://localhost:8080/revenue-leak-finder/.

## Limits

- Without a status column, every row of the jobs list counts as finished: export only finished jobs.
- A job counts as billed when any invoice mentions its number. The check for jobs billed for less needs an amount in both lists. It skips an invoice that covers several jobs, ignores gaps under 1.00, and can't tell a deposit, a discount or tax counted on one side only from a real gap.
- Older Excel files (.xls) and files with a password can't be read: save them as .xlsx first. Dates in Excel files are read as dates; other formats show the plain number.
- If your job numbers share the same digits with different letter prefixes ("A100" and "B100"), an invoice that says only "100" counts for both. An invoice for "A100" never counts for "B100".
- A job number of one or two digits is found in a sentence only right after a word such as "Job" or "Bon" ("Job 12 repair").
- A number in a memo that isn't a job number (a quantity of 3 digits or more, a part or invoice number) can match a job with that number. Amounts and dates are ignored.
- Separators inside a job number are ignored, so "12-345" and "123-45" are the same job.
- Up to 25 MB and 200,000 rows per file. Export a shorter period if a file is bigger.
- Amounts are added as written in the jobs file, with no tax or currency conversion. Amounts that can't be read are left out of the total, and the page says how many.

## Need it adapted to your systems?

SJN Solutions connects your tools so they talk to each other and automates the checks you do by hand. [Book a free 30-minute call](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=revenue-leak-finder) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=revenue-leak-finder)

MIT license.

---

## Travaux non facturés

Comparez les travaux terminés par vos équipes avec les factures envoyées, et obtenez la liste des travaux qui n'ont jamais été facturés.

**Ouvrir l'outil :** https://labs.sjnsols.com/revenue-leak-finder/

### Ce que fait l'outil

1. Vous exportez deux listes, en Excel (.xlsx) ou en CSV : les travaux ou bons de travail terminés, de l'endroit où vous les suivez, et les factures, de votre logiciel comptable. Vous pouvez aussi coller les cellules.
2. La page devine quelle colonne contient le numéro de travail dans chaque liste, et quels statuts signifient que le travail est terminé. Vous pouvez corriger chaque choix.
3. Vous obtenez les travaux qu'aucune facture ne mentionne, du plus gros au plus petit, avec leur total; les travaux facturés pour moins que leur montant; et les factures qui ne mentionnent aucun travail (souvent des ventes de pièces ou un numéro mal saisi). La première et la dernière liste se téléchargent en CSV.

L'outil est utile quand les travaux sont suivis à un endroit et les factures faites ailleurs, à la main. Le numéro de travail doit être écrit quelque part sur la facture.

Ce que chaque liste doit contenir :

| Liste    | Obligatoire                                                                 | Utile                         |
| -------- | --------------------------------------------------------------------------- | ----------------------------- |
| Travaux  | Numéro du travail ou du bon de travail                                      | Montant, client, date, statut |
| Factures | La colonne où le numéro de travail est écrit (référence, note, description) | Numéro de facture, montant    |

Les colonnes peuvent être dans n'importe quel ordre, avec n'importe quel nom. Les lignes de titre, les en-têtes de groupe et les totaux d'un rapport sont ignorés.

### Ce qui le distingue

- **Vos fichiers ne quittent jamais votre ordinateur.** Le navigateur les lit; rien n'est téléversé et aucun compte n'est nécessaire.
- **N'importe quels systèmes.** Aucune connexion à une application précise : toute application de gestion des travaux et tout logiciel comptable qui exporte en Excel ou en CSV fait l'affaire.
- **Les numéros tels qu'on les écrit.** « WO-001042 », « #1042 » et « Bon 1042 - entretien » correspondent tous au travail 1042, même quand le numéro est écrit dans la note ou la description de la facture.
- **Exports en français et en anglais.** Séparateurs point-virgule, virgule décimale (« 1 285,50 »), accents, et fichiers Windows-1252 ou UTF-16 enregistrés par Excel et les logiciels plus anciens.
- **Sans risque dans Excel.** Les valeurs qui pourraient s'exécuter comme une formule sont neutralisées dans les fichiers téléchargés.

### Comment l'utiliser

Rien à installer sous Windows, macOS ou Linux : ouvrez https://labs.sjnsols.com/revenue-leak-finder/ dans une version récente de Chrome, Edge, Firefox ou Safari.

Pour utiliser votre propre copie, par exemple sur un ordinateur sans accès à Internet, téléchargez ce dépôt et lancez un petit serveur web sur le dossier `site` (les navigateurs ne chargent pas les modules de la page à partir d'un fichier ouvert directement) :

- **Windows :** installez Python à partir de python.org, puis, dans le dossier du dépôt, lancez `py -m http.server 8080 --directory site`
- **macOS :** dans le Terminal, dans le dossier du dépôt, lancez `python3 -m http.server 8080 --directory site`
- **Linux :** dans le dossier du dépôt, lancez `python3 -m http.server 8080 --directory site`

Ouvrez ensuite http://localhost:8080/revenue-leak-finder/.

### Limites

- Sans colonne de statut, chaque ligne de la liste des travaux compte comme terminée : exportez seulement les travaux terminés.
- Un travail est considéré comme facturé dès qu'une facture mentionne son numéro. La vérification des travaux facturés pour moins demande un montant dans les deux listes. Elle laisse de côté une facture qui couvre plusieurs travaux, ignore les écarts de moins de 1,00 et ne distingue pas un acompte, un rabais ou des taxes comptées d'un seul côté d'un vrai écart.
- Les anciens fichiers Excel (.xls) et ceux avec mot de passe ne peuvent pas être lus : enregistrez-les d'abord en .xlsx. Les dates des fichiers Excel sont lues comme des dates; les autres formats affichent le nombre brut.
- Si vos numéros ont les mêmes chiffres avec des préfixes différents (« A100 » et « B100 »), une facture qui indique seulement « 100 » compte pour les deux. Une facture pour « A100 » ne compte jamais pour « B100 ».
- Un numéro de travail d'un ou deux chiffres n'est trouvé dans une phrase que juste après un mot comme « Travail » ou « Bon » (« Bon 12, réparation »).
- Un nombre dans une note qui n'est pas un numéro de travail (une quantité de 3 chiffres ou plus, un numéro de pièce ou de facture) peut correspondre à un travail portant ce numéro. Les montants et les dates sont ignorés.
- Les séparateurs à l'intérieur d'un numéro sont ignorés : « 12-345 » et « 123-45 » sont le même travail.
- Jusqu'à 25 Mo et 200 000 lignes par fichier. Exportez une période plus courte si un fichier est plus gros.
- Les montants sont additionnés tels qu'ils sont écrits dans le fichier des travaux, sans taxes ni conversion de devises. Les montants illisibles sont exclus du total, et la page indique combien.

### Besoin d'une version adaptée à vos systèmes?

Solutions SJN relie vos outils pour qu'ils se parlent et automatise les vérifications faites à la main. [Réservez un appel gratuit de 30 minutes](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=revenue-leak-finder) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=revenue-leak-finder)

Licence MIT.
