# QuickBooks Desktop export cleaner

QuickBooks Desktop writes an account as `1500 · Vehicles:1510 · Truck`. Another accounting system wants a number, a name and a parent, each in its own column, and amounts with one sign. This script does that, checks the totals, and lists every change.

[Français plus bas](#nettoyeur-dexportations-quickbooks-desktop)

## What it does

| Before, in QuickBooks              | After                                                                |
| ---------------------------------- | -------------------------------------------------------------------- |
| `1500 · Vehicles:1510 · Truck`     | Number `1510`, Name `Truck`, Parent number `1500`, Parent `Vehicles` |
| A Debit column and a Credit column | Both kept, plus one Balance column: `32000.00` or `-6400.00`         |
| `FIXASSET`, `OCLIAB`               | `Fixed asset`, `Other current liability`                             |
| Title lines and the TOTAL line     | Left out, and used to check the result                               |

It takes three kinds of export:

- **Trial balance**: a report with the columns Debit and Credit.
- **Account listing**: a report with the columns Account and Type. Other columns are kept.
- **IIF list file**: the chart of accounts QuickBooks exports from File, Utilities, Export, Lists to IIF Files.

It writes two files next to yours, and never changes the original:

- `<file>-clean.csv`: the accounts, ready to import.
- `<file>-changes.csv`: every line split or left out, before and after.

Then it tells you what to look at: totals that don't agree, accounts without a number, a number used twice, parents that have no line of their own. An amount it can't read stops the run, so nothing goes missing in silence.

## Run it

You need [Python](https://www.python.org/downloads/) 3.12 or later, and nothing else. Download [`qbd_clean.py`](https://raw.githubusercontent.com/sjnsols/open-tools/main/tools/quickbooks-desktop-cleaner/qbd_clean.py) and put it in the same folder as your export.

1. In QuickBooks Desktop, open Reports, Accountant & Taxes, then Trial Balance or Account Listing. Choose the date, then Excel, Create New Worksheet, and save the file as .xlsx or CSV.
2. Open a terminal in that folder:
   - **Windows:** `py qbd_clean.py trial-balance.xlsx`
   - **macOS and Linux:** `python3 qbd_clean.py trial-balance.xlsx`
3. Read what it says, then open the two files.

To try it first, use the made-up files in [samples/](samples/):

```text
> py qbd_clean.py samples/trial-balance.csv
Accounts read: 13 (Dec 31, 26). Split into number, name and parent: 12.
Debits 120,899.80, credits 120,899.80: they balance.
Same totals as the TOTAL line of the file.
CHECK: 1 account has no number: Suspense
```

Options:

- `--credits-positive`: credits as positive amounts and debits as negative. By default it is the other way around.
- `--lang fr`: messages and column names in French, with semicolons and decimal commas for a French Excel.
- `--out folder`: where to write the results.
- `--force`: replace the results of an earlier run.

## What makes it different

- **It reads what QuickBooks Desktop really writes**, including the dot between number and name after a file was opened with the wrong encoding (`Â·`), and French exports.
- **It proves that nothing was lost.** Debits, credits and the TOTAL line are compared every time.
- **Nothing leaves your computer.** No account, no connection, no library to install: one file you can read before you run it.

## Limits

- The IIF format comes from Intuit's own documentation, and the script reads every chart of accounts in Intuit's example files. Intuit doesn't document the layout of its report exports: the script relies on the column names, and on what users and tax software makers describe. If yours isn't recognized, [open an issue](https://github.com/sjnsols/open-tools/issues) with a made-up sample.
- An account listing doesn't say which side a balance is on, so its signs are left as they are. A trial balance or an IIF file gives signed amounts.
- With the preference "Show lowest subaccount only", QuickBooks leaves the parents out of its reports, so the script can't find them. Turn it off before you export, or use the IIF file.
- A number followed by a hyphen (`1000 - Cash`) isn't split, because `2026 - Loan` can be a name.
- It doesn't write the import file of a particular system: map its columns in that system's import screen.
- Older .xls files and files with a password must be saved as .xlsx first. Up to 50 MB.

## Sources

- IIF account fields and types: Intuit's [IIF Import Kit](https://quickbooks.intuit.com/learn-support/en-ca/apps-integrations/iif-overview-import-kit-sample-files-and-headers/00/262115), file "!ACCNT".
- Number, dot and name in one column, and the colon between parent and subaccount: [Thomson Reuters](https://www.thomsonreuters.com/en-us/help/engagement-manager/trial-balance/prepare-to-import-data-from-quickbooks) and the [QuickBooks community](https://quickbooks.intuit.com/community/reports-and-accounting-5/account-numbers-in-a-different-column-trial-balance-47487).

## Need it adapted to your systems?

SJN Solutions moves data off old systems and connects the new ones. [Book a free 30-minute call](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=quickbooks-desktop-cleaner) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=quickbooks-desktop-cleaner)

MIT license.

---

## Nettoyeur d'exportations QuickBooks Desktop

QuickBooks Desktop écrit un compte ainsi : `1500 · Véhicules:1510 · Camion`. Un autre système comptable veut un numéro, un nom et un compte parent, chacun dans sa colonne, et des montants avec un seul signe. Ce script s'en charge, vérifie les totaux et liste chaque changement.

### Ce que fait le script

Il accepte trois exportations : une balance de vérification (colonnes Débit et Crédit), une liste de comptes (colonnes Compte et Type) et le fichier IIF du plan comptable. Il écrit deux fichiers à côté du vôtre, sans jamais modifier l'original :

- `<fichier>-propre.csv` : les comptes, avec numéro, nom, nom complet, parent, niveau et solde signé.
- `<fichier>-changements.csv` : chaque ligne séparée ou laissée de côté, avant et après.

Il signale ensuite ce qu'il faut regarder : des totaux qui ne concordent pas, des comptes sans numéro, un numéro utilisé deux fois, des parents sans ligne à eux. Un montant illisible arrête tout : rien ne disparaît en silence.

### Comment l'utiliser

Il faut [Python](https://www.python.org/downloads/) 3.12 ou plus récent, et rien d'autre. Téléchargez [`qbd_clean.py`](https://raw.githubusercontent.com/sjnsols/open-tools/main/tools/quickbooks-desktop-cleaner/qbd_clean.py) dans le même dossier que votre exportation, puis ouvrez un terminal dans ce dossier :

- **Windows :** `py qbd_clean.py balance.xlsx --lang fr`
- **macOS et Linux :** `python3 qbd_clean.py balance.xlsx --lang fr`

Avec `--lang fr`, les messages et les noms de colonnes sont en français, avec des points-virgules et des virgules décimales pour Excel en français. `--credits-positive` écrit les crédits en positif; par défaut, ce sont les débits.

### Limites

- Le format IIF vient de la documentation d'Intuit. La disposition des rapports exportés n'est pas documentée : le script se fie aux noms des colonnes. Si votre fichier n'est pas reconnu, [ouvrez un signalement](https://github.com/sjnsols/open-tools/issues) avec un exemple fictif.
- Une liste de comptes n'indique pas de quel côté est un solde : ses signes ne changent pas.
- Si QuickBooks n'affiche que le sous-compte le plus bas, les parents sont absents du rapport. Désactivez cette préférence avant d'exporter, ou utilisez le fichier IIF.
- Un numéro suivi d'un trait d'union (`1000 - Encaisse`) n'est pas séparé.
- Les anciens fichiers .xls et ceux avec mot de passe doivent d'abord être enregistrés en .xlsx. Jusqu'à 50 Mo.

### Besoin d'une version adaptée à vos systèmes?

Solutions SJN sort les données des vieux systèmes et relie les nouveaux. [Réservez un appel gratuit de 30 minutes](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=quickbooks-desktop-cleaner) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=quickbooks-desktop-cleaner)

Licence MIT.
