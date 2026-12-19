# Revenue leak finder

Compare the jobs your crews finished with the invoices you sent, and get the list of jobs that were never billed.

[Français plus bas](#travaux-non-facturés)

**Open it:** https://labs.sjnsols.com/revenue-leak-finder/

## What it does

1. You export two CSV files: completed jobs or work orders from your job app, and invoices from your accounting software.
2. The page guesses which column holds the job number in each file. You can change any guess.
3. You get the jobs that no invoice mentions, with their total if the jobs file has amounts, and the invoices that mention no job (often parts-only sales or a mistyped number). Both lists download as CSV, with the same separator as your file.

## What makes it different

- **Your files never leave your computer.** The browser reads them; nothing is uploaded, and there is no account.
- **Any two systems.** It doesn't need a connection to a specific app: any job app and any accounting software that exports CSV will do.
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

- Export only completed jobs (filter by status in your job app first). The tool compares every row of the jobs file.
- A job counts as billed when any invoice mentions its number. A job billed for less than it should be still counts as billed.
- If your job numbers share the same digits with different letter prefixes ("A100" and "B100"), an invoice that says only "100" counts for both. An invoice for "A100" never counts for "B100".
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

1. Vous exportez deux fichiers CSV : les travaux ou bons de travail terminés, depuis votre application de gestion des travaux, et les factures, depuis votre logiciel comptable.
2. La page devine quelle colonne contient le numéro de travail dans chaque fichier. Vous pouvez corriger chaque choix.
3. Vous obtenez les travaux qu'aucune facture ne mentionne, avec leur total si le fichier des travaux contient des montants, et les factures qui ne mentionnent aucun travail (souvent des ventes de pièces ou un numéro mal saisi). Les deux listes se téléchargent en CSV, avec le même séparateur que votre fichier.

### Ce qui le distingue

- **Vos fichiers ne quittent jamais votre ordinateur.** Le navigateur les lit; rien n'est téléversé et aucun compte n'est nécessaire.
- **N'importe quels systèmes.** Aucune connexion à une application précise : toute application de gestion des travaux et tout logiciel comptable qui exporte en CSV fait l'affaire.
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

- Exportez seulement les travaux terminés (filtrez d'abord par statut dans votre application). L'outil compare toutes les lignes du fichier des travaux.
- Un travail est considéré comme facturé dès qu'une facture mentionne son numéro. Un travail facturé pour moins que prévu compte quand même comme facturé.
- Si vos numéros ont les mêmes chiffres avec des préfixes différents (« A100 » et « B100 »), une facture qui indique seulement « 100 » compte pour les deux. Une facture pour « A100 » ne compte jamais pour « B100 ».
- Un nombre dans une note qui n'est pas un numéro de travail (une quantité de 3 chiffres ou plus, un numéro de pièce ou de facture) peut correspondre à un travail portant ce numéro. Les montants et les dates sont ignorés.
- Les séparateurs à l'intérieur d'un numéro sont ignorés : « 12-345 » et « 123-45 » sont le même travail.
- Jusqu'à 25 Mo et 200 000 lignes par fichier. Exportez une période plus courte si un fichier est plus gros.
- Les montants sont additionnés tels qu'ils sont écrits dans le fichier des travaux, sans taxes ni conversion de devises. Les montants illisibles sont exclus du total, et la page indique combien.

### Besoin d'une version adaptée à vos systèmes?

Solutions SJN relie vos outils pour qu'ils se parlent et automatise les vérifications faites à la main. [Réservez un appel gratuit de 30 minutes](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=revenue-leak-finder) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=revenue-leak-finder)

Licence MIT.
